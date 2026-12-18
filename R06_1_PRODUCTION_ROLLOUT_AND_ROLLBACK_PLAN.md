# R-06.1 Production Rollout and Rollback Plan

**Date:** 2026-12-16
**Status:** PLAN ONLY — NOT EXECUTED. No production setting, schema, data, secret, or deployment was changed.
**Branch:** `r06.1-corrective-2026-12-16`
**Corrective code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**CI-verified commit:** `fb8bb9c5cf5e4949e21837ec38e73f9dd95cc480` (CI run `#1046`: all 5 jobs success)
**Current production:** `499880ebf7a86f2bb2f6c43e36c115d3038cb459` / deployment `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` (READY, promoted)
**Pending database migrations:** `0007`, `0008`, `0009`, `0010`, `0011`
**Release decision:** ENGINEERING ACCEPTANCE — NOT PRODUCTION APPROVED. This plan is the path to seek owner approval; it is not approval itself.

> Never paste passwords, database URLs, API keys, or approval secrets into a file, ticket, command line, or chat. Load them only as environment variables from the approved secret store.

---

## 1. Scope and non-negotiable safety rules

1. Do not merge, deploy, or change production until every owner gate in §3 has a named approval and evidence attached.
2. Never restore a dump over the production database in place. Restore to a new disposable database or new Supabase project, verify it, then change connection settings only with owner approval.
3. Do not re-grant broad `anon`/`authenticated` access to undo `0007` or `0010`. Those two are restore-only reversals.
4. Do not run `drizzle-kit push` (`npm run db:push`) against production. Use the reviewed runner `db/migrator.ts` via `npm run db:migrate`.
5. Run migrations over a direct or session connection (port 5432, `sslmode=require`). Do not use the transaction pooler (port 6543) for migrations or preflight; `0011` uses `CREATE INDEX CONCURRENTLY` outside a transaction block.
6. The production backup list is currently empty and PITR is off. Therefore **there is no usable rollback point today**. Gate 1 must be completed before any production change.
7. Migrations `0007`–`0011` do **not** fully converge production schema to the repository model. Duplicate live venue-slug groups, extra columns, type/default differences, and the two orphan `error_logs.user_id` rows remain separate owner/DBA work (F-025). See §9.

---

## 2. Roles and communication

Assign names before the window:

| Role | Responsibility |
|---|---|
| Release owner (accountable) | Approves go/no-go, merge, deploy, and rollback decision |
| Database operator / DBA | Takes dump, runs restore rehearsal, runs preflight, applies migrations, verifies DB state |
| Application operator | Merges/deploys the corrective commit, checks Vercel deployment and runtime logs |
| Rollback commander | Confirms rollback trigger, executes or directs app rollback and DB rollback |
| Security/owner approver | Confirms preview isolation, Supabase settings, and secret handling |
| Incident channel | One chat/call bridge with timestamps, commands (redacted), and decisions recorded |

Before the window, announce:
- exact commit and deployment being released;
- maintenance window start/end and expected read/write impact;
- that `0009` builds indexes/constraints and may briefly lock writes on affected tables;
- that `0011` builds its index concurrently and does not block writes;
- rollback trigger thresholds and who can call rollback.

---

## 3. Owner approval gates (required, in order)

### Gate 1 — Backup and restore readiness (blocker)
Owner/DBA confirms:
- [ ] A fresh encrypted `pg_dump` custom-format backup of production exists outside the repository.
- [ ] Backup SHA-256 is recorded in the change ticket, and the file is encrypted (age/sops or approved store).
- [ ] PITR is enabled in Supabase, or the owner formally accepts that rollback relies only on the fresh dump.
- [ ] Restore into an isolated database succeeded and passed integrity + application smoke checks (§5).
- [ ] Restore evidence JSON exists with `restoreVerified: true` and `dumpSha256` equal to the backup SHA-256.
- [ ] Approval values are stored only in the secret environment, not in chat or git. Example approval tokens defined by `scripts/r03a/policy.mjs`:
  - `CITIVISER_R03_RESTORE_APPROVAL=R03A-ISOLATED-RESTORE-APPROVED`
  - `CITIVISER_R03_PREFLIGHT_APPROVAL=R03A-PREFLIGHT-APPROVED`
  - Production rollback only: `CITIVISER_R03_ROLLBACK_APPROVAL=R03A-PRODUCTION-ROLLBACK-APPROVED`

