# Citiviser — Drizzle / PostgreSQL migration hardening

**Date:** 20 December 2026
**Base:** `main` = `02222d3567039279a4782f50a058aea24fc11fe3`
**Branch:** `fix/migration-hygiene-2026-12-20`
**Spend:** ₹0. No production DDL/DML, no `db:push`, no reset, no plan change.

---

## 0. Summary

The migration chain is replayable and idempotent on PostgreSQL **16.11** and **17.6**. It was not, however, fully described by the Drizzle schema: four indexes existed only in SQL, so `drizzle-kit generate` would have proposed dropping them. Production also stores four columns as nullable that the schema declares `NOT NULL`.

This branch fixes both with the smallest possible change:

| File | Change |
|---|---|
| `db/schema/misc.ts` | Declares the 4 indexes that already exist in SQL and in the database |
| `db/migrations/0019_align_legacy_nullability.sql` | Forward-only, preflighted, idempotent `SET NOT NULL` for the 4 drifted columns |
| `db/migrations/meta/_journal.json` | Adds entry 19 with a later `when` than 0018 |
| `db/migrator.ts` | Refuses to silently skip a migration whose `when` is older than the newest applied row |
| `db/migrations/journal.contract.test.ts` | Static journal contract (parity, order, directive, destructive DDL) |
| `db/migrator.guard.integration.test.ts` | Proves the skip guard and the per-file transaction rollback |
| `.github/workflows/ci.yml` | Expects 20 ledgers, asserts the 4 `NOT NULL` columns, runs the new guard suite |

No historical migration file was edited. No down migration was added.

---

## 1. Verified architecture

