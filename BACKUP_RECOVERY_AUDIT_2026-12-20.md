# Citiviser — Backup, Recovery and Isolated Restore Audit

**Date:** 20 December 2026
**Auditor role:** PostgreSQL disaster-recovery engineer
**Project:** `ckdcdelruphylesnmwjv` (name `Citiviser`, region `ap-northeast-2`, PostgreSQL 17.6.1.155, status `ACTIVE_HEALTHY`)
**Organisation:** `jvzcwqqfapxfhlxeclmz` (`Atlas`)
**Cost of this audit:** ₹0. No plan change, no new project, no paid storage.

---

## 0. Answer in one paragraph

Citiviser cannot recover from data loss today. The project is on the Free plan, and the Free plan has **no automatic backups**, **no downloadable backups** and **no point-in-time recovery**. The live API confirms this: the backup list is empty, `pitr_enabled` is `false`, and the backup-schedule endpoint returns HTTP 402 (payment required). I completed one full isolated restore drill from the committed migration chain into a local PostgreSQL 17.6 server. The restore works, but parity **fails**: production holds 10 columns, 13 indexes and 5 policy predicates that the migration chain does not create, and it holds 4 extensions that the chain does not install. So neither a provider backup nor the repository can rebuild production. A complete, consistent export needs the database password, which I do not have and must not guess.

---

## 1. Backup capability matrix

Sources are official Supabase pages, read on 20 December 2026:

- Backups guide: https://supabase.com/docs/guides/platform/backups
- Free-plan backup FAQ: https://supabase.com/kb/faqs/platform/free-plan-backups
- Production checklist: https://supabase.com/docs/guides/deployment/going-into-prod
- PITR usage and pricing: https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery
- Project pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- Paused-project restore policy: https://supabase.com/changelog/27497-paused-free-plan-projects-are-restorable-for-90-days

| Capability | Free (this project) | Pro | Team | Enterprise |
|---|---|---|---|---|
| Automatic daily backups | **No** | Yes, 7 days | Yes, 14 days | Yes, up to 30 days |
| Download a backup from the dashboard | **No** ("Database backups are not available for download for Free Plan projects") | Physical backups; logical export through CLI/`pg_dump` | Same | Same |
| Point-in-time recovery (PITR) | **No** (add-on for paid plans only) | Add-on: 7 days ≈ $100/month, 14 days ≈ $200/month, 28 days ≈ $400/month ($0.137/$0.274/$0.55 per hour) | Same add-on | Same add-on |
| Manual logical export (`supabase db dump` or `pg_dump`) | **Yes** — the documented free path | Yes | Yes | Yes |
| Restore to a new project | No backup to restore; manual import only | Yes | Yes | Yes |
| Project inactivity | Paused after 7 days of low activity; restorable from the dashboard (90-day policy; newer docs describe backup download after long pauses) | No pausing | No pausing | No pausing |
| Delete project | Deletes data **and** every backup in S3, permanently | Same | Same | Same |

PITR note from the docs: the PITR add-on is **not** covered by the spend cap, so enabling it cannot be done without accepting cost.

### 1.1 Plan evidence (live, not assumed)

| Check | Result | Meaning |
|---|---|---|
| `SUPABASE_LIST_BACKUPS` | `backups: []`, `pitr_enabled: false`, `walg_enabled: true` | No backup exists. WAL-G is the platform mechanism, not a user-visible backup. |
| `SUPABASE_GET_BACKUP_SCHEDULE` | HTTP **402** | The plan does not include scheduled backups. |
| `SUPABASE_GET_DISK_UTILIZATION` | HTTP 401 | Not readable with the connected scopes. |
| Organisation list | `Atlas` | Single organisation. |

A project that reports `ACTIVE_HEALTHY` has a healthy server. That word says nothing about backups. Here the backup API says the answer directly: zero backups.

---

## 2. What could and could not be exported

