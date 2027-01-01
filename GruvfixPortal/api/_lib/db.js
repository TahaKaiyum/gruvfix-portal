// Server-only Postgres access (analysis #80, Phase 2). Only the portal's server reads and writes the
// database; the browser goes through /api, which checks the gf_session login and role first.
//
// On AWS Amplify the connection comes from @aws-amplifygen3/db-js: it reads the branch the deployment
// carries and mints a short-lived AWS Sign-In token as the password for each new connection. This login
// owns the tables, so row level security does not filter it; every route checks access itself.
// Elsewhere (a local script, or a host that is not Amplify) DATABASE_URL is used instead.
import pg from 'pg';

let poolPromise = null;

async function createPool() {
  if (process.env.AMPLIFY_BACKEND_BRANCH_ARN || process.env.AMPLIFY_BACKEND_URL) {
    const { createDatabaseConnector } = await import('@aws-amplifygen3/db-js');
    return new pg.Pool(await createDatabaseConnector().pgConfig());
  }
  if (process.env.DATABASE_URL) {
    return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  }
  throw Object.assign(new Error('Server is not configured (no database connection).'), { status: 500 });
}

function pool() {
  if (!poolPromise) {
    poolPromise = createPool().catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

/** Runs one parameterised statement and returns its rows. */
export async function query(text, params = []) {
  const result = await (await pool()).query(text, params);
  return result.rows;
}

/** Runs fn(client) in one transaction: commits if it resolves, rolls back if it throws. */
export async function transaction(fn) {
  const client = await (await pool()).connect();
  try {
    await client.query('begin');
    const value = await fn(client);
    await client.query('commit');
    return value;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Inserts row into table, or updates it when the primary key already exists. Only the listed columns
 * are written, so a browser cannot set a column it was not meant to. `db` is a pool client or
 * anything with the same query(text, params) method.
 */
export async function upsert(db, table, key, columns, row) {
  const cols = columns.filter((c) => Object.prototype.hasOwnProperty.call(row, c));
  if (!cols.includes(key) || row[key] == null || row[key] === '') {
    throw Object.assign(new Error(`${key} is required.`), { status: 400 });
  }
  const values = cols.map((c) => (row[c] === undefined ? null : row[c]));
  const updates = cols.filter((c) => c !== key).map((c) => `"${c}" = excluded."${c}"`);
  const sql = `insert into public.${table} (${cols.map((c) => `"${c}"`).join(', ')})
               values (${cols.map((_, i) => `$${i + 1}`).join(', ')})
               on conflict ("${key}") do ${updates.length ? `update set ${updates.join(', ')}` : 'nothing'}`;
  await db.query(sql, values);
}

/** The query(text, params) shape upsert() takes, for a single statement outside a transaction. */
export const direct = { query: (text, params) => query(text, params) };

// The users table stores the single admin's empid as 'ADMIN'; the browser has always used ''.
export const toClientEmpid = (empid) => (empid === 'ADMIN' ? '' : empid);
export const toDbEmpid = (empid) => (empid === '' || empid == null ? 'ADMIN' : empid);

// What the browser may see about a user. Never password_hash.
export function publicUser(row, { withEmail = true } = {}) {
  const u = { empid: toClientEmpid(row.empid), name: row.name, role: row.role, active: row.active };
  if (withEmail) u.email = row.email;
  return u;
}
