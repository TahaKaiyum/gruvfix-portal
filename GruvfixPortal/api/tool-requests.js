// POST /api/tool-requests (analysis #80, Phase 2): saves one tool request.
//   Admin: any change (approve, reject, close).
//   Employee: only their own requests, and only the two steps the employee pages take: raise a new
//   request ('Pending Approval'), or return an approved tool ('Approved' -> 'Pending Close').
// The page keeps its full status in the last "__status: <status>" line of requirements, and the status
// column holds the database's coarser 'Requested' / 'Pending Close' / 'Closed'.
import { direct, query, upsert } from './_lib/db.js';
import { requireUser } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

const COLUMNS = ['id', 'employee_id', 'employee_name', 'customer', 'tool_name', 'requirements', 'status',
  'condition_on_close'];

// The same reading as decodeStatusFromRequirements() in src/js/state.js.
function pageStatus(requirements, status) {
  const match = (requirements || '').match(/\n__status:\s*([^\n]+)$/);
  if (match) return match[1].trim();
  return status === 'Requested' ? 'Approved' : status;
}

const forbidden = (message) => Object.assign(new Error(message), { status: 403 });

export default handler(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const me = await requireUser(req);
  const row = body(req);

  if (me.role !== 'admin') {
    if (row.employee_id !== me.empid) throw forbidden('You can only raise or return your own tool requests.');
    const [existing] = await query('select employee_id, requirements, status from public.tool_requests where id = $1', [row.id]);
    const next = pageStatus(row.requirements, row.status);
    const allowed = existing
      ? existing.employee_id === me.empid && pageStatus(existing.requirements, existing.status) === 'Approved' && next === 'Pending Close'
      : next === 'Pending Approval';
    if (!allowed) throw forbidden('Only an administrator can make this change to a tool request.');
  }

  await upsert(direct, 'tool_requests', 'id', COLUMNS, row);
  return send(res, 204);
});