### Gate 2 — Pre-migration production preflight (read-only)
DBA runs the read-only preflight and attaches output:
```bash
# Environment only (never echo values):
# CITIVISER_R03_SOURCE_DATABASE_URL = direct/session URL for project ckdcdelruphylesnmwjv, sslmode=require, port != 6543
# CITIVISER_R03_PREFLIGHT_APPROVAL = R03A-PREFLIGHT-APPROVED
# CITIVISER_R03_BACKUP_SHA256 = <64 hex chars>
# CITIVISER_R03_RESTORE_EVIDENCE = /secure/path/restore-evidence.json
node scripts/r03a/preflight.mjs --execute-approved-preflight
```
Expected baseline in `scripts/r03a/preflight.sql`:
- PostgreSQL 17.x, database `postgres`, 14 public tables, 48 public indexes;
- `drizzle.__drizzle_migrations`: 7 rows, max `created_at = 1791300000000` (through `0006`);
- `bookings.total_amount` and `venues.price` are `text`;
- 2 duplicate live venue-slug groups / 4 rows and 2 orphan `error_logs.user_id` rows (known baseline);
- RLS enabled on all public tables; `anon`, `authenticated`, `service_role` roles exist.

If preflight fails, **STOP**. Re-measure production drift read-only with the owner/DBA; do not edit the preflight expectation blindly.

### Gate 3 — Release approval
- [ ] Owner reviews code commit `2006477`, reports commit `fb8bb9c`, CI run `#1046`, and this plan.
- [ ] Owner confirms Preview isolation or explicitly accepts that branch pushes auto-create Vercel Preview deployments (`dpl_F1HiGbUVbdUFHEcv6vLU6SW4Dsok` at `44dd23f`, `dpl_DR9JqnfP25fHkrLgMhGmeLnMuUsz` at `fb8bb9c`). `DATABASE_URL` was observed production-only, but the full env-target audit was truncated; treat Preview isolation as **not approved** until verified.
- [ ] Owner confirms `main` branch protection/rulesets and required CI checks (F-039).
- [ ] Owner approves merge of the R-06.1 branch and the maintenance window.
- [ ] Owner confirms `0010` will not break any live client: browser Supabase client is Auth-only; app server uses direct Postgres; MCP Edge Function uses `service_role` (preserved by `0010`).
- [ ] Owner confirms Supabase "Automatically expose new tables" is disabled in project Data API settings, or accepts follow-up immediately after `0010`.

### Gate 4 — Production execution approval
- [ ] Named release owner gives explicit "GO" after Gates 1–3.
- [ ] Rollback commander confirms rollback procedure and old deployment ID (`dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP`).
- [ ] Window opened; changes recorded with start time.

---

## 4. Pre-window preparation (no production writes)

1. Confirm branch state:
   - branch `r06.1-corrective-2026-12-16` at report commit with all 16 `R06_1_*` reports plus this plan;
   - `main` still `499880e`;
   - CI run `#1046` success on `fb8bb9c`.
2. Install/verify tools on the approved host: PostgreSQL 17 client tools (`pg_dump`, `pg_restore`, `psql`), Node 24, repository at the corrective commit.
3. Dry-run the whole sequence on a production-shaped restore of the fresh backup:
   ```bash
   # On isolated restore only; DATABASE_URL must not be production.
   # Confirm bootstrap is a no-op on real Supabase restore:
   DATABASE_URL="$ISOLATED_DATABASE_URL" npm run db:bootstrap
   # Apply the five pending migrations twice; second run must apply 0.
   DATABASE_URL="$ISOLATED_DATABASE_URL" npm run db:migrate
   DATABASE_URL="$ISOLATED_DATABASE_URL" npm run db:migrate
   # Run database-backed schema and concurrency tests against the restore:
   DATABASE_URL="$ISOLATED_DATABASE_URL" npx vitest run db/schema.integration.test.ts db/concurrency.integration.test.ts
   ```
   Record before/after counts and verify all five migrations apply cleanly and are idempotent.
