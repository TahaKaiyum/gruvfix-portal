// Signed session cookie (spec FR-03). HttpOnly so page scripts cannot read it; the browser sends it
// automatically with same-origin /api requests. 8 hours, the same as the portal's existing session.
import { SignJWT, jwtVerify } from 'jose';
import { query } from './db.js';

const COOKIE = 'gf_session';
const MAX_AGE_SECONDS = 8 * 60 * 60;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    const err = new Error('Server is not configured (SESSION_SECRET missing).');
    err.status = 500;
    throw err;
  }
  return new TextEncoder().encode(s);
}

export async function setSessionCookie(res, dbEmpid) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(dbEmpid)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret());
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${MAX_AGE_SECONDS}`);
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}

function readCookie(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}

// Returns the logged-in user's row (re-read from the database, so deactivation or deletion takes effect
// at once), or null when there is no valid session.
export async function sessionUser(req) {
  const token = readCookie(req);
  if (!token) return null;
  let payload;
  try {
    ({ payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] }));
  } catch {
    return null;
  }
  const [user] = await query('select empid, name, email, role, active from public.users where empid = $1', [payload.sub]);
  if (!user || !user.active) return null;
  return user;
}

// For routes that need a login: the user, or an error the handler wrapper turns into 401.
export async function requireUser(req) {
  const user = await sessionUser(req);
  if (!user) throw Object.assign(new Error('Not logged in'), { status: 401 });
  return user;
}

// For admin-only routes: the admin user, or 401 / 403.
export async function requireAdmin(req, message = 'Only administrators can do this.') {
  const user = await requireUser(req);
  if (user.role !== 'admin') throw Object.assign(new Error(message), { status: 403 });
  return user;
}
