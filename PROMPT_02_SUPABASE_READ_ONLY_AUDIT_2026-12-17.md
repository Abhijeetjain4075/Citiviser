# Prompt 02 — Supabase read-only health audit

**Executed (UTC):** 2026-12-17T05:47Z to 2026-12-17T06:05Z

**Branch:** `prompt-pack-corrective-2026-12-17` at `8f0757c`

**Mode:** Read-only only. All production SQL used `SELECT` through the Supabase read-only query role. No production writes, migrations, deletions, backfills, configuration changes, grants, RLS changes, auth changes, billing changes, or restores were made.

**Decision:** **BLOCKED for data-safety acceptance** because backup/PITR recovery is absent and migration bookkeeping is inconsistent. Project identity, connectivity, and service health are confirmed.

## 1. Project identity and health

| Item | Observed |
|---|---|
| Project ref | `ckdcdelruphylesnmwjv` |
| Project name | Citiviser |
| Organization | `jvzcwqqfapxfhlxeclmz` |
| Status | `ACTIVE_HEALTHY` |
| Region | `ap-northeast-2` |
| Created | 2026-08-06T08:02:36.274667Z |
| Database engine | PostgreSQL 17 |
| Database version | 17.6.1.155 (`PostgreSQL 17.6 on x86_64-pc-linux-gnu`) |
| Service health | auth, db, db_postgres_user, pg_bouncer, pooler, realtime, rest, storage all `ACTIVE_HEALTHY` / healthy |
| Auth server | GoTrue `v2.199.0` |
| Other org projects | `CFC-Workspace` (`dwnydqnolhsiaydqshjw`, INACTIVE), `Indus` (`nxcogsybkpdzkubznlly`, INACTIVE) — not inspected or touched |

### Project-reference comparison

- Repository configuration: `.github/workflows/mcp-edge.yml:87` (`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`), `supabase/functions/mcp/index.ts:100` (`issuer: "https://ckdcdelruphylesnmwjv.supabase.co/auth/v1"`), `scripts/r03a/policy.mjs:4` (`PRODUCTION_PROJECT_REF = "ckdcdelruphylesnmwjv"`), and supporting docs.
- Live public site: the first-party script chunk `/_next/static/immutable/chunks/1zqe2hqx-ys0k.js` contains `ckdcdelruphylesnmwjv`; `/api/health` reports production commit `499880e`.
- The Management API project, repository configuration, and live site reference agree. The Vercel encrypted environment was not decrypted in this run.

## 2. Read-only connection test

- Role: `supabase_read_only_user`
- Database: `postgres`
- Database time at test: `2026-12-17 05:48:36.831081+00`
- Server: PostgreSQL `17.6` (`x86_64-pc-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit`)
- Database size: `16 MB`
- Connections reported: `11` (subsequent pooler connections varied; earlier observation was 14)
- Only `SELECT` queries were sent. No `INSERT`, `UPDATE`, `DELETE`, DDL, `SET ROLE`, or function execution was sent.

## 3. Migration history versus repository

### Repository

- 12 SQL migration files: `0000` through `0011` under `db/migrations/`.
- Local Drizzle journal: 12 entries (`0000`–`0011`), final timestamp `1796256000000` (`0011_public_directory_index`).
- Local SHA-256 values match installed migration contents:
  - `0000_initial` `3750518b…`
  - `0001_audit_log` `13ea54ef…`
  - `0002_supabase_auth` `7ee3bc54…`
  - `0003_booking_integrity` `98ea11bd…`
  - `0004_security_hardening` `3ee3ea7c…`
  - `0005_production_contract_reconciliation` `af0b79ec…`
  - `0006_rls_performance_and_explicit_denies` `a04b32b3…`
  - `0007_revoke_unsafe_client_grants` `a8dc2e65…`
  - `0008_admin_lead_queue_index` `85fffbdf…`
  - `0009_restore_relational_integrity_constraints` `98f3ad7d…`
  - `0010_revoke_unneeded_postgrest_privileges` `282bdf9a…`
  - `0011_public_directory_index` `75872514…`

### Drizzle bookkeeping table `drizzle.__drizzle_migrations`