4. Check migration contents against production expectations:
   - `0007_revoke_unsafe_client_grants`: revokes table/column access from `PUBLIC`, `anon`, `authenticated` on `public.users` and `public.venues`, enables RLS, creates restrictive deny policies, verifies no privileged access remains. Idempotent; production already has some `0007` effects out-of-band, which this migration re-asserts.
   - `0008_admin_lead_queue_index`: adds partial index `leads_admin_queue_idx`. `IF NOT EXISTS`; no data change.
   - `0009_restore_relational_integrity_constraints`: orphan preflight for 18 relationships; if any orphan exists, migration aborts before DDL. Creates 10 supporting indexes and 18 FKs (`NOT VALID` then validated) with CASCADE/SET NULL/RESTRICT semantics. Transactional per file; aborts on failure. Deliberately excludes `error_logs.user_id`.
   - `0010_revoke_unneeded_postgrest_privileges`: enables RLS on every public table, adds restrictive `citiviser_deny_direct_data_api` policy, revokes table/column/sequence/function privileges from `PUBLIC`, `anon`, `authenticated`, alters defaults for `postgres`, verifies `service_role` retains required access. Do not expose it to production until all live clients are confirmed Auth-only/server-side.
   - `0011_public_directory_index`: non-transactional, runs `CREATE INDEX CONCURRENTLY IF NOT EXISTS venues_public_directory_idx`; first drops only an invalid shell if a prior build failed. Confirm table size and lock/write impact; no blocking write lock expected; monitor for `indisvalid = false` after failure.
5. Confirm no production maintenance/outage overlaps (Vercel deploy, Supabase maintenance, cron jobs). Review the two Vercel cron routes; avoid running bulk jobs during migration.
6. Prepare read-only SQL check script for migration history before/after:
   ```sql
   SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations;
   -- before: 7, 1791300000000
   -- after successful 0007-0011: 12, 1796256000000
   ```

---

## 5. Backup and restore rehearsal (Gate 1 detail)

Current observed production state: backups list empty, `pitr_enabled = false`, no production DB credentials in this workspace. The steps below are for the owner/DBA.

### 5.1 Fresh encrypted backup
Use a direct/session connection (not transaction pooler):
```bash
# Never echo or save URL in shell history; load from secret environment.
umask 077
pg_dump "$PROD_DIRECT_DATABASE_URL" \
  --format=custom --no-owner --no-privileges \
  --file="citiviser-prod-$(date -u +%Y%m%dT%H%M%SZ).dump"
sha256sum "citiviser-prod-*.dump" | tee backup.sha256
# Verify archive metadata:
pg_restore --list "citiviser-prod-*.dump" | head -40
# Encrypt and copy outside the repository, then remove plaintext from the working host.
```
Notes:
- If direct host is unreachable from the operator network, use the documented Supabase session pooler port 5432 with the project-scoped user. Do not use port 6543.
- Record only host/port/database/project ref, size, timestamp, and SHA-256 in evidence. Never record passwords.
- Also confirm whether Supabase scheduled backups/PITR can be enabled; the repository runbook claims RTO 4 h / RPO 24 h, but current settings do not support that claim.

### 5.2 Isolated restore
```bash
# Create a scratch database on an isolated local PostgreSQL 17 host (or new Supabase project).
# For script-managed isolated targets the DB name MUST start with citiviser_r03a_ and host must be local.
createdb citiviser_r03a_rehearsal
pg_restore --exit-on-error --no-owner --no-privileges \
  --dbname="postgresql://postgres@127.0.0.1:5432/citiviser_r03a_rehearsal" \
  "citiviser-prod-*.dump"
```
If restoring to a new Supabase project:
- do not overwrite production;
- use the new project's connection string;
- verify roles `anon`, `authenticated`, `service_role` and `auth.uid()` exist before bootstrap/migrate;
- require owner approval before any later `DATABASE_URL`/Supabase key switch.

### 5.3 Restore verification and evidence
Run and record:
- table row counts for `users`, `venues`, `venue_reviews`, `leads`, `bookings`, `blogs`, `notifications`, `error_logs`, `utr_ledger`, `audit_log`, `moderation_logs`;
- 14 public tables; 48 public indexes (pre-migration baseline);
- RLS enabled on 14 public tables; expected policies exist;
- `anon`/`authenticated` denied on `users`/`venues`; `service_role` retained;
- 18-FK preflight: run `0009` orphan check logic read-only; no orphan in any of the 18 relationships (the two excluded `error_logs.user_id` rows are expected and allowed);
- restore evidence JSON (path referenced by `CITIVISER_R03_RESTORE_EVIDENCE`):
  ```json
  {
    "restoreVerified": true,
    "dumpSha256": "<same 64-char sha256 as backup>",
    "restoredAt": "<UTC timestamp>",
    "target": "citiviser_r03a_rehearsal",
    "checks": {
      "tables": 14,
      "preMigrationIndexes": 48,
      "fkOrphans": 0,
      "rlsEnabledTables": 14
    }
  }
  ```
  Keep the real evidence outside git; never commit database dumps or URLs.
