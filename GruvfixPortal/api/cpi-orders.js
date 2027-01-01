// CPI Orders (spec FR-06, issue #76). The portal never stores CPI orders: it reads and moves them live
// through CPI's integration API. The integration key stays on the server and never reaches a browser.
//   GET  /api/cpi-orders          any logged-in user: the open Gruvfix lines from CPI
//   POST /api/cpi-orders/status   admins only: { lineId, newStatus, expectedStatus, remarks? }
import { requireUser, requireAdmin } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';
import { toClientEmpid } from './_lib/db.js';

const TIMEOUT_MS = 20000; // CPI's Cloud Run can cold-start

function cpiConfig() {
  const base = (process.env.CPI_API_BASE_URL || '').replace(/\/+$/, '');
  const key = process.env.CPI_INTEGRATION_KEY;
  if (!base || !key) {
    throw Object.assign(new Error('CPI connection is not configured on this site.'), { status: 503 });
  }
  return { base, key };
}

async function callCpi(method, path, payload) {
  const { base, key } = cpiConfig();
  let res;
  try {
    res = await fetch(`${base}/api/integrations/gruvfix${path}`, {
      method,
      headers: { 'X-Integration-Key': key, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('CPI request failed:', err.message);
    throw Object.assign(new Error('Could not reach CPI. Please try again in a moment.'), { status: 502 });
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  // A problem with our key or CPI's setup is ours to fix, not the user's: don't echo CPI's wording.
  if (res.status === 401 || res.status === 403 || res.status >= 500) {
    console.error(`CPI answered ${res.status} for ${method} ${path}`);
    throw Object.assign(new Error('CPI is not available right now. Please try again later.'), { status: 502 });
  }
  // 400 / 404 / 409 / 422: CPI's own message is meant for the user (e.g. "Status has changed in CPI, please refresh").
  throw Object.assign(new Error(data.error || `CPI refused the change (${res.status}).`), { status: res.status });
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export default handler(async (req, res) => {
  const isStatus = req.path === '/api/cpi-orders/status' || (req.url || '').startsWith('/api/cpi-orders/status');

  if (!isStatus && req.method === 'GET') {
    await requireUser(req);
    const data = await callCpi('GET', '/orders');
    return send(res, 200, { lines: Array.isArray(data.lines) ? data.lines : [] });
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
    return send(res, 200, data);
  }

  return send(res, 405, { error: 'Method not allowed' });
});
