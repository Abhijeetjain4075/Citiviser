# R-06.1 Executive Acceptance Report

**Date:** 2026-12-16
**Repository:** `AbhijeetJain4075/Citiviser`
**Corrective branch:** `r06.1-corrective-2026-12-16`
**Verified base:** `44dd23f79f27fb56fc94fff9798a31a846d1c98c` (R-06 branch tip `r06-final-acceptance-2026-12-16`)
**Corrective code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**`main` observed at:** `499880ebf7a86f2bb2f6c43e36c115d3038cb459` (not changed by this work)
**Production deployment observed:** `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` at `499880e`, READY, target `production`, promoted.
**Report commit / CI head:** `fb8bb9c5cf5e4949e21837ec38e73f9dd95cc480` (CI run `#1046`, id `49828447680`: all 5 jobs success).

## Final release decision

**ENGINEERING ACCEPTANCE — NOT PRODUCTION APPROVED**

Reason: the corrective code, local checks, real-PostgreSQL integrity experiments, and isolated branch CI gates pass (run `#1046`: all 5 jobs success), addressing the R-06.1 code-level findings without touching production. Production release authority and several owner/database/recovery/runtime prerequisites remain outstanding. See `R06_1_FINAL_ACCEPTANCE_MATRIX.md` and `R06_1_CI_DEPENDENCY_AND_RELEASE_REPORT.md`.

## What was done

- Started from the verified R-06 tip `44dd23f`; did not rebase onto or modify `main`.
- Confirmed live platform state read-only: R-06 branch and 0 PRs existed; `main` remained unprotected; Supabase project `ckdcdelruphylesnmwjv` was ACTIVE_HEALTHY; backup list empty; PITR off; Cloudinary preset `citiviser_uploads` unsigned with jpg/jpeg/png/webp/avif.
- Resolved F-041 to F-052 in code and tests:
  - **F-041/F-044:** single booking → ledger → lead lock order; administrative status transitions are policy-gated, transaction-scoped, reason-required, and audited. Hard delete archives bookings with payment history instead of rewriting status or deleting ledger rows; pristine `slot_locked` bookings may be physically removed.
  - **F-042:** venue hard delete archives venues that have leads, bookings, or reviews; lead history is preserved. Pristine venues can still be physically removed.
  - **F-043:** `lib/bookingStateMachine.ts` limits administrators to cancelling active bookings; terminal bookings cannot be reopened; admin cannot force-confirm.
  - **F-045:** lead status is reconciled inside the same booking transaction (`archived` on archive, `quoted` on pristine delete) instead of left stale.
  - **F-046:** amount edits are limited to pristine `slot_locked` bookings, validated as positive ≤ 1e9 with at most 2 decimals, serialized with ledger lock order, and audited transactionally.
  - **F-047:** admin-created venues are `status="unclaimed"`, `ownerUid=null`, `verified=false`; publish requires a genuine non-admin owner; verify requires an explicit ≥8-character reason; publish no longer auto-sets `verified`.
  - **F-048:** new `auditTx(tx, entry)` writes mandatory audit evidence inside the same transaction and throws on failure. Financial/admin paths use it instead of best-effort `audit()`.
  - **F-049:** `getGodModeData` logs a correlation ID and throws instead of returning empty arrays on database error.
  - **F-050:** `updateBookingUTR` remains deprecated with no callers; legacy `bookings.utr` is not used by current UTR flows.
  - **F-051:** multi-night `checkoutDate` remains unsupported; documented, not silently implemented.
  - **F-052:** `css-what@8.1.0` override is exercised through Cheerio selector tests (valid, attribute/pseudo, and malformed selectors).
- Hardened admin bootstrap so a matching email only grants bootstrap status when the signed Supabase claim also carries a verified email claim; the hard-coded fallback and legacy aliases remain owner-blocked (F-036).
- Added a branch-scoped CI trigger and CI concurrency-test step so the exact corrective branch gets independent PG16/PG17 CI evidence without opening a PR.
- Added `db/concurrency.integration.test.ts` and ran it against a disposable local PostgreSQL 19.0 instance.

## Evidence summary

| Check | Result |
|---|---|
| `npm run type-check` | exit 0 |
| `npm run lint` | exit 0; 0 errors, 73 warnings |
| `npm test` | 64 files passed, 2 skipped; 493 tests passed, 11 skipped |
| `npm run test:coverage` | exit 0 |
| `npm run build` | exit 0 |
| `npm audit --omit=dev --audit-level=moderate` | exit 0 |
| `npm audit --audit-level=high` | exit 0 |
| Local `db:bootstrap` + `db:migrate` (PG19.0) | 12 migrations applied, 0 errors |
| `db/schema.integration.test.ts` with DB | 7/7 passed |
| `db/concurrency.integration.test.ts` with DB | 4/4 passed (8 race rounds, venue archive, unique slot index, amount-edit serialization) |
| Production read-only smoke | health 200 `ok:true`, version `499880e`, PostgreSQL latency 4 ms; public routes 200; sitemap 131 URLs, 0 venue detail |
| Branch CI run `#1046` at `fb8bb9c` | **success** — validate, migration-contract PG16 & PG17, schema-replay PG16 (schema + concurrency tests), E2E PG16; completed 15:10:43Z |

## Limits and blockers

- No production database credentials; no production schema/data/RLS/grant/secret/Cloudinary/Vercel setting was mutated.
- Backup list is empty, PITR is off, and no restore rehearsal is possible (F-026).
- Production is still at `499880e` with `0007`–`0011` pending and historical schema drift (F-025) and RLS/grant work (F-027) unconverged.
- Authenticated owner `/admin` session is unavailable; production admin authorization remains a verification gap (F-028).
- Vercel automatically created a preview deployment for the R-06 branch push (`dpl_F1HiGbUVbdUFHEcv6vLU6SW4Dsok`, target null, READY/STAGED) at `44dd23f`, and for the R-06.1 branch push at `fb8bb9c` (`dpl_DR9JqnfP25fHkrLgMhGmeLnMuUsz`, READY/STAGED, target null). Preview-env isolation is not fully approved (DATABASE_URL target observed as production-only, but full env-target audit was truncated). No Draft PR was created.
- The local PostgreSQL is 19.0 beta; CI PG16/PG17 remains the authoritative version matrix.
- 121 Journal articles still lack genuine covers (F-029); Cloudinary signed upload remains owner action (F-021).
- `main` branch protection is still absent (F-039).
- Release decision is **ENGINEERING ACCEPTANCE — NOT PRODUCTION APPROVED**; no merge, deploy, or production mutation was performed.
