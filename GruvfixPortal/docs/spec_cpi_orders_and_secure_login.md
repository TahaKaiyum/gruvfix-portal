# Technical Specification: CPI Orders Page, Secure Login and TEST Environment

* **Feature Name**: CPI Orders (two-way status with CPI OpsFlow), Secure Login, TEST Environment
* **Status**: Draft for review
* **Date**: 2027-01-01
* **GitHub Issue**: #76
* **CPI side**: cbepremier/Coimbatore-Premier-Industries, `docs/gruvfix-portal-sync-story.md` / `-spec.md`
  ("Yet to Plan" status and the integration API this portal calls)

---

## 1. Feature Summary

CPI assigns orders to Gruvfix in CPI OpsFlow. Gruvfix plans and runs that work in this portal, but
cannot see those orders here today. This spec adds three things, in this order:

1. **TEST environment.** A TEST database and a TEST site, so every change is tried before it
   reaches the live portal. Today `main` deploys straight to `gruvfix-portal.vercel.app` and there
   is only one database.
2. **Secure login, with passwords hashed.** Today the portal downloads the whole `users` table,
   passwords included, into every browser. The public key can read and write every table. This must
   be fixed before the portal can change anything in CPI, or anyone who opens the site could.
3. **CPI Orders page.** It lists every open CPI order assigned to Gruvfix, with its live CPI status.
   Portal admins can move an order forward from **Yet to Plan** up to **Ready for Dispatch**. The
   change is written straight into CPI, so CPI's Gruvfix department sees it. Prices, values and
   other money figures are never sent to the portal.

No CPI order data is stored in this portal's Supabase. The portal reads and writes CPI live through
its own server functions, so both apps always show the same status.

---

## 2. User Journeys & Personas

### 👑 A. Gruvfix Supervisor (Admin)
* Opens **CPI Orders** and sees every open CPI order assigned to Gruvfix: PO, customer, part, qty,
  due date, urgent flag and the current CPI status.
* Starts work on an order and moves it from *Yet to Plan* to *Under Production*. It shows at once
  in CPI's Gruvfix tab.
* If CPI changed the status in the meantime, they're told to refresh, and nothing is overwritten.

### 🧑‍🔧 B. Shop Floor Operator (Employee)
* Opens **CPI Orders** to see what is ordered and when it is due. They cannot change statuses.

### 🏭 C. CPI Gruvfix Department (in CPI OpsFlow, not this portal)
* Sees the portal's changes on the Gruvfix tab, recorded as "Gruvfix portal – <name>".
* Still does Pickup Request Raised, PRN Closed, Invoice Issued, reverts and quantity splits in CPI.

---

## 3. Functional Requirements

### `[FR-01]` TEST environment

| | Live (unchanged) | TEST |
|---|---|---|
| Database | Supabase `gruvfix-db` (ref `wrknmeifvyowuifompms`) | Supabase `gruvfix-portal-test` (ref `mqvduynmturouwdvjdxz`) — **created 2027-01-01** |
| Site | `gruvfix-portal.vercel.app`, built from `main` | Vercel `gruvfix-portal-test` → `gruvfix-portal-test.vercel.app`, built from `test` — **live 2027-01-01** |
| Talks to CPI | CPI PROD (only at the PROD release) | CPI TEST |

* **TEST database (done):**
  * Live schema copied read-only: 9 tables, 30 policies, and the `part-drawings` bucket with its 3
    policies.
  * Data copied: users 4, customers 23, parts 487, logs 1,844, machines 3.
  * Users have test passwords, never their real ones.
* **Schema baseline:** this repo has only two later `ALTER` scripts and no full schema. The dumped
  live schema is committed as `docs/sql/schema_baseline.sql`.
* **Config:** `src/js/services/supabase.js` stops hard-coding the live URL and key. It reads
  `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` at build time, so each Vercel project points at its
  own database.
  * ⚠️ The live Vercel project must have these two env vars set **before** this change reaches
    `main`. Otherwise the live build has no database.
* **Flow from then on:** feature branch → PR into `test` → TEST site. Live changes only when
  `test` is merged into `main`, and only when the release is named explicitly.

