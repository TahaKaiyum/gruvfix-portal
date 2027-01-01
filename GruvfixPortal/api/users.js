// /api/users (spec FR-04). The users table is closed to the public key, so everything about users goes
// through here. No response ever contains a password or password hash.
//   GET              admin: every user with email | employee: every user, no email |
//                    not logged in: active employees' ID and name only (home page operator count/feed)
//   POST   (admin)   create or update { empid, name, email, role, active, password? }
//   DELETE (admin)   ?empid=<client empid>
import bcrypt from 'bcryptjs';
import { db, publicUser, toDbEmpid } from './_lib/db.js';
import { sessionUser } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPID_RE = /^(EMP)[0-9]{3,}$/;

export default handler(async (req, res) => {
  const me = await sessionUser(req);

  if (req.method === 'GET') {
    const { data, error } = await db().from('users').select('empid, name, email, role, active');
    if (error) throw error;
    if (!me) {
      return send(res, 200, data.filter((u) => u.role === 'employee' && u.active)
        .map((u) => ({ empid: u.empid, name: u.name, role: u.role, active: u.active })));
    }
    return send(res, 200, data.map((u) => publicUser(u, { withEmail: me.role === 'admin' })));
  }

  if (!me) return send(res, 401, { error: 'Not logged in' });
  if (me.role !== 'admin') return send(res, 403, { error: 'Only administrators can manage users.' });

  if (req.method === 'POST') {
    const { empid, name, email, role, active, password } = body(req);
    if (!['admin', 'employee'].includes(role)) return send(res, 400, { error: 'Invalid role.' });
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) return send(res, 400, { error: 'A valid email address is required.' });
    if (role === 'employee' && (typeof empid !== 'string' || !EMPID_RE.test(empid))) {
      return send(res, 400, { error: "Employee ID must start with 'EMP' followed by at least 3 digits." });
    }
    const dbEmpid = role === 'admin' ? 'ADMIN' : empid;
    if (dbEmpid === me.empid && active === false) return send(res, 400, { error: 'Cannot deactivate the active administrator.' });

    const { data: existing, error: exErr } = await db().from('users').select('empid').eq('empid', dbEmpid).maybeSingle();
    if (exErr) throw exErr;
    const row = { empid: dbEmpid, name: (name || email.split('@')[0]).trim(), email: email.trim(), role, active: active !== false };
    if (password) {
      if (typeof password !== 'string' || password.length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });
      row.password_hash = await bcrypt.hash(password, 10);
    } else if (!existing) {
      return send(res, 400, { error: 'Password must be at least 6 characters.' });
    }
    // Update an existing user in place (an insert-or-update would trip the NOT NULL password_hash check
    // when the password is left unchanged); insert a new one.
    const { error } = existing
      ? await db().from('users').update(row).eq('empid', dbEmpid)
      : await db().from('users').insert(row);
    if (error) throw error;
    return send(res, 200, { user: publicUser(row) });
  }

  if (req.method === 'DELETE') {
    if (typeof req.query.empid !== 'string') return send(res, 400, { error: 'empid is required.' });
    const dbEmpid = toDbEmpid(req.query.empid);
    if (dbEmpid === me.empid) return send(res, 400, { error: 'Cannot delete the active administrator.' });
    const { error } = await db().from('users').delete().eq('empid', dbEmpid);
    if (error) throw error;
    return send(res, 204);
  }

  return send(res, 405, { error: 'Method not allowed' });
});
