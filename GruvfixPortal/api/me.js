// GET /api/me: the logged-in user, or 401. Used on page load to restore the session; a deactivated or
// deleted user gets 401 at once.
import { publicUser } from './_lib/db.js';
import { sessionUser } from './_lib/session.js';
import { send, handler } from './_lib/http.js';

export default handler(async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const user = await sessionUser(req);
  if (!user) return send(res, 401, { error: 'Not logged in' });
  return send(res, 200, { user: publicUser(user) });
});
