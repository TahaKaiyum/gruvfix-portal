// POST /api/logout: ends the session.
import { clearSessionCookie } from './_lib/session.js';
import { send, handler } from './_lib/http.js';

export default handler(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  clearSessionCookie(res);
  return send(res, 204);
});