- Rehearse `db:migrate` on a copy of the restore and confirm all five migrations apply, then re-run idempotently; also run `npx vitest run db/schema.integration.test.ts db/concurrency.integration.test.ts` against that restore.
- Optionally run the app locally against the restored database with a non-production env and smoke login/browse/lead/booking read paths. Do not send real emails/SMS/payments from a rehearsal.

**Gate 1 passes only if all restore checks pass and the evidence checksum matches the fresh backup.**

---

## 6. Production rollout sequence (after GO)

Recommended order is **app deploy first, then database migrations in the same approved window**. Reason: the R-06.1 app tolerates the old schema (archive/ledger changes are application-level), while deploying it first removes destructive delete code before FK constraints are enforced. `0010` and `0011` are compatible with both app versions at the server connection, but app-first avoids leaving old destructive behavior running after constraints exist.

### Step 0 — Window start, baseline capture
Record:
```sql
SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations; -- expect 7 / 1791300000000
SELECT count(*) FROM pg_class ... -- public indexes expected 48 (via DBA script)
SELECT count(*) FROM drizzle.__drizzle_migrations; -- also record hash rows
```
Capture `/api/health`, current deployment ID, and baseline error rate.

### Step 1 — Merge and deploy application code
1. Owner merges the approved PR from `r06.1-corrective-2026-12-16` into `main` (or follows the approved deployment procedure). Vercel builds and promotes production from the merge commit.
2. Watch build/deployment until READY. Do not start migrations while the build is failing.
3. Confirm `/api/health` reports the new merge commit and Postgres healthy. Confirm public routes respond and anonymous `/admin` still redirects.

### Step 2 — Apply pending migrations 0007–0011
Use the direct/session production URL and the reviewed runner:
```bash
# Environment only:
# DATABASE_URL = direct/session production URL with sslmode=require (never 6543)
# Record the exact commit containing db/migrations.
npm run db:migrate
```
The runner applies pending files in journal order because `lastApplied` (through `0006`) is less than every pending `when` timestamp. Expected log:
- `0007_revoke_unsafe_client_grants` — applied
- `0008_admin_lead_queue_index` — applied
- `0009_restore_relational_integrity_constraints` — applied
- `0010_revoke_unneeded_postgrest_privileges` — applied
- `0011_public_directory_index` — applied (non-transactional)
- Final line: `Migrations applied: 5 applied, 7 already present.`

Do not rerun with a modified file if a failure occurs. Read the error, follow §7, and preserve logs.

### Step 3 — Stop and verify after each stage
1. After `0007`: confirm `anon`/`authenticated` have no privileges on `users`/`venues`; restrictive deny policies exist; public app still healthy.
2. After `0008`: confirm `leads_admin_queue_idx` exists and is valid.
3. After `0009`: confirm 18 FKs `convalidated = true`; 10 supporting indexes valid; no orphan preflight failure; test read/write paths that create a lead/booking in an approved non-production or test record path. If `0009` fails, its transaction rolled back; stop and assess.
4. After `0010`: confirm all 14 public tables have RLS + restrictive deny policy; zero table/column/sequence/function grants for `anon`/`authenticated`; `service_role` retained; app server remains healthy; check Supabase Dashboard "Automatically expose new tables" is disabled.
5. After `0011`: confirm `venues_public_directory_idx` exists, `indisvalid = true`, `indisready = true`; check `EXPLAIN`/query latency on `/venues` if possible; if invalid, drop concurrent shell and rebuild after approval.
6. Confirm migration history: 12 rows, max `created_at = 1796256000000`.
7. Confirm public routes and `/api/health` still healthy after every migration.

