# R-06.1 Independent Verification Report

**Date:** 2026-12-16
**Verifier:** Independent repository/platform inspection during this R-06.1 run (not the original R-06 author).
**Branch:** `r06.1-corrective-2026-12-16`
**Base:** `44dd23f`
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`

## 1. Baseline independently re-checked

- Remote branch `r06-final-acceptance-2026-12-16` exists at `44dd23f79f27fb56fc94fff9798a31a846d1c98c`.
- No pull requests were open for the R-06 branch; no GitHub Actions runs were associated with it at baseline.
- `main` is at `499880ebf7a86f2bb2f6c43e36c115d3038cb459` and is unprotected (no rulesets, no required checks).
- Latest `main` CI run at `499880e` failed only the dependency-audit gate; production deployment at `499880e` is READY/PROMOTED.
- Vercel preview list showed a READY/STAGED preview for branch `r06-final-acceptance-2026-12-16` at `44dd23f` (`dpl_F1HiGbUVbdUFHEcv6vLU6SW4Dsok`), proving pushing a branch creates a Vercel Preview automatically.

## 2. Source verification method

- Read the full R-06.1 mandate and R-06 register/reports.
- Inspected affected modules directly: `lib/auth.ts`, `lib/audit.ts`, `proxy.ts`, `db/repo/bookings.ts`, `db/repo/venues.ts`, `app/actions/booking.ts`, `app/actions/venue.ts`, `app/actions/admin.ts`, `app/admin/page.tsx`, `package.json`, `.github/workflows/ci.yml`, migrations.
- Every R-06.1 claim below is tied to a command run in this session or a read-only platform response.

## 3. Local command evidence (this session)

| Command | Observed result |
|---|---|
| `npm ci --no-audit --no-fund` | completed |
| `npm run type-check` | exit 0 |
| `npm run lint` | 73 warnings, 0 errors; exit 0 |
| `npm test` | 64 test files passed, 2 skipped; 493 tests passed, 11 skipped; exit 0 |
| `npm run test:coverage` | exit 0 |
| `npm run build` | exit 0 |
| `npm audit --omit=dev --audit-level=moderate` | exit 0 |
| `npm audit --audit-level=high` | exit 0 |
| `git diff --check` | exit 0 |

Focused regression runs:
- `lib/cssWhatCompatibility.test.ts`: 7/7 pass (installed css-what 8.1.0; valid selectors; malformed selectors throw; empty selector matches none).
- `db/repo/bookings.admin.test.ts`: 8/8 pass.
- `db/repo/bookings.delete.test.ts`: 5/5 pass.
- `db/repo/venues.delete.test.ts`: 5/5 pass.

## 4. Real PostgreSQL verification

Disposable local PostgreSQL 19.0 beta was started on `127.0.0.1:55432` (embedded-postgres; trust auth; not production; not PG16/17).

| Step | Result |
|---|---|
| Create database `citiviser_test` | succeeded via Node `postgres` client |
| `npm run db:bootstrap` | exit 0; "Supabase-compatible surface present" |
| `npm run db:migrate` | exit 0; "12 applied, 0 already present" |
| `npx vitest run db/schema.integration.test.ts` with `DATABASE_URL` | 7/7 passed |
| `npx vitest run db/concurrency.integration.test.ts` with `DATABASE_URL` | 4/4 passed |

Concurrency experiments actually executed:
1. 8 rounds of concurrent admin archive vs admin cancel on `utr_submitted` bookings: no deadlock (`40P01`), booking archived, lead reconciled to `cancelled` or `archived`, ledger retained (`held` for archive, `rejected` for cancel).
2. Venue with lead history: `hardDeleteVenue` archived venue (`status='deleted'`, `deletedAt` set, `verified=false`) and lead row still existed.
3. Two concurrent `slot_locked` inserts for same venue/date/slot: exactly one succeeded, one failed with SQLSTATE `23505`.
4. Two concurrent amount edits on pristine booking: both committed, final total one of the inputs, 2 transactional `booking.admin.amount` audit rows present.

## 5. Production read-only verification

Observed 2026-12-16 via HTTPS; no mutation, no auth bypass, no secret values read.

| Route | Status / content |
|---|---|
| `/` | 200 HTML |
| `/venues` | 200 HTML |
| `/blog` | 200 HTML |
| `/blog/citiviser-png-transition-advisory` | 200 HTML |
| `/announcements` | 200 HTML |
| `/robots.txt` | 200 text/plain |
| `/sitemap.xml` | 200 XML; 131 `<loc>` entries; 0 `/venues/` detail entries |
| `/feed.xml` | 200 RSS |
| `/atom.xml` | 200 Atom |
| `/api/health` | 200 JSON: `{"ok":true,"uptime":2,"version":"499880e","checks":{"postgres":{"ok":true,"latencyMs":4}}}` |
| `/api/venues?limit=1` | 200 JSON |
| `/admin` anonymous | 307 to `/?auth=required&next=%2Fadmin`, with CSP, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `object-src 'none'`, `script-src-attr 'none'` |
| `/api/auth/admin-status` anonymous | 401 JSON |
| `/host` | 200 HTML |
| `/guest` | 307 |
| `/notification` | 307 |
| `/nonexistent-xyz` | 404 |
| `/journal/venue-guide-0.png` | 200 image/png (placeholder cover) |

## 6. Claims not independently verified (gaps)

- Authenticated owner `/admin` workflows on production (no session).
- Production database rows, schema drift, backup/restore, RLS grants (no prod DB credential; no writes allowed).
- Supabase Auth/URL/captcha/provider settings (owner console unavailable).
- Cloudinary console mutations and signed uploads (no secret/allowed mutation).
- Full Vercel env target audit (tool output truncated; values not printed).
- Local Chromium E2E browser suite (not run locally; CI E2E on exact branch commit recorded separately).
- Local PostgreSQL is 19.0 beta, not the CI PG16/PG17 versions.

## 6a. Exact-branch CI verification

- Workflow run `#1046` (id `49828447680`) on branch `r06.1-corrective-2026-12-16`, head `fb8bb9c5cf5e4949e21837ec38e73f9dd95cc480`, completed **success** (15:07:44Z–15:10:43Z).
- Jobs: `validate` success; `Migration contract (PostgreSQL 16)` success; `Migration contract (PostgreSQL 17)` success; `Full schema replay (PostgreSQL 16)` success (includes schema + concurrency tests); `End-to-end suite` success.
- Vercel auto-created preview `dpl_DR9JqnfP25fHkrLgMhGmeLnMuUsz` (READY/STAGED, target null) for this push; preview isolation is not approved.
- Remote `main` remained `499880ebf7a86f2bb2f6c43e36c115d3038cb459`.

## 7. Independent conclusion

The corrective branch materially fixes the code-level R-06.1 findings and has reproducible local and real-database evidence. It is **not** production-released or production-approved: production state, credentials, owner approvals, backup/restore, and platform settings remain outside this run's authority.