- 7 rows, covering local migrations `0000`–`0006` by hash. Hashes for all 7 match local files exactly.
- Stored timestamps differ from the journal for the oldest two rows:
  - id 1: hash `3750518b…`, `created_at=1784949920434` (journal `when=1750000000000`)
  - id 2: hash `13ea54ef…`, `created_at=1785335205007` (journal `when=1751000000000`)
  - id 3: `7ee3bc54…`, `created_at=1752000000000` (matches journal)
  - id 4: `98ea11bd…`, `created_at=1785989235771`
  - id 5: `3ee3ea7c…`, `created_at=1787000000000`
  - id 6: `af0b79ec…`, `created_at=1791293400000`
  - id 7: `a04b32b3…`, `created_at=1791300000000`
- Newest Drizzle row is `created_at=1791300000000` (`0006`).
- **Drift:** local migrations `0007`–`0011` are absent from this table. `db/migrator.ts` compares the newest `created_at` with journal `when` values; a future `npm run db:migrate` would treat `0007`–`0011` as pending and attempt to apply and record them again. Existing schema effects would make some statements fail or repeat; this is not a safe replay state.

### Supabase migration history `supabase_migrations.schema_migrations`

11 entries:

| Version | Name |
|---|---|
| `20260930051853` | `optimize_users_rls_auth_checks` |
| `20260930051907` | `harden_rls_trigger_and_optimize_admin_policy` |
| `20261006133039` | `production_contract_reconciliation_0005` |
| `20261006151053` | `drizzle_0003_booking_integrity_repair` |
| `20261006151113` | `drizzle_0004_security_hardening_repair_v2` |
| `20261006151240` | `rls_performance_and_explicit_denies_0006` |
| `20261029174604` | `citiviser_revoke_unsafe_client_grants_0007` |
| `20261217034913` | `citiviser_admin_lead_queue_index_0008` |
| `20261217034914` | `citiviser_revoke_unneeded_postgrest_privileges_0010` |
| `20261217035004` | `citiviser_public_directory_index_0011` |
| `20261217040138` | `citiviser_restore_relational_integrity_constraints_0009` |

The schema effects exist, but history names, versions, and ordering do not match the repository tags or Drizzle bookkeeping. Prompt 04 owns a forward-only repair without rewriting production history.

## 4. Schema inventory

All 14 expected public tables exist as ordinary tables. No views or materialized views were returned in `public`. Counts are exact read-only `count(*)` values.

| Table | Exact rows | RLS enabled | Forced RLS | Columns | Total size |
|---|---:|---|---|---:|---:|
| `audit_log` | 4 | yes | no | 12 | 112 kB |
| `blogs` | 122 | yes | no | 27 | 1840 kB |
| `bookings` | 0 | yes | no | 39 | 120 kB |
| `error_logs` | 2 | yes | no | 11 | 136 kB |
| `leads` | 0 | yes | no | 23 | 112 kB |
| `moderation_logs` | 0 | yes | no | 8 | 16 kB |
| `notifications` | 9 | yes | no | 10 | 96 kB |
| `pipeline_runs` | 0 | yes | no | 7 | 32 kB |
| `pipeline_saves` | 0 | yes | no | 6 | 48 kB |
| `rate_limits` | 68 | yes | no | 4 | 32 kB |
| `users` | 13 | yes | no | 20 | 160 kB |
| `utr_ledger` | 0 | yes | no | 7 | 72 kB |
| `venue_reviews` | 0 | yes | no | 9 | 32 kB |
| `venues` | 0 | yes | no | 43 | 320 kB |

Other schemas returned by `SUPABASE_LIST_TABLES`: `auth` (27 tables; `auth.users` row estimate 5), `drizzle` (1 table), `storage` (10 tables; 0 buckets and 0 objects), `supabase_migrations` (1 table). Total reported: 5 schemas, 53 tables, 0 views.

### Constraints

- Foreign keys: **18 total, 18 validated, 0 not valid**.
- Primary keys: **14 total, 14 validated**.
- No CHECK or UNIQUE constraints returned; uniqueness is enforced by unique indexes.
- All 18 relationships targeted by `0009` have **0 orphan rows**: `blogs.author_uid`, `blogs.verified_by`, `bookings.guest_uid`, `bookings.lead_id`, `bookings.owner_uid`, `bookings.venue_id`, `leads.guest_uid`, `leads.owner_uid`, `leads.venue_id`, `notifications.booking_id`, `notifications.uid`, `notifications.venue_id`, `utr_ledger.booking_id`, `utr_ledger.guest_uid`, `utr_ledger.lead_id`, `venue_reviews.author_uid`, `venue_reviews.venue_id`, `venues.owner_uid`.
- `error_logs.user_id` still has **2 orphan values** (not covered by an FK by design). Both are retained operational log rows; no change was made.

### Indexes