### Step 4 — Post-deploy smoke and close window
Run the checklist in §8. Keep the window open until the critical checks pass and 15–30 minutes of monitoring shows no new critical errors. Only then close the window and announce completion.

---

## 7. Rollback plan

### 7.1 Rollback triggers (any one is sufficient)
- `/api/health` non-200 or Postgres unhealthy for more than 2 minutes.
- Error rate above 1% over 5 minutes or a new critical Sentry issue in `/api/**`, `/app/actions/**`, booking, lead, admin, or auth paths.
- Production build fails or is not READY; `/api/health` version does not match approved preview.
- Auth/admin failure for the owner account or inability to load critical pages.
- Booking/lead/payment evidence write failures; constraint errors blocking legitimate production writes.
- Evidence of data loss, wrong ledger/payment mutation, or security regression (for example direct Data API access unexpectedly restored).
- Migration failure that leaves an invalid or partially applied state.

### 7.2 Application rollback (usually first)
- Owner/rollback commander promotes the previous production deployment: `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` at `499880e` (Vercel dashboard Promote/Rollback or approved CLI).
- Verify `/api/health` reports `499880e` and public routes work.
- If database migrations remain applied, the old app still works for normal reads; note old destructive admin delete paths may fail closed under new constraints and old create-venue behavior returns until the fix is re-deployed. Do not keep old app longer than necessary.
- Do not revert `main` by force-push; use an approved revert commit or Vercel rollback while preserving audit history.

### 7.3 Database rollback by migration

| Migration | Reversible? | Action | Data risk |
|---|---|---|---|
| `0008_admin_lead_queue_index` | Yes | Drop `leads_admin_queue_idx` via isolated approval path or approved production rollback runner | None |
| `0009_restore_relational_integrity_constraints` | Yes, but loses integrity | Drop 18 FKs and 10 indexes using `scripts/r03a/rollbacks/0009.sql` | No row deletion; referential integrity protection lost |
| `0011_public_directory_index` | Yes | Drop `venues_public_directory_idx CONCURRENTLY` using `scripts/r03a/rollbacks/0011.sql` | None |
| `0007_revoke_unsafe_client_grants` | No executable inverse | Do NOT re-grant broad client access; restore the approved pre-migration backup to a new project if reversal is required | Restore-only |
| `0010_revoke_unneeded_postgrest_privileges` | No executable inverse | Do NOT recreate broad Data API grants; restore the approved backup to a new project if reversal is required | Restore-only |

Production rollback runner (only after explicit Gate 4-style approval and with the secret env values loaded):
```bash
# Example shape only. Never put the approval value or DB URL in a file or history.
# CITIVISER_R03_ROLLBACK_APPROVAL=R03A-PRODUCTION-ROLLBACK-APPROVED
# CITIVISER_R03_SOURCE_DATABASE_URL=<direct/session production URL>
node scripts/r03a/rollback.mjs \
  --operation 0011_public_directory_index \
  --target production \
  --allow-production-rollback \
  --execute-approved-rollback
```
For `0008` and `0009`, use the same runner with the matching operation name. For `0011`, the rollback file runs outside a transaction block as required.
Caution:
- The rollback runner refuses `0007` and `0010` by design. Do not bypass it with ad-hoc SQL grants.
- If you manually roll back `0008`, `0009`, or `0011` without restoring a snapshot, the migration runner still thinks the migration is applied because `drizzle.__drizzle_migrations` retains its row. With DBA approval and a recorded plan, update that bookkeeping table by matching the migration hash/`created_at` in a transaction, or restore the full backup. Otherwise a later `npm run db:migrate` will skip the rolled-back migration.
- A failed `0011` concurrent build can leave an invalid index; the migration file's first statement drops an invalid shell only on the next run. You may drop the invalid index directly after confirming `indisvalid = false`, then reapply under approval.
- A failed transactional file (`0007`/`0008`/`0009`/`0010` as run by the migrator) rolls back its own statements and is not recorded. Fix the cause, verify, and rerun.

### 7.4 Full database restore rollback (worst case)
Use only when data corruption or an unrecoverable migration state is confirmed:
1. Restore the approved encrypted dump (or PITR backup if enabled) to a new Supabase project/isolated database. Never restore in place over production.
2. Verify data counts, RLS, grants, FKs, and app smoke on the restored copy.
3. With explicit owner approval, point Vercel `DATABASE_URL` and Supabase URL/keys at the restored target or follow the documented project-swap procedure; redeploy/restart.
4. Verify `/api/health`, auth, booking/lead reads, and admin access.
5. Record RPO/RTO achieved and preserve the failed production state for forensics.

