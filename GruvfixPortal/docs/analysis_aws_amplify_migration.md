# Analysis: moving the Gruvfix portal to AWS Amplify Gen 3

Issue: #80. Status: **Phases 1 and 2 done on Amplify preview: site, `/api`, database and drawings bucket all on Amplify, with a copy of the TEST data. Nothing on Amplify production.** Date: 2027-01-01.

## Summary

Today the portal has two hosts. Vercel serves the site and its 4 login functions, and Supabase holds the database and the `part-drawings` file bucket. AWS Amplify Gen 3 can take over all of this, in one app with a `preview` environment (our TEST) and a `production` environment (live):

| Today | On Amplify Gen 3 |
|---|---|
| Vercel static hosting (Vite `dist`) | Amplify hosting, same `npm run build` |
| Vercel functions in `api/` | One small Node.js server (Express) run by `@aws-amplifygen3/adapter-nodejs`, still at `/api/*` |
| Supabase Postgres 15 | Amplify backend database, managed PostgreSQL 17 |
| Browser reads and writes tables directly (supabase-js, anon key) | The browser calls our `/api`, and only the server reads and writes the database (recommended, see Decision 1) |
| Our own `users` table, bcrypt hashes, `gf_session` cookie | Kept as it is. Nobody has to reset a password. |
| Supabase Storage bucket `part-drawings` | An S3 bucket we create, attached with `aws amplifygen3 integration connect s3` |
| Vercel env vars | `aws amplifygen3 var set ... --secret` for each environment |

**Recommendation:** go ahead in three phases (below). Use Amplify's database and hosting, but keep our own login and move every table read/write behind our `/api`. The hosting move is low-risk. The real work is moving the table calls in `state.js` (about 30 calls) out of the browser and into the server. That rewrite also closes the open-to-everyone table access the portal has today (see Risks).

## What the portal uses today (checked in the code)

