# R-06.1 CI, Dependency and Release Report

**Date:** 2026-12-16
**Branch:** `r06.1-corrective-2026-12-16`
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Base:** `44dd23f`; `main` remains `499880e`.

## 1. CI trigger change

`.github/workflows/ci.yml` previously ran only on `pull_request` and pushes to `main`. This branch adds:
- push trigger for `r06.1-corrective-2026-12-16` alongside `main`;
- `workflow_dispatch`;
- a `schema-replay` step that runs `db/concurrency.integration.test.ts` on PostgreSQL 16 after schema invariants.

Reason: get CI evidence for the exact corrective commit without creating a Draft PR. A Draft PR would trigger a Vercel Preview; Vercel already auto-created a preview for the R-06 branch push, and preview-env isolation is not fully approved (see §4).

## 2. Local dependency/audit results

| Gate | Result |
|---|---|
| `npm audit --omit=dev --audit-level=moderate` | exit 0 |
| `npm audit --audit-level=high` | exit 0 |
| Override `css-what@8.1.0` | installed version asserted 8.1.0; Cheerio consumer tests 7/7 pass |
| `npm ci --no-audit --no-fund` | completed from lockfile |
| Full test suite | 493 passed, 11 skipped |
| Type-check / lint / build | exit 0 / exit 0 (0 errors) / exit 0 |

Baseline R-06 note: latest `main` CI run `#1045` at `499880e` failed only the dependency-audit gate. R-06 fixed the audit locally; this branch confirms the same local gates pass with the added tests.

## 3. CI jobs expected on this branch

1. `validate`: dependency audits, coverage-enforced unit tests, lint, type-check, production build, audit gate enforcement.
2. `migration-contract` (PG16 and PG17): `0007`–`0010` fixture/replay/grant/orphan checks.
3. `schema-replay` (PG16): bootstrap ×2, migrate ×2, 12 migrations/14 tables/RLS/grant/index assertions, `db/schema.integration.test.ts`, `db/concurrency.integration.test.ts`.
4. `e2e` (PG16): seeded DB, local Supabase Auth stub, build, full browser suite.

## 4. Vercel deployment observations (read-only)

- Production deployment `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` at `499880e`, READY, target `production`, alias assigned (`citiviser-git-main-...vercel.app`).
- Vercel automatically created a preview deployment for R-06 branch `r06-final-acceptance-2026-12-16` at `44dd23f`: `dpl_F1HiGbUVbdUFHEcv6vLU6SW4Dsok`, READY/STAGED, `target: null`, branch alias `citiviser-git-r06-final-b9e0bd-...vercel.app`. This preview was not created by an explicit R-06.1 action; it existed as a consequence of the earlier branch push.
- Preview isolation preflight: Vercel env listing showed `DATABASE_URL` targeted to `production` only (with a comment that Preview must not get the production DB). However, the full env listing output was truncated and legacy variables exist, so a complete target-by-target proof was not obtained. Do not treat Preview isolation as approved.
- No Draft PR was created, no Vercel env/deployment setting was changed, and no production deployment was triggered.

## 5. Exact-branch CI run result

Final workflow run identifier, conclusion, and job breakdown on report commit/branch are recorded after push in the addendum below. (At initial report authoring the branch had not yet been pushed.)

### Addendum — CI run result on pushed branch

- **Workflow run:** CI `#1046`, id `49828447680`, event `push`, branch `r06.1-corrective-2026-12-16`, head commit `fb8bb9c5cf5e4949e21837ec38e73f9dd95cc480` (includes code commit `2006477` plus the 16 reports).
- **Timing:** created `2026-12-16T15:07:44Z`, completed `2026-12-16T15:10:43Z` (about 3 minutes), attempt 1.
- **Conclusion:** **success**.
- **Jobs:**
  - `validate` — completed, **success** (16 steps: audits, coverage unit tests, lint, type-check, build, audit gate).
  - `Migration contract (PostgreSQL 16)` — completed, **success** (8 steps).
  - `Migration contract (PostgreSQL 17)` — completed, **success** (8 steps).
  - `Full schema replay (PostgreSQL 16)` — completed, **success** (15 steps, including `db/schema.integration.test.ts` and the new `db/concurrency.integration.test.ts` step).
  - `End-to-end suite (seeded PostgreSQL, auth stub, lead + booking)` — completed, **success** (17 steps, full Playwright browser suite).
- **`main` unchanged:** remote `refs/heads/main` still `499880ebf7a86f2bb2f6c43e36c115d3038cb459`.
- **Remote branch:** `fb8bb9c5cf5e4949e21837ec38e73f9dd95cc480` at CI completion.
- **Vercel preview auto-created by branch push:** `dpl_DR9JqnfP25fHkrLgMhGmeLnMuUsz` for `r06.1-corrective-2026-12-16` at `fb8bb9c`, state READY, substate STAGED, target `null`, URL alias `citiviser-git-r061-corr-048536-abhijeet-jains-projects-6ef9200f.vercel.app`. This preview was created automatically by Vercel's Git integration, not by an explicit PR or deploy action. Preview isolation is still not approved; no production data was intentionally written. DATABASE_URL remained observed production-only.
- A subsequent documentation-only addendum commit carries the CI result into these reports and uses `[skip ci]` to avoid re-running the already-passed workflow; it changes no code, tests, workflow, or configuration.
