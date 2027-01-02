// CPI Jobs, phase 1 (issue #93, docs/spec_cpi_jobs.md).
//   GET  /api/cpi-jobs                 any logged-in user: saved jobs, newest first
//   POST /api/cpi-jobs { lineIds }     admins only: one job per CPI line. Line details are copied from CPI's
//                                      own list, never from the browser.
import { requireUser, requireAdmin } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';
import { query } from './_lib/db.js';
import { cpiLines } from './_lib/cpi.js';
import { JOB_COLUMNS, jobIdsFor, createJob, recordJobInCpi } from './_lib/cpiJobs.js';

const MAX_LINES = 200;

export default handler(async (req, res) => {
  if (req.method === 'GET') {
    await requireUser(req);
    const jobs = await query(`select ${JOB_COLUMNS} from public.cpi_jobs order by job_no desc`);
    return send(res, 200, { jobs });
  }

  if (req.method === 'POST') {
    const admin = await requireAdmin(req, 'Only administrators can create jobs.');
    const raw = body(req).lineIds;
    if (!Array.isArray(raw) || !raw.length) return send(res, 400, { error: 'Select at least one order line.' });
    const lineIds = [...new Set(raw.map((v) => (typeof v === 'string' ? v.trim() : '')))];
    if (lineIds.length > MAX_LINES) return send(res, 400, { error: `Select at most ${MAX_LINES} lines at a time.` });
    if (lineIds.some((id) => !/^[os]-\d+$/.test(id))) return send(res, 400, { error: 'Invalid order line.' });

    const open = new Map((await cpiLines()).map((l) => [l.lineId, l]));
    const existing = await jobIdsFor(lineIds);
    const created = [];
    const skipped = [];
    for (const lineId of lineIds) {
      if (existing[lineId]) { skipped.push({ lineId, jobId: existing[lineId], reason: 'already has a job' }); continue; }
      const line = open.get(lineId);
      if (!line) { skipped.push({ lineId, reason: 'not an open Gruvfix line in CPI' }); continue; }
      const job = await createJob(line, admin);
      if (job) {
        // #95 FR-06: show the job in CPI's History; retried on the next list load if CPI can't be reached.
        job.cpiHistory = await recordJobInCpi(job, admin);
        created.push(job);
      }
      else skipped.push({ lineId, reason: 'already has a job' }); // created by someone else a moment ago
    }
    return send(res, created.length ? 201 : 200, { created, skipped });
  }

  return send(res, 405, { error: 'Method not allowed' });
});
