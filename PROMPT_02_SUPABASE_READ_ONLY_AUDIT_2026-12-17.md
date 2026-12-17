# Prompt 02 — Supabase read-only health audit

**Date:** 2026-12-17

**Branch:** `prompt-pack-corrective-2026-12-17`

**Mode:** Read-only only. No production writes, migrations, configuration changes, grants, RLS changes, or restores were made.

**Decision:** **BLOCKED for data-safety acceptance** because backup/PITR recovery is absent and migration bookkeeping is inconsistent. Project identity and service health are confirmed.

## 1. Project identity and health

| Item | Observed |
|---|---|
| Project ref | `ckdcdelruphylesnmwjv` |
| Project name | Citiviser |
| Organization | `jvzcwqqfapxfhlxeclmz` |
| Status | `ACTIVE_HEALTHY` |
| Region | `ap-northeast-2` |
| Created | 2026-08-06T08:02:36Z |
| Database engine | PostgreSQL 17 |
| Database version | 17.6.1.155 |
| Service health | auth, db, db_postgres_user, pg_bouncer, pooler, realtime, rest, storage all healthy |
| Auth server | GoTrue v2.199.0 |

### Reference comparison

The repository configuration points to `ckdcdelruphylesnmwjv` in `.github/workflows/mcp-edge.yml:87`, `supabase/functions/mcp/index.ts:100`, and supporting documentation. The live public site's first-party script chunk `/_next/static/immutable/chunks/1zqe2hqx-ys0k.js` also contains `ckdcdelruphylesnmwjv` and `supabase.co`. The Vercel project metadata was not decrypted for this audit. The resolved Management API project matches the live site and repository configuration.

## 2. Read-only connection test

- Identity returned: `supabase_read_only_user`
- Database: `postgres`
- Server: PostgreSQL 17.6, x86_64-pc-linux-gnu, UTC
- Database time at test: `2026-12-17 05:03:48.593019+00`
- Database size: `16 MB`
- Connections reported: `14`
- All queries used `SELECT` only. No write SQL was sent.

## 3. Migration history versus repository

### Repository

- 12 SQL migration files: `0000` through `0011`.
- Local Drizzle journal has 12 entries, `0000` through `0011`.
- Local latest journal timestamp is `1796256000000` (`0011_public_directory_index`).

### Drizzle bookkeeping table `drizzle.__drizzle_migrations`

- It has **7 rows**, covering local migrations `0000` through `0006` by hash.
- The hashes for `0000`–`0006` match the local SQL files.
- Rows for `0000` and `0001` have different `created_at` values from the local journal.
- The newest Drizzle row is `created_at=1791300000000` (`0006`).
- **Drift:** local migrations `0007`–`0011` are not recorded in this table. Because `db/migrator.ts` compares the newest `created_at` with journal `when` values, a future `npm run db:migrate` would treat `0007`–`0011` as pending and attempt to apply and record them again.

### Supabase migration history `supabase_migrations.schema_migrations`

It has **11 entries**:

- `20260930051853` `optimize_users_rls_auth_checks`
- `20260930051907` `harden_rls_trigger_and_optimize_admin_policy`
- `20261006133039` `production_contract_reconciliation_0005`
- `20261006151053` `drizzle_0003_booking_integrity_repair`
- `20261006151113` `drizzle_0004_security_hardening_repair_v2`
- `20261006151240` `rls_performance_and_explicit_denies_0006`
- `20261029174604` `citiviser_revoke_unsafe_client_grants_0007`
- `20261217034913` `citiviser_admin_lead_queue_index_0008`
- `20261217034914` `citiviser_revoke_unneeded_postgrest_privileges_0010`
- `20261217035004` `citiviser_public_directory_index_0011`
- `20261217040138` `citiviser_restore_relational_integrity_constraints_0009`

The schema effects exist, but history names, versions, and ordering do not match the repository tags or Drizzle bookkeeping. Prompt 04 must design a forward-only repair without rewriting production history.

## 4. Schema inventory

All 14 expected public tables exist. All are ordinary tables; no views or materialized views were returned. Row counts are exact counts from read-only queries.

| Table | Exact rows | RLS enabled | Column count | Size from catalog |
|---|---:|---|---:|---:|
| `audit_log` | 4 | yes | 12 | 112 kB |
| `blogs` | 122 | yes | 27 | 1840 kB |
| `bookings` | 0 | yes | 39 | 120 kB |
| `error_logs` | 2 | yes | 11 | 136 kB |
| `leads` | 0 | yes | 23 | 112 kB |
| `moderation_logs` | 0 | yes | 8 | 16 kB |
| `notifications` | 9 | yes | 10 | 96 kB |
| `pipeline_runs` | 0 | yes | 7 | 32 kB |
| `pipeline_saves` | 0 | yes | 6 | 48 kB |
| `rate_limits` | 68 | yes | 4 | 32 kB |
| `users` | 13 | yes | 20 | 160 kB |
| `utr_ledger` | 0 | yes | 7 | 72 kB |
| `venue_reviews` | 0 | yes | 9 | 32 kB |
| `venues` | 0 | yes | 43 | 320 kB |

No expected public table is missing.

### Constraints

- Foreign keys: **18 total, 18 validated, 0 unvalidated**.
- Primary keys: **14 total, 14 validated**.
- No CHECK or UNIQUE constraints were returned by the constraint-type summary; uniqueness is enforced through unique indexes.
- All 18 relationships checked by `0009` currently have **0 orphan rows**.
- `error_logs.user_id` still has **2 orphan values**; both are retained operational logs (oldest 2026-11-29, newest 2026-12-01, 1 distinct value), and that relationship remains deliberately without an FK.

