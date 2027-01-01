-- Secure login (spec_cpi_orders_and_secure_login.md, FR-02 / FR-04).
-- Run once per database in the Supabase SQL Editor: on TEST first, and on live only at release time,
-- together with the new login code (after the live Vercel project has SUPABASE_URL,
-- SUPABASE_SERVICE_ROLE_KEY and SESSION_SECRET). Running it before that code is live stops the old
-- portal from logging anyone in, because the browser can no longer read the users table.

-- 1. Hash every existing password with bcrypt (one-way). Nobody has to re-enter theirs.
alter table public.users add column if not exists password_hash text;
update public.users
   set password_hash = extensions.crypt(password, extensions.gen_salt('bf', 10))
 where password_hash is null and password is not null;
alter table public.users alter column password_hash set not null;

-- 2. New users are saved with a hash only, so the old plaintext column must allow empty values.
alter table public.users alter column password drop not null;

-- 3. Close the users table to the public (anon) key. RLS stays enabled; with no policies left, only
--    the service role used by the portal's server functions can read or change it.
drop policy if exists "Public Select" on public.users;
drop policy if exists "Public Insert" on public.users;
drop policy if exists "Public Update" on public.users;
drop policy if exists "Public Delete" on public.users;

-- 4. LATER, once logins on the new code are confirmed, remove the plaintext passwords for good:
-- alter table public.users drop column password;