| Path | Status | Reason |
|---|---|---|
| Provider backup download | **Blocked** | No backup exists; downloads are Pro-only. |
| `supabase db dump` / `pg_dump` of production | **Blocked — credential boundary** | These need the database password or a connection string for user `postgres` (or a read-only role). No password is available in this workspace, in environment variables, or through the connected Supabase tools. The read-only SQL connector can run queries but cannot stream a dump. |
| Query-only export to files | **Rejected on privacy grounds** | All row data would pass through the chat transcript. That would display customer rows (emails, phone numbers, UTRs). The task forbids it. |
| Schema reproduction from the committed migrations | **Done** | 19 migrations, 0000–0018, as on `main` (`02222d3`). |
| One non-personal config row | **Done** | `citiviser_mcp_oauth_resource_clients` holds one client ID. It is configuration, not personal data. |

**Exact external requirement to close the gap:** save a project secret `CITIVISER_DB_URL` (direct connection, `postgresql://…@db.ckdcdelruphylesnmwjv.supabase.co:5432/postgres?sslmode=require`). Then I can run the real `pg_dump` and repeat this drill with production rows.

Storage assets are outside the database. Cloudinary holds 83 resources (207 MB) on its own Free plan. A database backup never contains them.

---

## 3. Isolated restore drill (executed)

### 3.1 Environment

| Item | Value |
|---|---|
| Engine | PostgreSQL **17.6**, built from source (same major and exact minor as production) |
| Location | `/workspace/chats/007f97b380ca83788ff18934/dr/` (local disk, mode 700 for artifacts) |
| Server | Port 55432, socket `/tmp`, `127.0.0.1` only, `fsync=off` for the drill |
| Target databases | `postgres` (build), `citiviser_restore` (custom-format restore), `citiviser_restore2` (plain-SQL restore) |
| Production touched | No. Only `SELECT`/catalog reads through the read-only connector. |

### 3.2 Steps and timings

| Step | Command (abridged) | Time | Result |
|---|---|---|---|
| Bootstrap Supabase surface | `npm run db:bootstrap` | 852 ms | Roles `anon`, `authenticated`, `service_role`, `auth` schema created |
| Apply 19 migrations | `npm run db:migrate` | 1,108 ms + 590 ms (0018) | `18 applied`, then `1 applied`; 19 ledger rows |
| Insert config row | `INSERT … citiviser_mcp_oauth_resource_clients` | < 50 ms | 1 row |
| Export (custom) | `pg_dump -Fc --no-owner` | **156 ms** | 130,824 bytes |
| Export (plain SQL) | `pg_dump --no-owner` | **138 ms** | 103,198 bytes |
| Restore (custom) | `pg_restore --no-owner --exit-on-error` | **212 ms** | exit 0 |
| Restore (plain) | `psql -f citiviser_plain.sql` | **159 ms** | exit 0 |
| Database size after restore | `pg_database_size` | — | 8,539 kB (build DB 8,619 kB) |

Both restore paths succeeded on the first attempt. No retry was needed.

### 3.3 Post-restore validation

| Check | Result |
|---|---|
| Public tables | 15 |
| RLS enabled | 15 of 15 |
| `anon`/`authenticated` table privileges | 0 |
| Invalid indexes | 0 |
| Ledger rows / distinct hashes / hash | 19 / 19 / `a9b64c5ca32ff228137b96db7f97c2b8` — **identical to production** |
| MCP functions with `SECURITY DEFINER` | 0 |
| MCP functions without empty `search_path` | 0 |
| `anon`/`authenticated` execute on public functions | 0 |
| Restored config row | 1 |
| Repository invariant suite (`db/schema.integration.test.ts`) | **7/7 passed** against the restored database |

Fingerprint comparison between the build database and the restored database matched on columns, indexes, policies, functions, grants, RLS flags and enums. One value differed: the CHECK constraint `citiviser_mcp_oauth_resource_client_id_valid` re-deparses with fewer parentheses after a round trip (`((a) AND (b)) AND (c)` vs `(a) AND (b) AND (c)`). I proved the logic is the same by testing both databases: `'ok-client'` inserts, `' padded '` is rejected, `''` is rejected. The difference is cosmetic.

---

## 4. Parity report: production vs restored

Fingerprint SQL: `dr/parity.sql`. Evidence files: `dr/parity_local.txt`, `dr/parity_restore.txt`, `dr/prod_index_hashes.txt`, `dr/prod_policy_hashes.txt`.