### Indexes

- **60 indexes** in `public`; **0 invalid**, **0 not ready**.
- `bookings_active_slot_unique`: valid unique partial index on active booking statuses.
- `leads_admin_queue_idx`: valid partial index for the admin queue.
- `utr_ledger_booking_id_idx`, `utr_ledger_lead_id_idx`, `utr_ledger_guest_uid_idx`: valid.
- `venues_public_directory_idx`: valid partial index with predicate `status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL`.
- **Drift:** production `venues_slug_idx` is a plain non-unique index. Drizzle declares `venues_slug_idx` as a unique partial index where `deleted_at IS NULL`. There are currently 0 venue rows, so no duplicate slug group exists now.

### RLS, policies, grants, and defaults

- **14/14** public tables have RLS enabled. None has forced RLS.
- Every public table has the restrictive policy `citiviser_deny_direct_data_api`.
- `anon` and `authenticated` hold **0 table privileges** and **0 column privileges** on public tables.
- `anon` and `authenticated` hold **0 sequence privileges** and **0 function EXECUTE privileges** in `public`.
- Both roles retain `USAGE` on schema `public`, which is expected for discovery.
- `service_role` retains expected access: `SELECT` on `users`, `INSERT` on `bookings`, and `INSERT` on `utr_ledger`.
- PostgreSQL default ACLs for role `postgres` in schema `public` do not grant objects to `anon`, `authenticated`, or `PUBLIC`; `service_role` defaults are present.
- Storage-schema default ACLs still include `anon`/`authenticated` grants. Migration `0010` did not target `storage`; this remains separate platform scope.

## 5. Venue publication and ownership state

| Measure | Count |
|---|---:|
| Total venues | 0 |
| Published | 0 |
| Pending | 0 |
| Rejected | 0 |
| Status deleted | 0 |
| Soft-deleted (`deleted_at` set) | 0 |
| With `owner_uid` | 0 |
| Missing `owner_uid` | 0 |
| `verified = true` | 0 |
| Not verified | 0 |

The public catalogue is genuinely empty in the current database. The old R-06 snapshot recorded 2 duplicate slug groups / 4 venue rows. Current production has 0 venue rows and 0 duplicate groups. Migrations `0007`–`0011` do not delete venue rows. This data difference is unexplained by the applied migrations and needs owner confirmation and recovery review.

## 6. Logs and errors

Log window inspected: 2026-12-16T05:05Z to 2026-12-17T05:05Z.

Source event counts included: `supavisor_logs` 549, `postgres_logs` 57, `auth_logs` 24, `edge_logs` 24, `function_edge_logs` 24, `postgrest_logs` 14, `pgbouncer_logs` 14, `auth_audit_logs` 5, `function_logs` 4, `storage_logs` 3, `realtime_logs` 1.

Relevant entries around the cleanup window:

- `2026-12-17T03:45:28.733Z` — `column "id" does not exist`
- `2026-12-17T03:49:28.811Z` — `null value in column "booking_id" of relation "utr_ledger" violates not-null constraint`
- `2026-12-17T03:49:28.813Z` — `null value in column "venue_id" of relation "leads" violates not-null constraint`
- `2026-12-17T03:49:40.456Z` and `03:49:48.987Z` — `CREATE INDEX CONCURRENTLY cannot run inside a transaction block` during earlier attempts; the index was later created and is valid.
- `2026-12-17T05:04:46.527Z` — `terminating connection due to idle-session timeout` (pooler idle timeout).

The log query found no pre-migration `DELETE` statement containing `public.leads`, `public.utr_ledger`, or `public.venues`. The available logs contain no deleted row identifiers and no before-images.

## 7. Backup and recovery check

`SUPABASE_LIST_BACKUPS` returned:

- `backups: []`
- `pitr_enabled: false`
- `walg_enabled: true`
- region `ap-northeast-2`

`SUPABASE_GET_BACKUP_SCHEDULE` returned HTTP 402. No backup or PITR restore is available through the connected account. Prompt 03 must prove or reject recovery using an external backup or provider-supported path.

## 8. Findings

| ID | Severity | Finding | Status / next prompt |
|---|---|---|---|
| P02-01 | P0 | No backups and PITR disabled; deleted rows cannot be recovered from an available provider backup | BLOCKED; Prompt 03 |
| P02-02 | P0 | Logs do not contain deleted row values for the 4 leads and 1 UTR-ledger row | BLOCKED; owner evidence needed |
| P02-03 | P1 | Drizzle journal has 7 rows and would treat applied migrations `0007`–`0011` as pending | Prompt 04 |
| P02-04 | P1 | Supabase migration history has 11 entries and does not match repo tags/order | Prompt 04 |
| P02-05 | P1 | Old snapshot had 2 duplicate venue-slug groups / 4 venue rows; current table has 0 rows and the change is not explained by migrations | Owner confirmation; recovery review |
| P02-06 | P1 | `venues_slug_idx` remains non-unique in production, unlike the Drizzle declaration | Prompt 04 |
| P02-07 | P2 | 2 orphan `error_logs.user_id` values remain; `error_logs` has no FK on that column | Prompt 04 |
| P02-08 | P2 | Storage default ACLs still include anon/authenticated grants; `0010` scoped public only | Separate platform scope |

## 9. Evidence boundary

- The read-only queries confirmed live health, row counts, constraints, indexes, RLS, and public-schema grants.
- No production database write, migration, deletion, backfill, reset, grant, RLS, auth, billing, or configuration change was made.
- A full column type/default drift comparison and exact object-level comparison against every Drizzle declaration were not performed here; Prompt 04 owns that work.
- The audit did not restore, create, or validate any backup.
