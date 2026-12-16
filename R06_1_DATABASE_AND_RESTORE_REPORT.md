# R-06.1 Database and Restore Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Local test engine:** PostgreSQL 19.0 beta (embedded-postgres, disposable `/tmp/pgdata`, port 55432, trust auth). Not a production clone; not PG16/PG17.
**Production:** Supabase project `ckdcdelruphylesnmwjv`, ACTIVE_HEALTHY, PostgreSQL 17.6.1.155. No production DB credentials were available or used.

## 1. Production state (read-only evidence carried from R-06 and re-checked where possible)

- Project ACTIVE_HEALTHY; only the default `main` database branch exists.
- Backups list is empty.
- `pitr_enabled` is `false`.
- No production schema/data/RLS/grant/backup settings were changed.
- Production schema remains at history `0000`–`0006` with `0007` effects out-of-band and `0007`–`0011` pending; schema drift and duplicate slug groups described in F-025 remain unconverged (not re-measured live in R-06.1 because no prod DB credential exists).
- RLS/grant convergence from R-04 (migration `0010`) remains pending in production (F-027).
- Public production `/api/health` reported PostgreSQL healthy (`latencyMs: 4`) at `499880e`.

## 2. Local PostgreSQL replay (actually executed)

Commands with `DATABASE_URL=postgres://postgres@127.0.0.1:55432/citiviser_test`:

| Step | Result |
|---|---|
| Create database | succeeded |
| `npm run db:bootstrap` | exit 0; Supabase-compatible surface present |
| `npm run db:migrate` | exit 0; 12 migrations applied, 0 already present |
| `npm run db:migrate` (already-covered by CI; local run once) | not repeated locally in final run; CI schema-replay runs it twice |
| `npx vitest run db/schema.integration.test.ts` | 7/7 passed (previously skipped in R-06) |
| `npx vitest run db/concurrency.integration.test.ts` | 4/4 passed |

Schema tests verify the replayed schema invariants including tables, indexes, constraints, and RLS/grants expected by `db/schema.integration.test.ts`.

## 3. New database-level concurrency and integrity evidence

`db/concurrency.integration.test.ts` (skipped automatically when `DATABASE_URL` is unset; runs in CI schema-replay job on PG16):

1. **Archive vs cancel race (8 rounds):** concurrent `hardDeleteBooking` and `updateBookingStatus(cancelled)` serialize on the booking row; no deadlock; booking archived; ledger row retained (`held` when archive wins, `rejected` when cancel wins); lead ends `archived` or `cancelled`.
2. **Venue archive preserves lead:** `hardDeleteVenue` on a venue with a lead archives the venue (`deleted`, `deleted_at` set, `verified=false`) and the lead row remains.
3. **Active-slot uniqueness:** two concurrent `slot_locked` inserts for the same venue/date/slot yield one success and one `23505` unique violation, proving the DB guard still holds.
4. **Amount edit serialization:** two concurrent `updateBookingAmount` calls both commit, final total equals one input, and exactly 2 `booking.admin.amount` audit rows exist.

## 4. Migration contract and schema replay in CI

- Existing CI jobs remain: `migration-contract` (PG16 and PG17) applying fixture + `0007`–`0010` twice and verifying grants/indexes/orphan preflight; `schema-replay` (PG16) bootstrapping twice, migrating twice, asserting 12 migrations / 14 tables / RLS / restrictive policies / valid directory index / no anon-auth table grants, and running schema tests.
- R-06.1 added a `schema-replay` step that runs `db/concurrency.integration.test.ts` on PG16 so the concurrency experiments are independent of the local PG19 beta instance.
- CI result for the corrective branch is recorded in `R06_1_CI_DEPENDENCY_AND_RELEASE_REPORT.md`.

## 5. Restore and backup status

- No production backup exists to restore, and PITR is disabled. `scripts/r03a/*` fail-closed export/restore tooling from R-03A was not run because production credentials and owner approval are absent.
- Therefore row-level or full restore remains **unverified**. This is an External Blocker (F-026), not an engineering closure.
- No destructive command was run against production or any shared database.

## 6. Verdict

Local/CI-replayable migrations and DB invariants are verified on disposable engines (PG19 locally, PG16/17 in CI). Production database convergence and restore capability remain blocked on owner/DBA action and credentials.