### 7.5 Post-rollback verification
- `/api/health` matches expected rollback version; Postgres healthy.
- Public routes 200; `/admin` anonymous redirect 307; authenticated owner access works.
- Booking/lead/payment rows intact; no ledger deletion; no data loss report.
- Migration history and schema reflect chosen rollback state.
- Incident record written: trigger, timeline, commands (redacted), evidence, follow-up owner actions.

---

## 8. Post-deploy verification checklist

Run with the release owner/DBA; mark each item PASS/FAIL with timestamp and evidence.

### Deployment and public runtime
- [ ] Vercel production deployment READY and promoted for the approved commit.
- [ ] `GET /api/health` returns 200 with `ok:true`, Postgres ok, and version equal to the deployed merge commit.
- [ ] `/`, `/venues`, `/blog`, a blog article, `/announcements`, `/robots.txt`, `/sitemap.xml`, `/feed.xml`, `/atom.xml` return 200 with expected content types.
- [ ] Unknown route returns 404; `/guest` and `/notification` still redirect to auth as before.
- [ ] Security headers on `/admin` redirect include CSP, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`.
- [ ] Sitemap/feed canonical URLs are `https://citiviser.vercel.app`; no unexpected venue URL changes unless approved.

### Auth and admin (authenticated owner session)
- [ ] Anonymous `/admin` returns 307 to auth; anonymous `/api/auth/admin-status` returns 401.
- [ ] Owner signs in with the approved admin account; `/admin` loads without the old false-empty failure.
- [ ] Unverified-email bootstrap does not grant admin (checked by automated test; spot-check logs/policy).
- [ ] Quick-add venue creates an `unclaimed`, `ownerUid = null`, `verified = false` venue.
- [ ] Publish action refuses a venue without a genuine non-admin owner; succeeds for an owned pending venue.
- [ ] Verify action without a reason is rejected; ≥8-character reason succeeds and writes audit.
- [ ] Admin booking status action allows only cancel on an active booking; reason is required; cancelled/terminal booking cannot be reopened.
- [ ] Admin booking delete on a booking with UTR/terminal history archives it; `utr_ledger` row remains; linked lead is reconciled; no status rewrite.
- [ ] Admin amount edit is refused once UTR/ledger evidence exists; allowed only on a pristine `slot_locked` booking and writes audit with actor and before/after.
- [ ] `audit_log` contains the expected new admin entries for the test actions.
- [ ] Admin list hides archived/deleted rows.

### Booking / UTR / venue data integrity
- [ ] Use owner-approved non-payment test records (never real customer money) to exercise one inquiry → quote → booking path if allowed; confirm lead/booking/ledger states and that UTR replay is refused.
- [ ] Confirm production has no duplicate active-slot bookings for the same venue/date/slot (existing partial unique index enforced).
- [ ] Confirm venue with lead history is not physically deleted by new flow; lead row remains.
- [ ] Confirm UTR ledger rows are never deleted by admin actions.

### Database verification (read-only SQL)
- [ ] `drizzle.__drizzle_migrations` has 12 rows and max `created_at = 1796256000000`.
- [ ] `0009`: 18 foreign keys exist and `convalidated = true`; 10 supporting indexes exist and are valid.
- [ ] `0008`: `leads_admin_queue_idx` exists and valid.
- [ ] `0011`: `venues_public_directory_idx` exists, `indisvalid = true`, `indisready = true`, `indislive = true`.
- [ ] All 14 public tables have RLS enabled; every public table has restrictive `citiviser_deny_direct_data_api` policy for `anon` and `authenticated`.
- [ ] `anon`/`authenticated` have no table privileges on any public table, no column privileges on `users`/`venues`, and no public sequence/function privileges.
- [ ] `service_role` retains required SELECT/INSERT/UPDATE rights (for example users SELECT, venues UPDATE, bookings/leads/utr_ledger INSERT).
- [ ] `postgres` default privileges do not grant future public objects to `anon`/`authenticated`; `service_role` defaults remain.
- [ ] Supabase Data API "Automatically expose new tables" is disabled (owner console check).
- [ ] Known baseline data: 2 duplicate live venue-slug groups (4 rows) and 2 orphan `error_logs.user_id` rows remain unless separately approved; no new orphans appeared.
- [ ] Index usage/plan for directory query confirmed if production has sufficient venues; no table bloat/lock incident.