| Object | Production | Restored | Verdict |
|---|---|---|---|
| Public tables | 15 | 15 | PASS |
| Columns | 230 | 220 | **FAIL — 10 missing** |
| Constraints | 34 | 35 | **FAIL — 1 extra** |
| Indexes | 62 | 62 | **FAIL — names differ** |
| Index definitions | — | — | **FAIL — 9 same-name indexes differ** |
| Policies | 34 | 34 | Same names; **5 predicates differ** |
| Functions (public) | 12 | 11 | **FAIL — 1 missing** |
| Enums | 64 labels | 64 labels | PASS (hash identical) |
| Sequences | 0 | 0 | PASS |
| RLS flags | 15/15 on | 15/15 on | PASS (hash identical) |
| Table grants | 233 ACL entries | 233 | PASS (hash identical) |
| Function grants | 24 | 22 | **FAIL — 2 missing** |
| Extensions | 5 | 1 (`plpgsql`) | **FAIL — 4 missing** |
| Schemas | 11 (incl. `auth`, `storage`, `realtime`, `vault`) | 3 (`auth`, `drizzle`, `public`) | **FAIL** |
| `drizzle` ledger | 19 rows, 19 hashes | 19 rows, 19 hashes | PASS (hash identical) |
| Row counts | blogs 122, users 13, notifications 9, rate_limits 3, audit_log 4, error_logs 2, allowlist 1, others 0 | all 0 except allowlist 1 | **FAIL — no data export** |

### 4.1 Exact drift

Columns present in production but absent from the migration chain:

- `audit_log.entity_type`, `audit_log.entity_id`
- `blogs.metadata`
- `bookings.metadata`
- `leads.metadata`
- `venues.house_rules`, `venues.view_count`, `venues.metadata`, `venues.ai_enhanced`, `venues.ai_enhanced_at`

Constraint present in the migration chain but absent from production:

- `error_logs_user_id_users_id_fk`

Indexes the chain creates but production does not have: `blogs_category_idx`, `bookings_conflict_idx`, `bookings_guest_idx`, `bookings_owner_idx`, `leads_expires_idx`, `leads_guest_idx`, `leads_owner_idx`, `leads_venue_idx`, `notifications_uid_all_idx`, `venues_featured_idx`, `venues_owner_idx`, `venues_status_city_idx`, `venues_status_type_idx` (13 indexes).

Indexes production has but the chain does not create:

- `audit_log_entity_idx`, `blogs_published_at_idx`, `bookings_guest_uid_idx`, `bookings_owner_uid_idx`, `bookings_status_idx`, `bookings_venue_id_idx`, `leads_guest_uid_idx`, `leads_owner_uid_idx`, `leads_status_idx`, `leads_venue_id_idx`, `notifications_read_idx`, `venues_city_idx`, `venues_owner_uid_idx`

Nine indexes share a name but not a definition (`audit_log_created_idx`, `blogs_slug_idx`, `blogs_status_idx`, `error_logs_category_idx`, `error_logs_created_at_idx`, `notifications_uid_idx`, `venue_reviews_venue_idx`, `venues_slug_idx`, `venues_status_idx`).

Policies with different predicates: `bookings_select_party`, `leads_select_party`, `notifications_select_own`, `notifications_update_own`, `users_select_own_or_admin`, `users_update_own`. Production wraps `auth.uid()` in a scalar sub-select (`( SELECT auth.uid())`); the migration chain uses the direct call. This changes query plans, not the decision.

Functions and event triggers that exist only on the platform: `public.rls_auto_enable()` plus the event triggers `ensure_rls`, `pgrst_ddl_watch`, `pgrst_drop_watch`, `issue_pg_cron_access`, `issue_pg_graphql_access`, `issue_pg_net_access`, `issue_graphql_placeholder`. Supabase installs these. A self-hosted or local restore must recreate them if the app relies on them.

**Impact:** a restore built from the repository is not a production clone. The app queries the 10 missing columns. `services` that call `digest()` fail. A restored copy is not safe to point at the live app.

### 4.2 Extensions

Production: `plpgsql`, `pg_stat_statements 1.11`, `pgcrypto 1.3`, `supabase_vault 0.3.1`, `uuid-ossp 1.1`.
Restored: `plpgsql` only.

Proof of impact: on both the build database and the restored database, `SELECT digest('x','sha256')` fails with `function digest(unknown, unknown) does not exist`. Migration 0012 uses `digest()` inside `consume_citiviser_mcp_rate_limit`. So MCP rate limiting cannot run in a rebuilt environment until `pgcrypto` is installed.