- **60 indexes** in `public`; **18 unique**; **0 invalid**; **0 not ready**.
- Relevant live definitions:
  - `bookings_active_slot_unique`: valid unique partial index on `(venue_id, event_date, time_slot)` where status is `slot_locked`, `utr_submitted`, or `confirmed` and `deleted_at IS NULL`.
  - `leads_admin_queue_idx`: valid partial index on `(created_at DESC, id DESC)` where `deleted_at IS NULL`.
  - `utr_ledger_booking_id_idx`, `utr_ledger_lead_id_idx`, `utr_ledger_guest_uid_idx`: valid, non-unique.
  - `venues_public_directory_idx`: valid partial index on `(created_at DESC)` where `status='published' AND deleted_at IS NULL AND owner_uid IS NOT NULL`.
  - `venues_slug_idx`: valid **plain non-unique** index on `(slug)`. **Drift:** Drizzle declares `venues_slug_idx` as a unique partial index on `deleted_at IS NULL`. Current venue rows = 0, so no duplicate slug group exists now.

### RLS, policies, grants, and defaults

- **14/14** public tables have RLS enabled; **0** have forced RLS.
- Every public table has the restrictive policy `citiviser_deny_direct_data_api` (`14` distinct tables).
- Effective table privileges (`has_table_privilege` over all 14 public tables):
  - `anon`: 0 SELECT, 0 INSERT, 0 UPDATE, 0 DELETE, 0 TRUNCATE, 0 REFERENCES, 0 TRIGGER.
  - `authenticated`: 0 for all seven privilege types.
  - `service_role`: 14 tables for each of SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER.
- Actual table ACLs for all 14 public tables are `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`.
- `public` has **0 sequences** and **1 function** (`rls_auto_enable`, ACL `{postgres=X/postgres,service_role=X/postgres}`). `anon` and `authenticated` have 0 sequence privileges and 0 public function EXECUTE privileges.
- Schema privileges: `anon`, `authenticated`, and `service_role` have `USAGE` on `public`; `anon` and `authenticated` have **no CREATE** on `public`.
- Public default ACLs:
  - For `postgres` in `public`: tables/sequences/functions grant only `postgres` and `service_role` (not `PUBLIC`/`anon`/`authenticated`).
  - For `supabase_admin` in `public`: tables/sequences/functions still grant `anon`, `authenticated`, and `service_role` broad privileges. This is platform-owned and cannot be fixed by the project role alone; the dashboard "Automatically expose new tables" setting also needs owner confirmation.
  - For `postgres` in `storage`: table/sequence/function defaults still include `anon` and `authenticated` broad grants. This is platform schema scope; Citiviser app tables are in `public` and stay protected by the deny policy/revoked ACLs.

## 5. Venue publication and ownership state

| Measure | Count |
|---|---:|
| Total venues | **0** |
| Published | 0 |
| Pending | 0 |
| Rejected | 0 |
| Status `deleted` | 0 |
| Soft-deleted (`deleted_at` set) | 0 |
| With `owner_uid` | 0 |
| Missing `owner_uid` | 0 |
| `verified = true` | 0 |
| Not verified | 0 |

Reconciliation with older snapshots:

- R-06 snapshot (recorded in `R06_DATABASE_AND_RESTORE_ACCEPTANCE_REPORT.md:28` and `R06_1_PRODUCTION_ROLLOUT_AND_ROLLBACK_PLAN.md:78`): 2 duplicate live venue-slug groups / 4 venue rows.
- Earlier November production aggregate (`docs/MCP_CHATGPT_BOOKING.md:118`, `supabase/functions/mcp/README.md:52`): 90 venues, 89 published/non-deleted, 0 published+verified+owned, 0 active-host-eligible listings.
- Current live production: **0 venues** and **0 duplicate groups**.
- Migrations `0007`–`0011` do not delete venue rows. The available 24-hour logs contain no deleted row identifiers or before-images for `venues`. This drop is unexplained by applied migrations and is a **P1 data-loss/recovery finding**; owner confirmation and recovery review are required. Do not backfill or delete anything without approval.

## 6. Logs and errors

Log window inspected: `2026-12-16T05:50:00Z` to `2026-12-17T05:50:00Z`.

Source event counts: `supavisor_logs` 583, `postgres_logs` 60, `function_edge_logs` 36, `pgbouncer_logs` 28, `edge_logs` 27, `auth_logs` 25, `postgrest_logs` 14, `auth_audit_logs` 5, `function_logs` 5, `storage_logs` 3, `realtime_logs` 2.

