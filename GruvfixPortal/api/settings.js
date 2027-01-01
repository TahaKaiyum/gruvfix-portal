// PUT /api/settings (analysis #80, Phase 2): replaces the home page's announcements and today's
// schedule with { announcements: [{ id, text, date, type }], schedule: [{ time, text }] }, in one
// transaction. Administrators only.
import { transaction, upsert } from './_lib/db.js';
import { requireAdmin } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

export default handler(async (req, res) => {
  if (req.method !== 'PUT') return send(res, 405, { error: 'Method not allowed' });
  await requireAdmin(req);
  const { announcements, schedule } = body(req);
  if (!Array.isArray(announcements) || !Array.isArray(schedule)) {
    return send(res, 400, { error: 'announcements and schedule lists are required.' });
  }
  await transaction(async (db) => {
    await db.query('delete from public.announcements');
    for (const a of announcements) await upsert(db, 'announcements', 'id', ['id', 'text', 'date', 'type'], a);
    await db.query('delete from public.schedules');
    for (const s of schedule) {
      await db.query('insert into public.schedules (time, text) values ($1, $2)', [s.time, s.text]);
    }
  });
  return send(res, 204);
});
