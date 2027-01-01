// Server-only Supabase client using the service-role key (spec FR-03/FR-04). This key bypasses RLS,
// so it must only ever exist in the Vercel server environment: never prefix it VITE_, never commit it.
import { createClient } from '@supabase/supabase-js';

let client = null;

export function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const err = new Error('Server is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing).');
    err.status = 500;
    throw err;
  }
  if (!client) client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

// The users table stores the single admin's empid as 'ADMIN'; the browser has always used ''.
export const toClientEmpid = (empid) => (empid === 'ADMIN' ? '' : empid);
export const toDbEmpid = (empid) => (empid === '' || empid == null ? 'ADMIN' : empid);

// What the browser may see about a user. Never password or password_hash.
export function publicUser(row, { withEmail = true } = {}) {
  const u = { empid: toClientEmpid(row.empid), name: row.name, role: row.role, active: row.active };
  if (withEmail) u.email = row.email;
  return u;
}