Short relevant entries (filtered to messages under 500 chars):

| Timestamp (UTC) | Source | Message |
|---|---|---|
| `2026-12-17T05:49:34.720Z` | postgres_logs | `terminating connection due to idle-session timeout` |
| `2026-12-17T05:13:48.100Z` | pgbouncer_logs | storage server connection closing: server idle timeout (age=600s) |
| `2026-12-17T05:13:48.074Z` | pgbouncer_logs | pgbouncer connection closing: server idle timeout (age=600s) |
| `2026-12-17T05:04:46.527Z` | postgres_logs | `terminating connection due to idle-session timeout` |
| `2026-12-17T03:49:28.813Z` | postgres_logs | `null value in column "venue_id" of relation "leads" violates not-null constraint` |
| `2026-12-17T03:49:28.811Z` | postgres_logs | `null value in column "booking_id" of relation "utr_ledger" violates not-null constraint` |
| `2026-12-17T03:45:28.733Z` | postgres_logs | `column "id" does not exist` |

- Earlier migration attempts at `03:49:40Z` and `03:49:48Z` logged `CREATE INDEX CONCURRENTLY cannot run inside a transaction block`; the directory index now exists and is valid.
- The logs contain no row identifiers or before-images for the deleted 4 leads + 1 `utr_ledger` row, and no `DELETE FROM public.leads/utr_ledger/venues` statement was found in the available window. The 03:49 statements that matched broad text filters were migration SQL bodies, not row deletions.
- Only 24 hours of logs are available; earlier deletion evidence, if any, is outside the retained window.

## 7. Backup and recovery check

`SUPABASE_LIST_BACKUPS` returned:

- `backups: []`
- `physical_backup_data: {}`
- `pitr_enabled: false`
- `walg_enabled: true`
- region `ap-northeast-2`

`SUPABASE_GET_BACKUP_SCHEDULE` returned **HTTP 402**. No provider backup or PITR restore path is available through the connected account. Prompt 03 must prove or reject an external backup/restore path; no backup was created and no restore was attempted here.

## 8. Findings

| ID | Severity | Finding | Status / next prompt |
|---|---|---|---|
| P02-01 | **P0** | No backups (`[]`), PITR disabled, backup schedule endpoint HTTP 402; deleted rows cannot be recovered from an available provider backup | BLOCKED; Prompt 03 |
| P02-02 | **P0** | Retained logs contain no before-images/row IDs for the 4 deleted leads and 1 deleted `utr_ledger` row | BLOCKED; owner evidence / Prompt 03 |
| P02-03 | **P1** | Drizzle bookkeeping has 7 rows (`0000`–`0006`); applied `0007`–`0011` are absent and would be treated as pending by `db/migrate.ts` | Prompt 04 |
| P02-04 | **P1** | Supabase migration history has 11 entries with names/order that do not match repo tags; `0009` is recorded after `0010`/`0011` | Prompt 04 |
| P02-05 | **P1** | Old snapshots had 4 venue rows/2 duplicate groups (R-06) and earlier 90 venues; current table has 0 rows and migrations do not delete venues | Owner confirmation; recovery/Prompt 03–04 |
| P02-06 | **P1** | `venues_slug_idx` is plain non-unique in production; Drizzle expects a unique partial index on `deleted_at IS NULL` | Prompt 04 |
| P02-07 | **P2** | 2 orphan `error_logs.user_id` rows remain; that column deliberately has no FK | Prompt 04 |
| P02-08 | **P2** | `supabase_admin` default ACLs in `public` and `postgres` default ACLs in `storage` still include anon/authenticated broad grants; project migration cannot change platform-owned `supabase_admin` defaults | Owner/platform scope; Prompt 04 / security review |
| P02-09 | **P2** | Public catalogue is genuinely empty (0 venues); `/api/venues` returns an empty payload | Product/data blocker; owner confirmation |

## 9. Evidence boundary and verdict

- **Proven:** identity match, project health, read-only connection identity, exact table counts, constraints, indexes, RLS/policy state, effective table/schema/sequence/function privileges, default ACLs, orphan checks, venue counts, migration-history drift, retained logs, and backup absence.
- **Not proven:** pre-deletion row values, exact deletion time/actor, provider restore path, account/identity crosswalk (Prompt 05), and column-by-column type/default comparison across every Drizzle declaration (Prompt 04).
- **No production mutation was made.** Stop here; Prompt 03 is next and remains blocked on backup/restore capability unless the owner supplies an external backup or approves a recovery path.
