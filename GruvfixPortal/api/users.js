// /api/users (spec FR-04). Only the server reads the users table, so everything about users goes
// through here. No response ever contains a password or password hash.
//   GET              admin: every user with email | employee: every user, no email |
//                    not logged in: active employees' ID and name only (home page operator count/feed)
//   POST   (admin)   create or update { empid, name, email, role, active, password? }
//   DELETE (admin)   ?empid=<client empid>
import bcrypt from 'bcryptjs';
import { query, publicUser, toDbEmpid } from './_lib/db.js';
import { sessionUser } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPID_RE = /^(EMP)[0-9]{3,}$/;

export default handler(async (req, res) => {
  const me = await sessionUser(req);

  if (req.method === 'GET') {
    const data = await query('select empid, name, email, role, active from public.users order by empid');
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

    const [existing] = await query('select empid from public.users where empid = $1', [dbEmpid]);
    const row = { empid: dbEmpid, name: (name || email.split('@')[0]).trim(), email: email.trim(), role, active: active !== false };
    if (password) {
      if (typeof password !== 'string' || password.length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });
      row.password_hash = await bcrypt.hash(password, 10);
    } else if (!existing) {
      return send(res, 400, { error: 'Password must be at least 6 characters.' });
    }
    // Update an existing user in place (an insert-or-update would trip the NOT NULL password_hash check
    // when the password is left unchanged); insert a new one.
    if (existing) {
      await query(
        `update public.users set name = $2, email = $3, role = $4, active = $5,
                password_hash = coalesce($6, password_hash) where empid = $1`,
        [dbEmpid, row.name, row.email, row.role, row.active, row.password_hash || null],
      );
    } else {
      await query(
        'insert into public.users (empid, name, email, role, active, password_hash) values ($1, $2, $3, $4, $5, $6)',
        [dbEmpid, row.name, row.email, row.role, row.active, row.password_hash],
      );
    }
    return send(res, 200, { user: publicUser(row) });
  }

  if (req.method === 'DELETE') {
    if (typeof req.query.empid !== 'string') return send(res, 400, { error: 'empid is required.' });
    const dbEmpid = toDbEmpid(req.query.empid);
    if (dbEmpid === me.empid) return send(res, 400, { error: 'Cannot delete the active administrator.' });
    await query('delete from public.users where empid = $1', [dbEmpid]);
    return send(res, 204);
  }

  return send(res, 405, { error: 'Method not allowed' });
});