### `[FR-02]` Passwords hashed (bcrypt), not reversible
* Passwords are stored as **bcrypt hashes**. Encryption could be undone by whoever holds the key; a
  hash cannot. Login hashes what the user types and compares the result.
* A new `password_hash` column is filled from the existing passwords in SQL
  (`extensions.crypt(password, extensions.gen_salt('bf', 10))`). Nobody needs to re-enter a password.
* Once login is verified on the new code, the plaintext `password` column is dropped.
* New and changed passwords are hashed on the server (`bcryptjs`, cost 10) before saving.

### `[FR-03]` Login checked on the server
* Vercel function `POST /api/login { username, password, role }` runs on the server:
  * It looks the user up with the Supabase **service-role** key, which is a server env var only.
  * Admins are matched by email and employees by empid, the same as today.
  * It checks the password against the hash and checks `active`.
* On success it sets a signed session cookie:
  * The cookie is HttpOnly, Secure and SameSite=Strict, and lasts 8 h, the same as the portal's existing session.
  * It holds empid, name and role.
  * It is signed with `SESSION_SECRET` (`jose`, HS256).
* `POST /api/logout` clears the cookie. `GET /api/me` returns the session user; page load uses it
  to restore the session, replacing the current `isUserActiveInDb` check.
* A wrong username or password returns one generic message, whichever was wrong. A wrong username
  takes as long as a wrong password. A per-username lockout was dropped: Vercel functions keep no
  shared memory, so it would need its own table. It can come with the other-tables hardening.

### `[FR-04]` Users table closed to the public key
* The existing "Public Select/Insert/Update/Delete" policies on `public.users` are dropped.
  RLS stays on and there is no anon policy, so the public key reads and writes nothing in `users`.
* User management (add, edit, toggle active, delete, set password) moves to `/api/users*`
  functions. They need an admin session and never return passwords or hashes.
* `GET /api/users` decides what to return from the session:
  * Admins get every user, with email.
  * Employees get every user, without email.
  * Not logged in: only active employees' ID and name. The public home page needs these for its
    operator count and live feed.

  It never returns passwords or hashes.
* The app stops loading the `users` table into `window` and `state.js`.

### `[FR-05]` CPI Orders page
* New sidebar item **CPI Orders** for admins and employees.
* Table columns: PO / Sl No, Customer, Part No, Description, Qty, Due Date, Urgent, Status.
* Users can filter by status and search by PO, part or customer.
* The list loads when the page opens and when Refresh is clicked.
* **Admins only:** a "Move to" control on each row offers only the `nextStatuses` CPI returned for
  it. There is a confirm step, then a success or error message.
* **Employees:** the status only; no controls.
* There are no price, value or amount columns anywhere. CPI does not send them (see the CPI spec,
  "No money figures").

