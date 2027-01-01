// A route for a table only administrators change (analysis #80, Phase 2):
//   POST   (admin)  insert or update one row { <columns> }
//   DELETE (admin)  ?key=<primary key>
import { direct, query, upsert } from './db.js';
import { requireAdmin } from './session.js';
import { send, body, handler } from './http.js';

export function adminTable({ table, key, columns }) {
  return handler(async (req, res) => {
    if (req.method === 'POST') {
      await requireAdmin(req);
      await upsert(direct, table, key, columns, body(req));
      return send(res, 204);
    }
    if (req.method === 'DELETE') {
      await requireAdmin(req);
      if (typeof req.query.key !== 'string' || !req.query.key) return send(res, 400, { error: 'key is required.' });
      await query(`delete from public.${table} where "${key}" = $1`, [req.query.key]);
      return send(res, 204);
    }
    return send(res, 405, { error: 'Method not allowed' });
  });
}
