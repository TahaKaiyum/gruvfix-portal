// Saved CPI jobs (issue #93). One job per CPI line; the line's details are copied from CPI at creation.
import { query } from './db.js';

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
