// Saved CPI jobs (issue #93). One job per CPI line; the line's details are copied from CPI at creation.
import { query } from './db.js';
import { callCpi, cpiLines } from './cpi.js';

export const JOB_COLUMNS = `job_id, job_no, cpi_line_id, cpi_order_id, cpi_split_id, po_number, po_sl_no, customer,
  print_part_no, internal_code, description, qty, order_qty, due_date, urgent, cpi_status, cpi_status_at,
  job_status, created_by, created_by_name, created_at, updated_at`;

// Job IDs for these CPI lines, as { lineId: jobId }.
export async function jobIdsFor(lineIds) {
  if (!lineIds.length) return {};
  const rows = await query('select cpi_line_id, job_id from public.cpi_jobs where cpi_line_id = any($1::text[])', [lineIds]);
  return Object.fromEntries(rows.map((r) => [r.cpi_line_id, r.job_id]));
}

// Spec FR-04: keep each job's CPI status in step with what CPI reports now.
export async function refreshJobStatuses(lines) {
  if (!lines.length) return;
  await query(
    `update public.cpi_jobs j
        set cpi_status = v.status, cpi_status_at = v.status_at, updated_at = now()
       from unnest($1::text[], $2::text[], $3::timestamptz[]) as v(line_id, status, status_at)
      where j.cpi_line_id = v.line_id and j.cpi_status is distinct from v.status`,
    [lines.map((l) => l.lineId), lines.map((l) => l.status), lines.map((l) => l.statusEnteredAt || null)],
  );
}

// Creates the job for one CPI line. Returns the new job, or null if the line already has one.
export async function createJob(line, admin) {
  const [job] = await query(
    `with n as (select nextval('public.cpi_job_no_seq') as job_no)
     insert into public.cpi_jobs (job_no, job_id, cpi_line_id, cpi_order_id, cpi_split_id, po_number, po_sl_no,
       customer, print_part_no, internal_code, description, qty, order_qty, due_date, urgent, cpi_status,
       cpi_status_at, created_by, created_by_name)
     select n.job_no,
            'Gruvfix-CPI-' || to_char(now() at time zone 'Asia/Kolkata', 'MMYY') || '-Job' || lpad(n.job_no::text, 6, '0'),
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
       from n
     on conflict (cpi_line_id) do nothing
     returning ${JOB_COLUMNS}`,
    [
      line.lineId, line.orderId, line.splitId ?? null, line.poNumber ?? null, line.poSlNo ?? null,
      line.customer ?? null, line.printPartNo ?? null, line.internalCode ?? null, line.description ?? null,
      Number(line.qty) || 0, line.orderQty ?? null, line.dueDate || null, !!line.urgent, line.status,
      line.statusEnteredAt || null, admin.empid, admin.name || null,
    ],
  );
  return job || null;
}

// ---- Phase 2 (#95) ----

// Jobs an operator can log work against.
export const OPEN_JOB_SQL = `cpi_status in ('Yet to Plan', 'In House Stock', 'Under Production') and job_status in ('Open', 'In Progress')`;
const BEFORE_PRODUCTION = ['Yet to Plan', 'In House Stock'];

// CPI's name for the person: the account name, else the ID.
const who = (user) => ({ name: user.name || user.empid || 'Gruvfix', empid: user.empid === 'ADMIN' ? 'ADMIN' : (user.empid || '') });

// FR-06: record the job's creation in CPI's History. Never throws; returns true when CPI has it.
export async function recordJobInCpi(job, user) {
  try {
    await callCpi('POST', `/lines/${encodeURIComponent(job.cpi_line_id)}/job`, { jobId: job.job_id, changedBy: who(user) });
    await query('update public.cpi_jobs set cpi_history_at = now(), updated_at = now() where job_id = $1', [job.job_id]);
    return true;
  } catch (err) {
    console.error(`Could not record ${job.job_id} in CPI History: ${err.message}`);
    return false;
  }
}

// FR-06 retry: jobs whose creation CPI hasn't recorded yet, for lines still open in CPI. A few per load.
export async function retryUnrecordedJobs(lines) {
  const open = lines.map((l) => l.lineId);
  if (!open.length) return;
  const jobs = await query(
    `select job_id, cpi_line_id, created_by, created_by_name from public.cpi_jobs
      where cpi_history_at is null and cpi_line_id = any($1::text[]) order by job_no limit 10`, [open]);
  for (const j of jobs) await recordJobInCpi(j, { name: j.created_by_name, empid: j.created_by });
}

// FR-08: work has been logged against the job. Marks it In Progress and, if its CPI line is still before
// Under Production, moves the line there in CPI as the operator. Never throws: the entry is already saved.
// Returns { moved, status, error? }.
export async function startJobWork(jobId, user) {
  const [job] = await query('select job_id, cpi_line_id, cpi_status from public.cpi_jobs where job_id = $1', [jobId]);
  if (!job) return { moved: false, error: 'Job not found' };
  await query(`update public.cpi_jobs set job_status = 'In Progress', updated_at = now() where job_id = $1 and job_status = 'Open'`, [jobId]);
  if (!BEFORE_PRODUCTION.includes(job.cpi_status)) return { moved: false, status: job.cpi_status };

  const move = (expectedStatus) => callCpi('PATCH', `/lines/${encodeURIComponent(job.cpi_line_id)}/status`,
    { newStatus: 'Under Production', expectedStatus, changedBy: who(user), remarks: `Work logged on ${jobId}` });
  const saveStatus = (status, at) => query(
    'update public.cpi_jobs set cpi_status = $2, cpi_status_at = coalesce($3, cpi_status_at), updated_at = now() where job_id = $1',
    [jobId, status, at || null]);
  try {
    let data;
    try {
      data = await move(job.cpi_status);
    } catch (err) {
      if (err.status !== 409) throw err;
      // CPI's status moved on since we last looked: re-read it and move only if still before production.
      const line = (await cpiLines()).find((l) => l.lineId === job.cpi_line_id);
      if (!line) return { moved: false, error: 'The order line is no longer open in CPI' };
      if (!BEFORE_PRODUCTION.includes(line.status)) { await saveStatus(line.status, line.statusEnteredAt); return { moved: false, status: line.status }; }
      data = await move(line.status);
    }
    await saveStatus(data.line?.status || 'Under Production', data.line?.statusEnteredAt);
    return { moved: true, status: data.line?.status || 'Under Production' };
  } catch (err) {
    console.error(`Could not move ${jobId} to Under Production in CPI: ${err.message}`);
    return { moved: false, error: err.message };
  }
}