---

## 5. Observed recovery metrics

| Metric | Value | Basis |
|---|---|---|
| Export time (schema + 1 config row) | 138–156 ms, 103–131 kB | Measured |
| Restore time (custom format) | **212 ms** | Measured |
| Restore time (plain SQL) | **159 ms** | Measured |
| Resulting database size | 8.5 MB | Measured |
| Migration replay time (19 files) | ~1.7 s | Measured |
| **RPO (recovery point objective)** | **UNKNOWN** | No timestamped production backup exists. The last recoverable point is undefined. |
| **RTO (recovery time objective)** | **UNKNOWN** for production | Never tested with production data. Schema-only local RTO is under 1 second. |
| Production export/restore time | **Not measured** | No credential; provider has no backup to restore. |
| Production database size | **Unknown** | Disk API returns 401. Table sizes sum to about 3.2 MB. |

I do not report an RPO or RTO number for production. No timestamped backup and no production restore test exist to justify one.

---

## 6. Unresolved risks

| # | Risk | Severity | Evidence |
|---|---|---|---|
| R1 | No backup of any kind. Accidental deletion, corruption or a bad migration loses all application data and every Auth user. | **Critical** | `backups: []`, schedule 402, Free FAQ |
| R2 | The repository cannot rebuild production (10 columns, 13+13 indexes, 5 predicate differences, 1 FK, 4 extensions missing). | **Critical** | Parity drill, section 4 |
| R3 | Free project pauses after 7 days of low activity. A paused project is recoverable for 90 days; after that the platform offers a backup download, and deletion removes everything. | High | Pausing docs, changelog |
| R4 | No backup check in CI or operations. Nothing detects the absence. | High | No workflow references backups |
| R5 | Storage: photos live in Cloudinary (Free). No export has been tested. Deleting Cloudinary loses media. | Medium | Cloudinary plan data |
| R6 | No restore drill has ever run against production data, so data-level recovery is unproven. | High | This audit only proved schema restore |
| R7 | Two migration ledgers exist (`drizzle`, `supabase_migrations`). They agree on 0018 now (19/19), but history shows repeated retries (`0012b`–`0012f`, `0014…_retry`). | Medium | Ledger read, earlier audits |
| R8 | Auth data (`auth.users`, 5 rows) is part of the database but not part of the application schema. A partial dump can silently drop it. | High | Schema read |

---

## 7. No-cost recovery runbook

### 7.1 Pre-incident: make a daily export (₹0)

Owner step, once:

1. Dashboard → Project Settings → Database → reset/copy the database password (never paste it into chat; save it as the Freebuff project secret `CITIVISER_DB_URL`).
2. Save the connection string as `CITIVISER_DB_URL`.
3. From a trusted machine, run daily:

```bash
export PGPASSWORD="…"                # from the secret, never in the repo
pg_dump "$CITIVISER_DB_URL" \
  --format=custom --no-owner --no-privileges \
  --schema=public --schema=drizzle --schema=auth \
  --file="citiviser-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Notes:
- Use the **direct** port 5432 (or the session pooler). The transaction pooler (`:6543`) can break `pg_dump`.
- Keep `--schema=auth` if you need to rebuild logins; drop it if you must not copy password hashes.
- Add `--schema=supabase_migrations` if you want the provider migration table too.
- Encrypt the file and keep it off-site, outside synced folders.
- Verify each dump opens: `pg_restore --list dump | head`.

If the CLI is preferred: `supabase db dump --db-url "$CITIVISER_DB_URL" -f schema.sql` and `… -f data.sql --use-copy --data-only`.

### 7.2 Restore drill (monthly, ₹0)

```bash
initdb -D /tmp/drill -U postgres
pg_ctl -D /tmp/drill -o "-p 55433 -k /tmp" -l /tmp/drill.log start
createdb -h /tmp -p 55433 -U postgres drill
pg_restore -h /tmp -p 55433 -U postgres -d drill --no-owner --exit-on-error dump
psql -h /tmp -p 55433 -U postgres -d drill \
  -c "select count(*) from public.blogs" \
  -c "select count(*) from drizzle.__drizzle_migrations"
