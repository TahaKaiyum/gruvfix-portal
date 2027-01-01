// PUT /api/machines (analysis #80, Phase 2): replaces the machine list with [{ id, name, condition,
// years_of_use }], in one transaction, as the admin Machines page saves it. Administrators only.
import { transaction, upsert } from './_lib/db.js';
import { requireAdmin } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

export default handler(async (req, res) => {
  if (req.method !== 'PUT') return send(res, 405, { error: 'Method not allowed' });
  await requireAdmin(req);
  const list = body(req);
  if (!Array.isArray(list)) return send(res, 400, { error: 'A list of machines is required.' });
  await transaction(async (db) => {
    await db.query('delete from public.machines');
    for (const m of list) await upsert(db, 'machines', 'id', ['id', 'name', 'condition', 'years_of_use'], m);
  });
  return send(res, 204);
});
