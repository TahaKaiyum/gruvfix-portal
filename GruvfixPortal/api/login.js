// POST /api/login { username, password, role } (spec FR-03). Admins sign in with their email,
// employees with their employee ID, both matched case-insensitively as before. The password is checked
// here against its bcrypt hash; it never leaves the server and the browser never sees any user list.
import bcrypt from 'bcryptjs';
import { db, publicUser } from './_lib/db.js';
import { setSessionCookie } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

// Compared against when the username does not exist, so a wrong username takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export default handler(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const { username, password, role } = body(req);
  if (typeof username !== 'string' || typeof password !== 'string' || !['admin', 'employee'].includes(role)) {
    return send(res, 400, { error: 'Enter your username and password.' });
  }
  const name = username.trim().toLowerCase();

  const { data: rows, error } = await db().from('users').select('empid, name, email, role, active, password_hash').eq('role', role);
  if (error) throw error;
  const user = rows.find((u) => (role === 'admin' ? (u.email || '').toLowerCase() : (u.empid || '').toLowerCase()) === name);

  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.password_hash || !ok) {
    return send(res, 401, { error: `Invalid ${role} credentials.` });
  }
  if (!user.active) {
    return send(res, 403, { error: 'This account has been deactivated. Please contact your system administrator.' });
  }

  await setSessionCookie(res, user.empid);
  return send(res, 200, { user: publicUser(user) });
});