psql -h /tmp -p 55433 -U postgres -d drill -f dr/parity.sql
pg_ctl -D /tmp/drill stop
```

Then compare with the production fingerprint (same query, run read-only). Any mismatch is a release blocker.

### 7.3 Recovery sequence by scenario

**A. Accidental data deletion (rows or tables)**
1. Stop writes (put the app in maintenance if possible).
2. Take a fresh dump of the broken database before any repair.
3. Restore the newest good dump into a new local or new Supabase project.
4. Extract the lost rows with `pg_dump --data-only --table=…` from the good copy, then insert them into production.
5. Re-run parity and row-count checks.

**B. Failed migration**
1. Do not run the migrator again.
2. Compare `drizzle.__drizzle_migrations` and `supabase_migrations.schema_migrations`.
3. Restore the pre-migration dump into a scratch database and diff (`dr/parity.sql`).
4. Replay the failed statement by hand in a transaction with `ROLLBACK` first.

**C. Corruption**
1. Take a consistent dump if the server still answers.
2. Restore a good dump into a new project, then repoint the app by changing `DATABASE_URL` and the Supabase URL/keys.
3. Prove row counts and invariants before cutover.

**D. Expired, paused or deleted project**
- Free projects pause after 7 days idle. Resume from the dashboard within the restore window.
- If the project is deleted, Supabase removes data and backups. Only your own exports remain. With no export, data is gone.

**E. Provider outage**
- Production is unreadable during the outage. Nothing to do but wait; no replica exists on Free.
- With an export, you can stand up a new project and import the dump.

### 7.4 Pre-migration backup checklist

- [ ] Confirm project reference `ckdcdelruphylesnmwjv`.
- [ ] Record `SELECT max(version) FROM supabase_migrations.schema_migrations` and the `drizzle` ledger count.
- [ ] Take a custom-format dump; record its SHA-256 and size.
- [ ] Restore that dump into a scratch database and run `dr/parity.sql`; it must match production.
- [ ] Confirm the restore has `pgcrypto`, `uuid-ossp` and `supabase_vault`, or record their absence.
- [ ] Record row counts for every public table.
- [ ] Confirm the migration file is idempotent and has a downgrade note.
- [ ] Announce the maintenance window and stop writes.
- [ ] Apply the migration, then re-run the parity and row-count checks.
- [ ] Keep the dump until the next successful backup exists.

---

## 8. Production approval gate

Do **not** approve a production migration, a data change, or a ChatGPT-OAuth enablement until all of these are true:

1. A recent logical export exists, encrypted, off-site, and its restore was verified locally (section 7.2).
2. The parity drill passes, or the drift in section 4 is fixed in a new migration.
3. The extension gap is closed: the restore path installs `pgcrypto`, `uuid-ossp` and `supabase_vault`.
4. RPO/RTO are written down from a real measured restore.
5. A named owner runs the drill each month and records the result.

The current state fails gates 1–4.

---

## 9. Retention and cleanup

- Local artifacts held only schema text plus one non-personal config row. No customer rows were exported, displayed or stored.
- `dr/backup/` was `chmod 700`. The dump files contained no personal data.
- After this proof I removed the Postgres data directory, the dump files and the build toolchain from the workspace. The scripts and evidence text (`dr/parity.sql`, `dr/parity_*.txt`, `dr/*_hashes.txt`) remain for reproduction.

---

## 10. Reproduction commands

```bash
# local server (built PostgreSQL 17.6)
dr/pg17/bin/initdb -D dr/pgdata -U postgres --auth=trust -E UTF8 --locale=C
dr/pg17/bin/pg_ctl -D dr/pgdata -o "-p 55432 -k /tmp -c listen_addresses=127.0.0.1" -l dr/pg.log start

# schema build
export DATABASE_URL=postgres://postgres@127.0.0.1:55432/postgres
npm run db:bootstrap && npm run db:migrate

# export / restore
dr/pg17/bin/pg_dump -Fc --no-owner -f dr/backup/citiviser.dump "$DATABASE_URL"
dr/pg17/bin/pg_restore -d postgres://postgres@127.0.0.1:55432/citiviser_restore --no-owner --exit-on-error dr/backup/citiviser.dump

# parity
dr/pg17/bin/psql "$DATABASE_URL" -f dr/parity.sql
dr/pg17/bin/psql postgres://postgres@127.0.0.1:55432/citiviser_restore -f dr/parity.sql
```