- Database: Supabase PostgreSQL 17.6.1.155 (production), accessed read-only.
- ORM: Drizzle (`drizzle-orm/pg-core`), schema in `db/schema/*.ts`, one import surface `db/schema/index.ts`.
- Migrations: hand-written SQL in `db/migrations`, applied by `db/migrator.ts` (not drizzle-orm's `migrate()`), ledger `drizzle.__drizzle_migrations`.
- Firebase appears only as a legacy `users.firebase_uid` column and a comment. Nothing in this change touches identity or adds a second ORM.

Supabase major version evidence (read-only): `SELECT version()` returns PostgreSQL 17.6; the Management API reports `postgres_engine=17`, `version=17.6.1.155`.

CI contract today: schema replay on **PostgreSQL 16**, migration contracts on **16 and 17**. Both were exercised locally.

---

## 2. Inventory and drift found

### 2.1 Journal vs files

| Check | Result |
|---|---|
| SQL files | 19 (now 20) |
| Journal entries | 19 (now 20) |
| Duplicate tags / numbers | None |
| `idx` contiguous from 0 | Yes |
| `when` strictly increasing | Yes |
| Journal entry without file | None |
| File without journal entry | None |

### 2.2 Indexes missing from the Drizzle schema

Present in a replayed database and created by a migration, absent from `db/schema`:

- `audit_log_created_idx` (0004)
- `blogs_slug_unique_active` (0004)
- `rate_limits_mcp_expiry_idx` (0012)
- `utr_ledger_status_idx` (0003)

Consequence: any `drizzle-kit generate` against this schema would emit `DROP INDEX`, silently removing integrity (the unique partial slug index) and query support. Fixed by declaring them; no DDL needed because they already exist.

### 2.3 Nullability drift (production vs schema vs replay)

| Column | Production | Fresh replay / Drizzle | Rows | NULLs |
|---|---|---|---|---|
| `blogs.ai_generated` | nullable | NOT NULL | 122 | 0 |
| `blogs.view_count` | nullable | NOT NULL | 122 | 0 |
| `bookings.platform_fee` | nullable | NOT NULL | 0 | 0 |
| `leads.read_by_host` | nullable | NOT NULL | 0 | 0 |

The Drizzle type promises a value that production can leave empty. Fixed by 0019.

### 2.4 Production-only historical objects (not changed here)

Production carries objects the committed chain never creates: `audit_log.entity_type/entity_id`, `blogs/bookings/leads.metadata`, `venues.house_rules/view_count/metadata/ai_enhanced/ai_enhanced_at`, 13 differently-named indexes, 5 policy predicates written with `( SELECT auth.uid())`, and platform objects (`rls_auto_enable`, event triggers). Some legacy types also differ (`venues.price` text vs `numeric(12,2)`; `venues.seo_keywords` jsonb vs `text[]`; `venues.rules` text[] vs `text`).

These need an owner decision and a backup. They are **not** touched by this branch. A rebuild from the repository is not yet a production clone; that gap is recorded in `BACKUP_RECOVERY_AUDIT_2026-12-20.md`.

### 2.5 Destructive and locking operations in history

- `0005` drops and recreates `rate_limits`, `pipeline_saves`, `pipeline_runs` with `IF EXISTS`; safe on a fresh schema, data-losing if ever replayed against populated tables. The ledger prevents it; the contract test now blocks an *unguarded* drop.
- `0011` is the only `-- migrate:non-transactional` file. It uses `CREATE INDEX CONCURRENTLY` and cleans a shell index left by a failed build. Contract test enforces the directive for every `CONCURRENTLY` statement.
- Non-concurrent `CREATE INDEX` appears only in `0000` on empty tables.
- `0009` refuses to run when orphan references exist (see §5).

### 2.6 Snapshots

`db/migrations/meta` holds only `0000_snapshot.json` and `0001_snapshot.json` for 20 migrations. `drizzle-kit generate` is therefore not a safe tool on this repository; migrations are hand-written and reviewed. Not changed here (regenerating would produce a large speculative diff).

---

## 3. Migration 0019 — design

```
preflight → counts NULLs in the 4 columns → RAISE EXCEPTION if any
apply     → 4 guarded `SET NOT NULL` blocks (catalog check first)
```

- **Preflight:** one query per table, no rows modified.
- **Bounded execution:** 4 small tables; production rows are 122/0/0. `SET NOT NULL` takes `ACCESS EXCLUSIVE` for the duration of the table scan only.
- **Replay policy:** catalog guard makes a second execution a no-op.
- **Rollback:** none. `DROP NOT NULL` is a widening that loses nothing, so it can be a later forward migration. There is no data to restore, so no down migration pretends otherwise.
- **Post-assertions:** CI checks `is_nullable = 'NO'` for all four columns after replay.

Journal entry: `idx 19`, `when 1797600000000` (> 0018's `1797591619052`).

---

## 4. Compatibility matrix (measured)

Locally built disposable clusters: PostgreSQL **16.11** and **17.6** (server binaries from the embedded-postgres distribution).

| Step | PG16 | PG17 |
|---|---|---|
| bootstrap | 849 ms | 635 ms |
| migrate 20 migrations | 1,236 ms | 1,040 ms |
| migrate again (must apply nothing) | 1,004 ms | 824 ms |
| ledger rows | 20 | 20 |
| public tables | 15 | 15 |
| RLS enabled | 15/15 | 15/15 |
| invalid indexes | 0 | 0 |
| schema + migrator + concurrency tests | 3 files / 15 tests pass | 3 files / 15 tests pass |
| migration contract tests (incl. 0019, journal, guard) | 15 files pass | 15 files pass |
| full unit suite | 77 files pass | 77 files pass |
| `tsc --noEmit` | exit 0 | exit 0 |

Notices during replay (`utr_ledger.status already exists`, `DROP POLICY IF EXISTS ... skipping`, `already exists, skipping`) are expected idempotent paths. The exit code is 0 and the ledger is correct.

CI differences to note: the schema-replay job uses PostgreSQL 16 only; the migration-contract job uses 16 and 17. Both were covered here.

---

## 5. Failure paths exercised

| Scenario | Result |
|---|---|
| Orphan row blocks 0009 before DDL | Aborts with `orphan rows referencing`; nothing created |
| 0009 after cleaning orphans, applied twice | Both succeed; verify + behaviour SQL pass |
| 0007/0008/0010 applied twice | Succeed; verify SQL passes |
| 0019 applied twice | Second run is a no-op |
| 0019 with a legacy NULL injected | Preflight aborts before any `ALTER`; row remains untouched |
| 0019 after deleting the NULL | Recovery run restores all four `NOT NULL` columns |
| Transactional migration fails midway | Whole file rolls back, ledger unchanged (new guard test) |
| Migration whose `when` predates the newest ledger row | Migrator throws instead of skipping silently (new guard test) |

---

## 6. Parity assertions

After replay on both versions:

- `drizzle.__drizzle_migrations` = 20 rows, 20 distinct hashes, same hash set as files.
- 15 public tables; RLS on all 15; no `anon`/`authenticated` table grants.
- `venues_public_directory_idx` valid.
- 4 target columns `NOT NULL`.
- Schema indexes now equal the union of ORM declarations and migration SQL (also verified: no ORM index missing from the database).

Categories checked against production read-only catalogs earlier: columns 230, constraints 34, indexes 62, policies 34, functions 12, enums 64, table grants 233. The replayed schema differs only in the known historical objects listed in §2.4.

---

## 7. Lock and timing caveats

- `SET NOT NULL` (0019): `ACCESS EXCLUSIVE` while the table is scanned. At production size (122 + 0 + 0 rows) this is milliseconds. On a large table, take the lock in a short window; the preflight is separate and cheap.
- `CREATE INDEX CONCURRENTLY` (0011): `SHARE UPDATE EXCLUSIVE`; writes continue. A cancelled build leaves an invalid index; the migration detects and drops it, and CI asserts `indisvalid`.
- `VALIDATE CONSTRAINT` (mavis stay migration, not merged): `SHARE UPDATE EXCLUSIVE`, safe, but not part of this change.
- No statement in 0019 rewrites a table or moves data.

---

## 8. Stay checkout migration (feature branch)

`origin/mavis` carries `db/migrations/0010_stay_range_booking_integrity.sql`. It adds `leads.checkout_date`, `bookings.listing_type`, a backfill, a `NOT VALID` check constraint, a partial overlap index and trigger functions.

Rebase safety: **not safe as-is.**
- Its journal reuses numbers 0008–0014 with different tags than `main` (`mavis` `0010` is the stay range; `main` `0010` is the PostgREST privilege revoke). Applying both ledgers is impossible.
- `bookings.checkout_date` already exists on `main`; the stay migration must renumber to 0020+ and drop any duplicate column creation.
- Merging it also needs Drizzle schema updates (`bookings.listing_type`), which `main` does not have.

Verdict: renumber, rebase and review as its own PR. It is deliberately **not** part of this cleanup.

---

## 9. Production steps needing separate approval

1. Apply `0019_align_legacy_nullability.sql` (preflight now passes: 0 NULLs in all four columns).
2. Take a verified backup first; see `BACKUP_RECOVERY_AUDIT_2026-12-20.md`.
3. Decide on the historical drift in §2.4 (legacy columns, index names, policy sub-selects, type differences). Each needs its own reviewed migration; several are data-rewriting.
4. Update the CI expectation only after the migration is merged on `main`.

---

## 10. Reproduction

```bash
# disposable PostgreSQL 16 and 17, then
export DATABASE_URL=postgres://postgres@127.0.0.1:55416/postgres
npm run db:bootstrap && npm run db:migrate && npm run db:migrate

npx vitest run db/schema.integration.test.ts db/migrator.test.ts db/concurrency.integration.test.ts
npx vitest run db/migrations
npx tsc --noEmit
```

Drill scripts used for this report: `dr/matrix.sh`, `dr/failure.mjs`, `dr/target.mjs` (local only, not committed).
