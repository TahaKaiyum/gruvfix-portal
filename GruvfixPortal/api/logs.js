// /api/logs (analysis #80, Phase 2): production log entries.
//   POST    save one entry. Admin: any entry. Employee: only their own, never a locked one, and they
//           cannot lock it themselves.
//   DELETE  ?id=<id>                  remove one entry. Admin: any. Employee: their own unlocked ones.
//   DELETE  ?employee=<id>&date=<d>   remove that employee's entries for that day. Admin: anyone's.
//           Employee: only their own, and locked entries stay (the page shows no delete for them).
import { direct, query, upsert } from './_lib/db.js';
import { requireUser } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

const COLUMNS = ['id', 'date', 'hour', 'time_minutes', 'customer', 'part', 'component', 'process', 'qty',
  'machine', 'status', 'file', 'locked', 'employee', 'shift'];

const forbidden = (message) => Object.assign(new Error(message), { status: 403 });

export default handler(async (req, res) => {
  const me = await requireUser(req);
  const isAdmin = me.role === 'admin';

  if (req.method === 'POST') {
    const row = body(req);
    if (!isAdmin) {
      if (row.employee !== me.empid) throw forbidden('You can only save your own entries.');
      if (row.locked) throw forbidden('Only an administrator can lock an entry.');
      const [existing] = await query('select employee, locked from public.logs where id = $1', [row.id]);
      if (existing && (existing.employee !== me.empid || existing.locked)) {
        throw forbidden('This entry can no longer be changed.');
      }
    }
    await upsert(direct, 'logs', 'id', COLUMNS, row);
    return send(res, 204);
  }

  if (req.method === 'DELETE') {
    const { id, employee, date } = req.query;
    if (typeof id === 'string' && id) {
      const [existing] = await query('select employee, locked from public.logs where id = $1', [id]);
      if (!existing) return send(res, 204);
      if (!isAdmin && (existing.employee !== me.empid || existing.locked)) {
        throw forbidden('You can only delete your own unlocked entries.');
      }
      await query('delete from public.logs where id = $1', [id]);
      return send(res, 204);
    }
    if (typeof employee === 'string' && employee && typeof date === 'string' && date) {
      if (!isAdmin && employee !== me.empid) throw forbidden('You can only clear your own entries.');
      await query(
        `delete from public.logs where employee = $1 and date = $2${isAdmin ? '' : ' and not locked'}`,
        [employee, date],
      );
      return send(res, 204);
    }
    return send(res, 400, { error: 'id, or employee and date, is required.' });
  }

  return send(res, 405, { error: 'Method not allowed' });
});