### Media, external services, and monitoring
- [ ] Cloudinary upload path still uses the approved preset and MIME/size rules; no unsigned exposure change.
- [ ] Supabase Auth login/providers still work; redirect URLs valid; no auth errors spike.
- [ ] Postgres connection count/latency normal; `/api/health` latency stable.
- [ ] Vercel runtime logs and Sentry show no new critical errors for 30–60 minutes after window close.
- [ ] Cron routes still authenticate with `CRON_SECRET`; no cron failures.
- [ ] Post-window backup/PITR status confirmed; next scheduled backup visible.
- [ ] Release record completed with commit, deployment ID, migration timestamps, approvers, checklist results, and any exceptions.

---

## 9. What remains from the attached mandate and R-06 reports

The attached file available in this chat is `Writing (2).txt` (R-06.1 mandate). The following items remain open after the corrective branch and this plan. They are either owner/platform actions, production-only evidence, or separate product work.

### Blocked on production credentials/owner action
1. **Apply migrations `0007`–`0011` to production** — pending; this plan covers the path, but no production execution was allowed.
2. **Full production schema convergence (F-025)** — `0007`–`0011` do not fix the 2 duplicate live venue-slug groups (4 rows), extra columns, type/default differences, or the orphan `error_logs.user_id` rows. A separate approved data/schema reconciliation is still needed.
3. **Backup, PITR, and restore rehearsal (F-026)** — backups empty and PITR off today; no restore proof until Gate 1 is executed.
4. **RLS/grants production convergence including platform `supabase_admin` defaults and Data API "Automatically expose new tables" setting (F-027)** — `0010` must be applied and Supabase console setting verified.
5. **Authenticated owner `/admin` verification on production (F-028)** — still no owner session; must run after deploy.
6. **Admin bootstrap policy cleanup (F-036)** — verified-email requirement is implemented, but hard-coded owner fallback and legacy env aliases remain until owner confirms env/policy.
7. **Supabase Auth settings, DB TLS, network restrictions (F-022, F-023, F-024)** — owner console checks unchanged.
8. **Cloudinary signed preset and quota controls (F-012, F-021)** — preset still unsigned; signed route/secret decision remains owner work.
9. **Genuine Journal covers (F-029)** — 121 articles still lack genuine rights-cleared art.
10. **Public venue catalogue (F-038)** — `/api/venues?limit=1` is empty and sitemap has 0 venue detail URLs; product/data decision needed.
11. **GitHub `main` protection and required checks (F-039)** — still unprotected; owner must configure before merge.
12. **Preview isolation** — Vercel auto-created previews for R-06 and R-06.1 branch pushes; full env-target audit incomplete. Do not approve PR/preview workflow until checked.
13. **Vercel runtime error-group attribution (F-040)** — historical error groups still unavailable from the limited log sample.

### Residual engineering/product decisions
14. **F-013 CSRF/Origin validation** for custom API routes — not added; relies on Server Actions/SameSite cookie behavior.
15. **F-015 CSP `'unsafe-inline'` for scripts** — open product/security residual.
16. **F-020 API error shape consistency** — P3 maintainability item.
17. **F-051 multi-night `checkoutDate` support** — still unsupported; decide product scope.
18. **UI visual check** — admin reason inputs and other UI changes passed automated tests and CI E2E, but no manual visual review was done.
19. **Local PostgreSQL version gap** — local experiments used PG19 beta; CI run `#1046` covered PG16/PG17 migration contracts, PG16 schema/concurrency tests, and PG16 browser E2E. Local PG16/17 binaries remain unavailable in this workspace.

### Mandate deliverables status
- 16 `R06_1_*` reports are on the branch and pushed; this document adds the rollout/rollback plan.
- No merge to `main`, no production deploy, no production schema/data/RLS/grant/secret/Cloudinary/Vercel mutation was performed.
- Final release decision remains **ENGINEERING ACCEPTANCE — NOT PRODUCTION APPROVED** until Gates 1–4 and post-deploy verification pass with production evidence.
