# R-06 Stress and Regression Test Report

**Date:** 2026-12-16
**Branch:** `r06-final-acceptance-2026-12-16` at `fc975e4` (base `499880e`)
**Environment limit:** No local PostgreSQL, Docker, Playwright browser install, or isolated staging environment was available. No production load/stress test was run.

## 1. Exact commands and outcomes (R-06 branch, final state)

| Command | Exit | Outcome |
|---|---:|---|
| `npm install --no-audit --no-fund` | 0 | Lockfile/dependencies updated with minimal overrides |
| `npm audit --omit=dev --audit-level=moderate --json` | 0 | 0 vulnerabilities (info/low/moderate/high/critical all 0) |
| `npm audit --audit-level=high --json` | 0 | 0 vulnerabilities (all 0) |
| `git diff --check` | 0 | Clean |
| `npm run type-check` | 0 | Pass |
| `npm run lint` | 0 | Pass (73 warnings, 0 errors) |
| `npm test` | 0 | **62 files passed, 1 skipped (63)**; **470 tests passed, 7 skipped (477)** |
| `npm run test:coverage` | 0 | Thresholds pass: statements **49.93%**, branches **49.25%**, functions **44.51%**, lines **51.18%** (thresholds 43/39/38/45) |
| `npm run build` | 0 | Production build pass |

Baseline before edits at `499880e`: `npm test` 60 files passed/1 skipped (466 passed/7 skipped); typecheck/lint/build exit 0; lint 73 warnings; `npm audit --omit=dev` reported 5 moderate and `npm audit` 5 moderate. Final state adds 2 test files and 4 tests.

## 2. Regression tests added in `fc975e4`

| Test file | Tests | Finding | What it checks |
|---|---:|---|---|
| `db/repo/bookings.delete.test.ts` | 2 | F-031, F-034 | With UTR history: `dbAtomic` transaction updates ledger to `rejected`, soft-deletes booking (`cancelled`, `deletedAt`), never deletes ledger. Without ledger: hard-deletes booking. `getDb` not used outside transaction. |
| `db/repo/venues.delete.test.ts` | 2 | F-034 | Both review and venue deletes run in one `dbAtomic` transaction; a venue delete failure (e.g., booking FK RESTRICT) propagates so the transaction rolls back. |
| `app/admin/page.test.ts` (updated mock) | existing | F-033 | Mock schema includes `deletedAt` so dashboard filter code compiles/tests with current schema. |

Existing auth/admin/security regression tests continued to pass in the full suite, including files for auth, authCookies, adminStatus, admin actions/API, cover, validation, cronAuth, sanitize, safe URL, blog publication guard, routes, and R-03A policy. The repository-wide suite covers adversarial input, authorization denial, and policy guard cases at unit level.

## 3. Tests not run / not reproducible in this environment

| Test class | Requirement | R-06 status |
|---|---|---|
| PostgreSQL schema integration | `db/schema.integration.test.ts` (7 tests) | **Skipped** — no `DATABASE_URL`/local PostgreSQL (F-037). |
| Migration contract PG16/PG17 and schema replay | Required by prompt/CI | **Not rerun locally** (no PostgreSQL/Docker). Historical CI run `#1045` at `499880e` passed these jobs; R-06 branch CI not run. |
| Playwright E2E suite | Auth boundary, login/logout, lead/booking, mobile/a11y | **Not rerun locally** (browser/staging unavailable). Historical CI run `#1045` E2E job passed at base `499880e`. R-06 branch not pushed, so no new CI result. |
| Concurrency (double booking, duplicate UTR, confirm vs cancel) | Database-level parallel workers | **Not executed** in R-06. Existing migration/partial-unique-index evidence is historical; no local DB. Marked in F-037 and matrix. |
| Fault injection (DB loss, provider failures, rollback) | Disposable environment | **Not executed** in R-06; unit tests mock repository behavior only. |
| Fuzz/property testing | URL parser/schemas/state transitions | **Not added/run** in R-06; existing deterministic unit tests only. |
| Load/stress tests | Local/disposable bounded load | **Not run**; production never load-tested. |
| Authenticated production admin action E2E | Owner session | **Not possible** (no authorized session); anonymous denial observed only (F-028). |

## 4. Coverage quality notes (not just line coverage)

Coverage thresholds pass, but important uncovered security/operations paths remain (from coverage report):

- `lib/rateLimit.ts` 0%, `lib/supabase/client.ts` 0%, `lib/supabase/server.ts` 0%, `lib/retention.ts` 0%, `lib/sms.ts` 0%, `lib/sanitizeServer.ts` 0%, `lib/sanitizeShared.ts` function 0%.
- Admin dashboard direct success-path render and admin server-action execution are not directly tested end-to-end; tests focus on unauthorized denial and repository logic.
- Actual PostgreSQL transaction/constraint behavior for new atomic delete logic was tested with mocks, not a live transaction. CI PostgreSQL jobs/E2E should close this gap after the branch is pushed.
- No test proves production configuration (admin env values, Supabase platform settings, Cloudinary preset, Vercel runtime logs).

## 5. Iteration outcome

Only one code-fix cycle was needed for each R-06 defect; all local checks passed after the fix. No failing test was deleted, skipped, or weakened. The 7 skipped DB integration tests existed before R-06 and require a database. Coverage thresholds were not lowered.

## 6. Verdict

**LOCAL REGRESSION GATE: PASS WITH LIMITATIONS.** Static analysis, unit/regression tests, coverage thresholds, production build, audit gates, and diff checks pass on the R-06 branch. Adversarial runtime behavior, database transactions/concurrency/fault injection, and E2E on the R-06 commit remain **unverified** (F-037) and must run in CI/isolated PostgreSQL before production acceptance.
