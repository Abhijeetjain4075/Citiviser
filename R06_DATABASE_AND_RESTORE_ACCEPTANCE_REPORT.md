# R-06 Database and Restore Acceptance Report

**Date:** 2026-12-16
**Scope:** Schema, migrations, backup/restore, identity, data integrity, RLS, privileges.
**Evidence limit:** No production `DATABASE_URL` or Supabase credentials were available in R-06; current production database was not directly queried. R-03/R-03A/R-04 reports are historical evidence of the last verified production reads. No production mutation was performed.

## 1. Repository schema and migrations

- Drizzle schema covers 14 tables: users, venues, venue_reviews, leads, bookings, blogs, notifications, error_logs, moderation_logs, audit_log, utr_ledger, pipeline_runs, pipeline_saves, rate_limits (with related enums/indexes).
- Migrations present: `0000_initial` through `0011_public_directory_index`.
- Key invariants:
  - `utr_ledger.utr` primary key; `booking_id` FK `ON DELETE RESTRICT`; rows are append-only, never deleted (explicit schema comment).
  - `utr_ledger.status`: `held` | `rejected`.
  - `blogs.author_uid` and `bookings.guest_uid`/`owner_uid` FK to `users.id`.
  - Soft delete `deleted_at` on business tables.
  - Booking partial unique/index rules for active states in migrations (R-03/R-04 replica tests).
- Migration contract/replay tests exist in `db/migrations/*.test.ts` and CI jobs; local schema integration test file has 7 skipped tests (requires DB).

## 2. Historical production truth (R-03/R-04; not re-measured in R-06)

- Migration history matched `0000`–`0006` by file hash (7 rows). Pending: `0007`–`0011`.
- `0007` effects were present out-of-band (users/venues restrictive deny policies and revoked grants) without a history row.
- Schema drift:
  - 10 production-only columns (`audit_log.entity_type`, `audit_log.entity_id`, `blogs.metadata`, `bookings.metadata`, `leads.metadata`, `venues.metadata`, `venues.house_rules`, `venues.view_count`, `venues.ai_enhanced`, `venues.ai_enhanced_at`).
  - 20 type/default differences; `bookings.total_amount`/advance/balance and `venues.price` were `text` in production; several boolean/integer columns lost NOT NULL.
  - 13 indexes only in replay, 13 only in production, 9 shared names with different definitions; repository indexes absent in production.
  - Production had 0 FKs and 0 CHECK constraints (14 PKs) versus repository expectation of 19 FKs (18 after `0009`).
  - `venues_slug_idx` non-unique with 2 duplicate slug groups (4 rows); 2 orphan `error_logs.user_id` rows.
- Production PostgreSQL version per R-04: 17.6. A production-state replica on PG16/17 passed clean replay/three-repeat constraint and functional tests in R-03; R-04 staged privilege policy passed 187 checks × 3 on PG17.12.

## 3. RLS and privileges (R-04; production unchanged)

- All 14 public tables had RLS enabled.
- Production anon/authenticated still had broad table grants on 12 tables; RLS policies restrict rows (most tables 0 rows; `blogs` published SELECT; etc.). Grants are still a least-privilege defect even where RLS mitigates.
- `service_role` has SELECT on 14 tables; server owner path (`postgres`) retains all.
- Pending `0010_revoke_unneeded_postgrest_privileges` removes broad grants and `postgres` defaults.
- Platform residual: `supabase_admin` default ACL continues to grant anon/authenticated on newly created public objects; fixing requires Supabase platform owner setting/action. Automatic Data API exposure setting also requires owner action. No SQL migration can override platform-owned defaults.
- R-03A/R-04 required approvals: explicit owner/security approval, credentials only via secrets/env, backup before change, direct/session connection (not port 6543), 0007–0011 ordered execution, rollback classification (0007/0010 flagged not SQL-reversible/backup-required).

## 4. Backup and restore readiness

- R-03 platform read showed `SUPABASE_LIST_BACKUPS` empty, `pitr_enabled: false`, `walg_enabled: true`; backup schedule returned HTTP 402 (paid feature). Free plan had no restorable backup.
- R-03 produced only an encrypted schema/security/history snapshot, not row data; `/tmp/r03` is ephemeral and not present in this workspace.
- R-03A scripts in `scripts/r03a/*`:
  - Default invocation exits **2 (REFUSED)**; require explicit approval tokens, backup SHA-256/restore evidence, source/target validation (project identity `ckdcdelruphylesnmwjv`, TLS, reject port 6543), local-only restore target `citiviser_r03a_*`.
  - Rollback classifications: 0007/0010 not safely SQL-reversible; 0008/0011 reversible index changes; 0009 drops constraints/indexes with no row deletion but backup-first warning.
  - `lib/r03aPolicy.test.ts`: 7 tests passed (per R-03A report).
- R-06 did not export production data, retrieve credentials, or run restore (`psql`, `pg_dump`, Docker are absent locally). **Restore remains BLOCKED.**

## 5. R-06 code corrections affecting data integrity (`fc975e4`)

| Finding | Change | Verification |
|---|---|---|
| F-031 | `hardDeleteBooking` preserves `utr_ledger`. In one transaction: if ledger rows exist, ledger→`rejected`, booking→`cancelled` + `deletedAt` + reason; otherwise physical delete. | `db/repo/bookings.delete.test.ts` 2 tests pass. |
| F-031/F-033 | `checkVenueDateConflict` also filters `deletedAt`; admin dashboard excludes soft-deleted venues/bookings/blogs. | Unit + typecheck. |
| F-034 | `hardDeleteVenue` and `hardDeleteBooking` wrapped in `dbAtomic`; failed venue delete rolls back review delete. | `db/repo/venues.delete.test.ts` 2 tests pass. |
| F-032 | Admin blog publish uses verified admin UID (satisfies `blogs.author_uid` FK). | Static + typecheck. |

No migration was added by R-06; no schema change is required for these code fixes. They were not executed against a live PostgreSQL database in R-06 (F-037).

## 6. Verdict

**PARTIAL / BLOCKED for production.** Migration identity and staged policy are well evidenced historically, and R-06 fixed code-level UTR/atomicity defects on the branch. But production schema drift, pending migrations `0007`–`0011`, duplicate/orphan data, broad grants/platform ACL, and absence of a proven restorable backup are unresolved owner/database blockers. Database integrity is **not accepted** for production.

## 7. Required owner actions

1. Authorize encrypted production export/backup and key custody.
2. Rehearse restore on isolated PostgreSQL 17; verify schema, row counts, FKs, unique constraints, indexes, migration history, booking/UTR invariants, defaults, sequences, soft deletes.
3. Re-query production read-only and produce a fresh drift report before applying migrations.
4. Approve and execute `0007`–`0011` in order, reconciling drift and duplicate slugs/orphan rows with an explicit data-repair plan (no data deletion without approval).
5. In Supabase: disable automatic Data API exposure for new tables, resolve `supabase_admin` default ACL or accept in writing, verify SSL enforcement and network restrictions.
