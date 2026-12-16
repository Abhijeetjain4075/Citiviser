# R-06.1 Stress and Regression Test Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Test environment:** Local Linux workspace, Node 24, disposable PostgreSQL 19.0 beta on 127.0.0.1:55432. Not production. CI PG16/PG17 runs on the pushed branch; see CI report.

## 1. Local verification commands

| Command | Exit | Observed result |
|---|---:|---|
| `npm run type-check` | 0 | no TypeScript errors |
| `npm run lint` | 0 | 0 errors, 73 warnings |
| `npm test` | 0 | 64 files passed, 2 skipped; 493 tests passed, 11 skipped |
| `npm run test:coverage` | 0 | thresholds enforced, passed |
| `npm run build` | 0 | production build completed |
| `npm audit --omit=dev --audit-level=moderate` | 0 | 0 blocking advisories |
| `npm audit --audit-level=high` | 0 | 0 blocking advisories |
| `git diff --check` | 0 | no whitespace errors |

Focused regression runs:
- `lib/cssWhatCompatibility.test.ts` — 7/7 pass.
- `db/repo/bookings.admin.test.ts` — 8/8 pass.
- `db/repo/bookings.delete.test.ts` — 5/5 pass.
- `db/repo/venues.delete.test.ts` — 5/5 pass.
- `app/actions/booking-lock-order.test.ts`, `quote-lock-order.test.ts` — pass.
- `app/admin/page.test.ts`, `app/actions/venue*` tests, `lib/auth.test.ts` — pass in full suite.

## 2. Real database runs

### Schema replay
- `npm run db:bootstrap` exit 0.
- `npm run db:migrate` exit 0: 12 applied, 0 present.
- `npx vitest run db/schema.integration.test.ts` with `DATABASE_URL`: 7/7 pass.

### Concurrency experiments (`db/concurrency.integration.test.ts`)
4/4 pass:
1. **8 rounds** concurrent admin archive vs cancel: no deadlock (`40P01` absent); archived booking; ledger retained (`held` archive / `rejected` cancel); lead reconciled (`archived` or `cancelled`).
2. Venue archive with lead: venue archived, lead preserved.
3. Concurrent inserts same venue/date/slot: one succeeds, one `23505`.
4. Concurrent amount edits: both succeed; final amount is one input; 2 audit rows.

## 3. Stress characteristics and limits

- This is a deterministic race/concurrency experiment at the repository layer, not a high-load throughput benchmark. No latency, soak, or k6/Locust load test was run.
- Only two-way contention was exercised for booking mutations and amount edits; 8 sequential rounds reduce flakiness but do not prove absence of all interleavings on PG16/17.
- DB tests used PostgreSQL 19.0 beta; CI PG16 is the authoritative version for these tests and was added to the schema-replay job.
- Browser E2E is not run in the local workspace; Playwright browsers are not installed locally. CI E2E result for the exact branch is recorded in the CI report.
- Production was not load-tested or mutated.

## 4. Regression coverage added

- Booking admin state machine and financial guards.
- Archive-preserving booking and venue deletion with lead reconciliation.
- Transactional audit calls (`auditTx`) in lock-order tests.
- Admin dashboard error propagation.
- Real-PostgreSQL concurrency and unique-index integrity.
- CSS override consumer compatibility (valid selectors + malformed selector rejection).

## 5. Verdict

All local unit, coverage, lint, type, build, audit, schema-replay, and concurrency tests pass on the corrective commit. Load/soak and production-path testing were not performed.