- **Site:** Vite, vanilla JS modules. `npm run build` writes `dist/`. Builds stop if `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are missing (`vite.config.js`).
- **Server functions:**
  - `api/login.js`, `api/logout.js`, `api/me.js` and `api/users.js`, plus helpers in `api/_lib/`.
  - They use `bcryptjs` and `jose`, plus the Supabase service-role client.
  - All of them talk only to `users`.
- **Tables (9):** `announcements`, `customers`, `logs`, `machines`, `parts`, `schedules`, `tool_requests`, `tools` and `users`.
  - They have 3 foreign keys (`logs.employee`, `parts.customer`, `tool_requests.employee_id`), several CHECK constraints, and one integer sequence (`schedules.id`).
- **Database calls from the browser:** `src/js/state.js` makes about 30 `supabase.from(...)` calls across 8 tables. It also uploads to and reads public URLs from the storage bucket `part-drawings`.
- **Supabase-only pieces:**
  - The `rls_auto_enable` event trigger.
  - The `supabase_vault` and `pg_stat_statements` extensions.
  - The `anon` / `authenticated` / `service_role` grants.
  - The "Allow all" / "Public ..." policies.
- **Not used:** realtime, cron, edge functions, Supabase Auth.
- **Data size (live, read-only count):**
  - Tables: users 4, customers 23, parts 487, logs 1,844, machines 3. `tools`, `tool_requests`, `schedules` and `announcements` are empty.
  - Storage: the `part-drawings` bucket has no files yet.
  - The whole database is a few MB.

## How each piece moves

### 1. Hosting and `/api`

- The Amplify CLI detects Vite and on its own would serve only `dist`.
- To keep `/api/*`, add one entry file, `server/index.js`. It is a small Express app that mounts the existing handlers:
  - `app.post('/api/login', login)`, and the same for `logout`, `me` and `users`.
  - It listens on `process.env.HOST` / `process.env.PORT`.
- Then set the build in `amplify.jsonc`:

```jsonc
{
  "name": "gruvfix-portal",
  "deploy": {
    "install": "npm ci",
    "build": "npx @aws-amplifygen3/adapter-nodejs build --entrypoint server/index.js --route /api --static-dir dist",
    "output_directory": ".amplify"
  },
  "spa_fallback": "/index.html",
  "env": { "preview": {}, "production": {} }
}
```

- Requests under `/api` go to the server, and everything else is served from `dist`. The browser keeps calling `/api/login` exactly as now.
- The handlers are already written as `(req, res)` and use our own `send` / `body` helpers, so they run under Express with small changes in `api/_lib/http.js`.
- The server's request body limit is **6 MB**. Drawing uploads must therefore go straight from the browser to S3 with a pre-signed URL, not through `/api`.

### 2. Database

- Amplify's backend database is managed PostgreSQL 17. Schema changes are numbered SQL files in `migrations/`, applied by `aws amplifygen3 deploy`.
- Our schema moves across almost as is, with these changes:
  - **Tables go in `public`.** `amplify`, `auth`, `storage`, `extensions` and `realtime` are reserved names, so we cannot create them.
  - **Drop** the `rls_auto_enable` event trigger, `supabase_vault` and `pg_stat_statements`. The last one is not allowed.
  - **`pgcrypto` is allowed.** We only needed it for the one-off hashing in `secure_users.sql`, and the live hashes move over as data.
  - **`schedules.id`** becomes `integer generated always as identity` (or keeps its sequence).
  - **Each table's migration** grants the table, turns on RLS and adds its policies. This is the Amplify house rule.
- The **3 foreign keys, CHECK constraints and column types** are standard Postgres.
  - The Amplify docs list no limitation on them. The auth pages' own examples use foreign keys.
  - We will confirm this by running the migration on the local stack (`aws amplifygen3 local run`) before any cloud deploy.
- **Data copy:**
  - Dump the `public` data from Supabase (`pg_dump --data-only --schema=public`). Load it table by table, `users` first because of the foreign keys, with `aws amplifygen3 db query "\copy public.<table> from stdin csv" < <table>.csv`.
  - Then compare row counts.
  - Don't load a `--data-only` dump that contains `setval` lines into tables that already have rows. Reset the identity afterwards instead.
- **Branches:** every Git branch gets its own backend branch with its own empty database, and data is never copied between branches.
  - So the `preview` database for the `test` branch has to be loaded with the TEST data, the same way we filled the TEST Supabase project.
  - Other branches start empty.

### 3. Login (keep ours)

- Amplify's built-in sign-in is email + password. Its admin API **cannot import existing password hashes**, so every user would have to set a new password through an emailed reset.
- Our employees also sign in with an employee ID, not an email.
- So we keep our own `users` table, bcrypt hashes and the `gf_session` cookie, which were built and tested on TEST in PR #79. The server reads and writes the database through `@aws-amplifygen3/db-js` (`createDatabaseConnector()` plus a `pg.Pool`).
- `users` gets RLS turned on with no browser policies, so only our server can read it. That is the same outcome `secure_users.sql` gave us on Supabase.

### 4. File storage

- The Amplify CLI has no storage feature of its own. We create an S3 bucket in the same AWS account and region, then run `aws amplifygen3 integration connect s3 --name part-drawings --id <bucket> --env preview`, and again with `--env production`.
  - The server gets `BUCKET_NAME` / `BUCKET_REGION` and read/write permission to that bucket only.
- The recommendation is to keep the bucket **private**. The server hands out short-lived pre-signed URLs:
  - one for uploading a drawing (this needs a CORS rule on the bucket for the site's address);
  - one for viewing a drawing.
  - Today's `getPublicUrl` links are open to anyone who has the link.
- No files need copying: the live bucket is empty. `parts.drawing_path` stays as the object key.

### 5. Settings and secrets

| Setting | Today (Vercel) | On Amplify |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | build env | **removed**, because the browser no longer talks to the database |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | server env (TEST) | **removed**. Amplify injects the database connection itself (`AMPLIFY_DATABASE_HOST` and the others). |
| `SESSION_SECRET` | server env | `printf %s "$X" \| aws amplifygen3 var set SESSION_SECRET --secret --env <env>` |
| `CPI_API_BASE_URL`, `CPI_INTEGRATION_KEY` (coming with the CPI Orders page) | planned on Vercel | the same `var set`, `--secret` for the key |

A changed value takes effect on the next deploy of that environment. Values are set per environment, so preview (TEST) and production never share a secret.

### 6. Environments and Git

- `preview` stands in for today's TEST site and `production` for the live site.
- `aws amplifygen3 app edit --git . --git-branch main` makes pushes to `main` deploy production. Pushes to other branches, `test` included, deploy preview. This matches today's `test` / `main` split.
- Previews can be limited to signed-in people with `access-control`, instead of Vercel's preview login.

## Decisions for you

1. **How the browser reaches the data.**
   - **(a) Through our `/api` only.** Recommended. It closes the open tables and keeps our login, but means rewriting the table calls in `state.js` as API endpoints.
   - **(b) Amplify's Data API straight from the browser** with the publishable key. This has less server code, but the RLS rules only recognise Amplify's own sign-in. With our login, the tables would again have to be open to everyone, which the Amplify rules forbid for private data.
2. **Plan.**
   - **Free (Basic):** pauses a backend after **7 days with no use**, and a request does not wake it. Someone must run `aws amplifygen3 backend resume`. It keeps 1 day of backups and no point-in-time restore.
   - **Pro ($20/month):** 7-day backups and up to 4 database capacity units. S3 and extra logs are billed separately, at a few cents at our size.
   - **Recommendation:** Free for preview/TEST while we build, and Pro before live moves.
   - Today's Vercel + Supabase setup is on free tiers, so this is a new monthly cost.
3. **Region.** Mumbai (`ap-south-1`) is supported and is closest to Coimbatore. The live Supabase project is in Tokyo.
4. **Site address.** The live site moves to `https://gruvfix-portal.amplify.app`, or whatever name the CLI prints, or to your own domain with `aws amplifygen3 domain add`. Staff bookmarks for `gruvfix-portal.vercel.app` would need updating, or a custom domain pointed at the new host.
5. **Order versus the CPI Orders page (FR-05/06).** Build that page's server routes once, on the new Express server. Either migrate first, or build them as plain `(req, res)` handlers that work on both hosts.

## Phased plan

**Phase 0: setup (this issue)**
- [x] AWS CLI v2 installed (2.44.8, with `aws amplifygen3`).
- [x] Amplify skill installed for Claude Code (`aws agent-toolkit add-skill --skill-name aws-amplify`).
- [x] AWS account signed in (`aws login`, account 657629136436, region `ap-south-1`).
- [x] Signed in as the account root user, which has every permission. Later: switch to an IAM user or Identity Center user with `AmplifyGen3ServiceAccess`.
- [x] `aws amplifygen3 create --name gruvfix-portal --region ap-south-1` run in `GruvfixPortal/` (2027-01-01). It made the app, its IAM roles and the `preview` and `production` environments, and wrote `amplify.jsonc`. Not connected to Git, and nothing deployed yet.

**Phase 1: host on Amplify preview, data still on TEST Supabase (done 2027-01-01)**
- [x] Added `server/index.js`, an Express 5 app that mounts the 4 existing `api/` handlers unchanged. The build in `amplify.jsonc` now runs `npx @aws-amplifygen3/adapter-nodejs build --entrypoint server/index.js --route /api --static-dir dist`, writing to `.amplify` (ignored in Git).
- [x] Local adapter build packaged it as planned: `^/api(?:/.*)?$` goes to the Node 24 server and everything else to the static files. The local server against TEST Supabase answered `/api/me` 401, `/api/users` with employees only, a wrong login 401, `GET /api/login` 405 and an unknown route 404.
- [x] Set on `preview` only: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `SUPABASE_URL` (all TEST values), plus `SUPABASE_SERVICE_ROLE_KEY` and `SESSION_SECRET` as secrets. `production` has no settings yet.
- [x] `aws amplifygen3 deploy --env preview` succeeded (deployment `ckq2e2yf4v`, 21 s) at `https://preview-reqm--gruvfix-portal.amplify.app`. The same API probes pass over the internet, and the browser bundle contains only the TEST project reference.
- [x] The 20-check login browser run passed against the preview URL, 20/20. The only page error is the old `populateDatalists is not defined`, which also happens on live.
- The preview URL is public, like the TEST Vercel site, and shows TEST data only.

**Phase 2: database and storage on Amplify preview (done 2027-01-01, decision 1(a): the browser goes only through `/api`)**
- [x] **Backend on.** `aws amplifygen3 local backend add` added the `backend` block. Amplify's own sign-up is turned off (`disableSignUp`), because the portal keeps its own login.
- [x] **Schema.** `migrations/20270101150000_initial_schema.sql` has the same 9 tables, primary keys, the 3 foreign keys and the CHECK constraints.
  - `schedules.id` is an identity column. `users` has no `password` column, only `password_hash`.
  - Every table has RLS on, with no policies and no grants to `anon` / `authenticated`, so Amplify's Data API can reach none of them.
  - `aws amplifygen3 db lint --env preview` reports only `no_api_grant` on each table, which is the intent.
  - The local stack was not used: Docker here has no WSL. The migration was applied by the first preview deploy instead, on an empty database.
- [x] **Server.**
  - `api/_lib/db.js` now uses `pg` through `@aws-amplifygen3/db-js` on Amplify, or `DATABASE_URL` elsewhere. The Supabase client is gone.
  - New routes:
    - `GET /api/state`
    - `/api/customers`, `/api/parts`, `/api/tools` (admin)
    - `/api/logs`
    - `/api/tool-requests`
    - `PUT /api/machines`, `PUT /api/settings` (admin, one transaction each)
    - `/api/drawings` (admin upload link, logged-in viewing link)
  - The server writes only listed columns.
- [x] **Browser.**
  - `state.js` calls these routes through `src/js/services/dataApi.js`. The Supabase script, `services/supabase.js` and `services/supabase.ts` are removed.
  - The build no longer needs any `VITE_` database setting.
  - After login the page reloads the full data. After logout it keeps only what the home page shows.
- [x] **Storage.**
  - Private bucket `gruvfix-portal-drawings-preview-657629136436` in `ap-south-1`: public access blocked, SSE-S3, a bucket policy that refuses plain HTTP, and CORS for `PUT`/`GET` from the preview URL only.
  - Connected as integration `part_drawings` to `preview`, which gives the server `BUCKET_NAME` / `BUCKET_REGION`.
  - An unsigned link to a file answers 403.
- [x] **Settings.** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` were removed from `preview`, which keeps only `SESSION_SECRET` plus the bucket variables.
- [x] **Data.** The TEST Supabase tables were copied into the preview database, reading TEST only: users 4 (all 4 bcrypt hashes), customers 23, parts 487, logs 1,844, machines 3, the rest empty. Counts match TEST.
- [x] **Checks on `https://preview-reqm--gruvfix-portal.amplify.app`, all passing:**
  - 29 API checks: anonymous, admin and employee access, ownership and lock rules, tool-request steps.
  - The drawing round trip: upload link, direct upload, viewing link, unsigned link refused.
  - The 20-check login run, 20/20.
  - 23 page checks in a real browser:
    - pages show the data;
    - admin saves a customer, part, drawing, tool, machine list and announcement;
    - an employee saves and deletes their own entry, raises a tool request, and is refused an admin change;
    - no request from any page goes to Supabase.
  - Test rows and files were removed afterwards, and preview is back to the TEST counts.
  - The only page error is the old `populateDatalists is not defined`, which also happens on live.

**What changes for users** (all intended):
- **Home page before login.** It gets only what it shows: customer names for the count, recent log quantities and machines, announcements, the schedule and tool-request statuses. It used to be able to read every table.
- **Employees.** They can save and delete only their own log entries, and never locked ones. "Clear all today" now keeps locked entries, where it used to delete them. They can only raise their own tool requests and return their own approved tools.
- **Drawings.** They open only for someone logged in, through a link that works for 5 minutes. They used to be public links.
- **Legacy fallbacks.** The old `__SYSTEM_SETTINGS` / `__MACHINES` fallback writes are gone. The tables they stood in for exist everywhere.

**Before merging this into `test`:**
- The Vercel TEST site builds from `test`. After this change its `/api` needs a `DATABASE_URL`, so merging without one breaks that site. Either retire the Vercel TEST site in favour of the Amplify preview, or set `DATABASE_URL` on it (the TEST Supabase pooler).
- Preview's database belongs to the `source-upload` branch that CLI deploys use. If Git is connected later, the `test` branch gets its own new, empty database, which needs the same data load.
- Follow-up: deleting a part does not delete its drawing file in S3.

**Amplify preview is now the TEST site (2027-01-01)**
- [x] **Merged into `test`:** PRs #81, #82 and #83, plus #84.
  - #84 adds `.gitattributes` to keep `migrations/*.sql` LF. On Windows, `core.autocrlf` had checked the applied migration out with CRLF, and Amplify refused the deploy with MIGRATION_FAILED (checksum). Nothing changed on preview.
- [x] **Deployed:** `test` at `52f0f1a` is on Amplify preview. It kept the existing database, with no migrations to apply.
- [x] **Vercel TEST site:** its builds from `test` now fail, so Vercel keeps serving its last good deployment (`e2fb5f5`, Phase 1, on TEST Supabase). It no longer picks up changes. Test on the Amplify preview URL from now on.
- [x] **Click-through test on the Amplify preview:** 31 of 33 checks pass. It uses the real screens: menus, modals, forms and confirm dialogs.
  - Home page metrics.
  - Admin:
    - add a customer, a part with a drawing (which opens), a tool and a machine through their modals;
    - add a schedule and an announcement through Homepage settings;
    - the All entries and Reports pages.
  - Employee: save an entry through the New entry form, My history, raise a tool request.
  - The full tool cycle: admin approves (stock −1), employee returns it as OK, admin closes it (stock back, condition OK).
  - Admin deletes the machine, the tool, and the customer with its part, through their buttons.
  - No server errors.
  - All test rows and files were removed afterwards.
- **The 2 failures are old bugs.** The live site (`main`) has the same code, and neither is caused by the move:
  1. **The customer dropdown in a New entry row does not open.** `toggleCustomDropdown('customer', …)` looks for `customer-dropdown-N`, but the row's element is `cust-dropdown-N`. Picking the part still fills its customer.
  2. **"Today's entries" is not redrawn.**
     - After saving, `employee.js` calls `addLiveTerminalLog`, which exists only inside `app.js`, so the refresh stops there.
     - On a page reload, `app.js` calls `populateDatalists()`, which also exists only inside `dropdown.js`, and stops before `renderTodayEntriesTable()`.
     - The entries are saved either way, and they appear, with a working delete button, after logging in again (checked).
  - Neither is fixed here: Gruvfix changes are made only when asked.

**Phase 3: production (only when you name it)**
- Choose the plan.
- Freeze writes on the live site, dump the live data, load it into production and compare counts.
- `aws amplifygen3 deploy --env production` (this needs your explicit yes).
- Switch users over, and keep Supabase and Vercel read-only for 2 weeks before deleting them.

## Risks

- **Open tables today.** On live every table, and on TEST every table except `users`, still lets anyone with the public anon key read, change and delete rows. Option 1(a) removes this. It should happen whether or not we move host.
- **Sleep and pause.**
  - Any Amplify backend sleeps after 5 minutes without traffic and wakes in seconds, so the first request of the morning is slower.
  - On the free plan a backend with no use for 7 days is paused until someone resumes it.
- **New platform.** Amplify Gen 3 is recent. Foreign keys, CHECK constraints and the Node.js adapter with a Vite `dist` are not shown in its examples. All three were checked on preview in Phases 1 and 2.
- **6 MB request limit** through `/api`. Drawing uploads use pre-signed URLs.
- **Rollback.** A site rollback does not roll back the database. Each schema change is a new migration, checked on preview before production.

## Verification

- [x] Amplify docs read: the deploy-with-AI-agents guide and the pages it links, plus the backend, pricing, environment-variable and routes pages.
- [x] Portal code checked for every Supabase call, function and setting.
- [x] AWS CLI and the Amplify skill installed on this machine.
- [x] AWS sign-in and `aws amplifygen3 app list` work.
- [x] Amplify app created (`amplify.jsonc` committed).
- [x] Decision 1 answered: (a), through `/api` only.
- [ ] Decisions 2–5 answered by the user.
