// CPI Orders (spec FR-06, issue #76). The lines themselves stay in CPI and are read live through CPI's
// integration API; the portal saves only the ones an admin turns into jobs (#93, api/cpi-jobs.js).
//   GET  /api/cpi-orders          any logged-in user: the open Gruvfix lines from CPI, each with its jobId
//   POST /api/cpi-orders/status   admins only: { lineId, newStatus, expectedStatus, remarks? }
import { requireUser, requireAdmin } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';
import { toClientEmpid } from './_lib/db.js';
import { callCpi, cpiLines } from './_lib/cpi.js';
import { jobIdsFor, refreshJobStatuses, retryUnrecordedJobs } from './_lib/cpiJobs.js';

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export default handler(async (req, res) => {
  const isStatus = req.path === '/api/cpi-orders/status' || (req.url || '').startsWith('/api/cpi-orders/status');

  if (!isStatus && req.method === 'GET') {
    await requireUser(req);
    const lines = await cpiLines();
    await refreshJobStatuses(lines); // #93 FR-04
    await retryUnrecordedJobs(lines); // #95 FR-06
    const jobs = await jobIdsFor(lines.map((l) => l.lineId));
    return send(res, 200, { lines: lines.map((l) => ({ ...l, jobId: jobs[l.lineId] || null })) });
  }

  if (isStatus && req.method === 'POST') {
    const admin = await requireAdmin(req, 'Only administrators can change CPI order status.');
    const b = body(req);
    const lineId = text(b.lineId, 40);
    const newStatus = text(b.newStatus, 60);
    const expectedStatus = text(b.expectedStatus, 60);
    if (!/^[os]-\d+$/.test(lineId) || !newStatus || !expectedStatus) {
      return send(res, 400, { error: 'lineId, newStatus and expectedStatus are required.' });
    }
    const payload = {
      newStatus,
      expectedStatus,
      // Who made the change comes from the session, never from the browser.
      changedBy: { name: admin.name || 'Admin', empid: toClientEmpid(admin.empid) || 'ADMIN' },
    };
    const remarks = text(b.remarks, 500);
    if (remarks) payload.remarks = remarks;
    const data = await callCpi('PATCH', `/lines/${encodeURIComponent(lineId)}/status`, payload);
    if (data.line) {
      await refreshJobStatuses([data.line]);
      data.line.jobId = (await jobIdsFor([data.line.lineId]))[data.line.lineId] || null;
    }
    return send(res, 200, data);
  }

  return send(res, 405, { error: 'Method not allowed' });
});