### `[FR-06]` Server functions that talk to CPI
> **Since the Amplify move (#80):** these are routes on the portal's Express server (`api/cpi-orders.js`),
> and `CPI_API_BASE_URL` / `CPI_INTEGRATION_KEY` are Amplify environment variables (the key as a
> secret), set per environment: preview → CPI TEST, production → CPI PROD at the release.

* `GET /api/cpi-orders` needs any valid session. It calls CPI's
  `GET /api/integrations/gruvfix/orders`.
* `POST /api/cpi-orders/status { lineId, newStatus, expectedStatus, remarks? }`:
  * It needs an **admin** session.
  * It adds `changedBy: { name, empid }` from the session, never from the browser.
  * It calls CPI's `PATCH /api/integrations/gruvfix/lines/:lineId/status`.
* Both send `X-Integration-Key: <CPI_INTEGRATION_KEY>`. The key is read from the server env and
  never sent to the browser.
* CPI's error messages are passed back to the page as-is. For example, 409 comes back as "Status
  has changed in CPI, please refresh", and the due-date rule comes back as CPI's own wording.

---

## 4. Database Schema Updates

New `docs/sql/<date>_secure_users.sql`, run once per database. It runs on TEST first, then on live
at release time, together with the new login code.

```sql
-- 1. Hash existing passwords in place (no one needs to re-enter theirs)
alter table public.users add column if not exists password_hash text;
update public.users
   set password_hash = extensions.crypt(password, extensions.gen_salt('bf', 10))
 where password_hash is null;
alter table public.users alter column password_hash set not null;

-- 2. Close the users table to the public (anon) key
drop policy if exists "Public Select" on public.users;
drop policy if exists "Public Insert" on public.users;
drop policy if exists "Public Update" on public.users;
drop policy if exists "Public Delete" on public.users;
-- RLS stays enabled; with no policies, only the service role (server functions) can access it.

-- 3. Later, after login is verified on the new code:
-- alter table public.users drop column password;
```

No other table changes. CPI orders are not stored here.

---

## 5. API / UI Contracts

### Vercel env (per project: live and TEST)

| Variable | Where used | Secret? |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | browser build | no (public by design) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | server functions | **yes**: never `VITE_`, never committed |
| `SESSION_SECRET` | server functions | **yes** |
| `CPI_API_BASE_URL` | server functions | no: CPI TEST API for TEST, CPI PROD API for live |
| `CPI_INTEGRATION_KEY` | server functions | **yes**: a different key for TEST and live |

### New server functions (`GruvfixPortal/api/`)

| Function | Session | Returns |
|---|---|---|
| `POST /api/login` | none | `{ user: { empid, name, role } }` + cookie, or 401 |
| `POST /api/logout` | any | 204 |
| `GET /api/me` | any | `{ user }`, or 401 |
| `GET /api/users` / `POST` / `PATCH /:empid` / `DELETE /:empid` | admin | users without passwords |
| `GET /api/cpi-orders` | any | CPI lines (see the CPI spec for fields) |
| `POST /api/cpi-orders/status` | admin | the updated line, or CPI's error |

New dependencies: `@supabase/supabase-js` (server-side), `bcryptjs`, `jose`.

### Files touched
* `src/js/services/supabase.js`: env-based URL and key.
* `src/js/services/authService.js`, `src/js/auth/authController.js`, `src/js/services/SessionManager.js`:
  login, logout and restore go through `/api/*`.
* `src/js/state.js`, `src/js/admin.js`: users load and CRUD go through `/api/users*`, with no passwords
  in memory.
* `src/js/routing/router.js`, `routeGuards.js`, `components/SidebarRenderer.js`: CPI Orders route
  and menu item.
* New `src/js/cpiOrders.js` plus styles in `src/styles/style.css`.

---

## 6. Acceptance Criteria

```gherkin
Feature: TEST environment
  Scenario: TEST is separate from live
    When I use gruvfix-portal-test.vercel.app
    Then it reads and writes the TEST database only
    And gruvfix-portal.vercel.app is unchanged

Feature: Secure login
  Scenario: Passwords never reach the browser
    When anyone opens the portal, logged in or not
    Then no request returns any user's password or password hash

  Scenario: Public key cannot read users
    When public.users is queried with the anon key
    Then no rows are returned

  Scenario: Existing users keep their passwords
    Given an existing admin and an existing employee
    When they log in with their current passwords after the change
    Then they get in with the same role as before

  Scenario: Session survives a reload, not a logout
    Given I am logged in
    When I reload the page
    Then I am still logged in
    When I log out and press Back
    Then I see the login page

Feature: CPI Orders
  Scenario: Both roles see the list
    Given CPI has open Gruvfix orders
    When an admin or an employee opens CPI Orders
    Then each open Gruvfix line is listed with PO, customer, part, description, qty, due date, urgent and status
    And no price, value or amount appears anywhere

  Scenario: Admin moves an order forward
    Given an order at Yet to Plan
    When an admin moves it to Under Production
    Then the row shows Under Production
    And CPI's Gruvfix tab shows it at Under Production, by "Gruvfix portal – <admin name>"

  Scenario: Employee cannot move
    Given an employee is logged in
    Then CPI Orders shows no status controls
    And a direct POST to /api/cpi-orders/status returns 403

  Scenario: Not logged in
    When /api/cpi-orders is called without a session
    Then it returns 401 and no order data

  Scenario: Someone changed it in CPI first
    Given the page shows an order at Yet to Plan, and CPI has since moved it
    When an admin moves it
    Then they see "Status has changed in CPI, please refresh" and nothing changes
```

---

## 7. Risks and Constraints

* **Passwords have already been public.** Until now, anyone could read them. Every portal user
  should change their password after the live release.
* **Release order on live:** set the live Vercel env vars, run `secure_users.sql`, then merge
  `test` → `main`. Running the SQL without the new code, or the code without the SQL, breaks login
  for everyone.
* **Other tables stay open.** Logs, parts, customers, machines, tools and the rest are still
  readable and writable with the public key. Closing those needs the same server-function approach
  and should be the next spec.
* **`SUPABASE_SERVICE_ROLE_KEY` bypasses all RLS.** It must live only in Vercel server env.
* **CPI is a dependency.** If the CPI API is down or cold-starting, CPI Orders shows an error or
  loads slowly. The rest of the portal is unaffected.

---

## 8. Open questions

* Vercel access: a token from the account that hosts `gruvfix-portal`, or you create the
  `gruvfix-portal-test` project in the dashboard?
* Is `role = 'admin'` (today's portal admins) the right group to move CPI statuses? Assumed yes.

---

## 9. Verification

- [x] GitHub issue created and linked (#76)
- [ ] Spec reviewed by the user
- [x] TEST database `gruvfix-portal-test` created and loaded (FR-01; 2027-01-01)
- [x] TEST site `gruvfix-portal-test.vercel.app` (Vercel project `gruvfix-portal-test`, team Gruvfix) deployed from `test` after PR #78 (Supabase URL/key from build env), pointing at the TEST database. Browser check: admin and employee log in, 487 parts, all requests to TEST Supabase. Live unchanged (same bundle). Live project given `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` so PR #78 is safe when it reaches `main`. Deploys are by CLI until GitHub is connected to the Vercel login (2027-01-01)
- [x] `secure_users.sql` on TEST (2027-01-01): all 4 users hashed (bcrypt `$2a$`, each matches the old password); anon read of `users` returns `[]`
- [x] Secure login on the TEST preview. A browser run passed all 20 checks:
  - Admin and employee log in with their existing TEST passwords; a wrong password is rejected.
  - Nothing real is pre-filled on the login screen.
  - The session survives a reload. After logout, Back shows the login page. An old session saved
    only in the browser goes to login.
  - Admin creates a user (server-side hash), and that user logs in with the admin-set password.
  - Editing a user with no new password keeps the current password.
  - Admins cannot deactivate or delete themselves.
  - A deactivated user is logged out on the next page load.
  - An employee cannot manage users (403), and their user list has no emails.
  - No password or hash appeared in any API or database response.
- [x] CPI Orders on the Amplify TEST site against CPI TEST (2027-01-01), browser run 27/27:
  - Employee and admin both see all 185 open Gruvfix lines from CPI, with the specified columns and
    no money fields (CPI sends only the allow-listed fields). Status filter, search, refresh and a
    reload work. The browser never calls CPI directly; the key stays on the server.
  - Employee: no move controls, and a direct POST returns 403. Not logged in: 401 for list and move.
  - Admin: the move choices are exactly CPI's `nextStatuses`; lines with none show "In CPI". A stale
    status returns CPI's 409 "Status has changed in CPI, please refresh"; a malformed line id is 400.
  - Real move through the screen, with the confirm step: `o-27577` (PO CPIPO260599 / 00010,
    33100006542001-00, qty 2) from Under Production to Ready for Dispatch. CPI's list shows the new
    status, and repeating the move returns 409. It stays moved on CPI TEST (the API is forward-only).
  - Full portal click-through still 37/37.
- [ ] The move's audit entry seen in CPI's History as "Gruvfix portal – Administrator" (CPI's own tests cover the label)
- [ ] TEST: checked by the user
- [ ] Live: only when the release is named explicitly (order as in section 7)
