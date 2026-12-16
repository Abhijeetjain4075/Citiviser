# R-06.1 Final Acceptance Matrix

**Date:** 2026-12-16
**Branch:** `r06.1-corrective-2026-12-16`
**Base:** `44dd23f`
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Report commit:** follow-up commit on same branch (`R06_1_*` files)
**Production at:** `499880e` (`dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP`)

## Overall release decision

**ENGINEERING ACCEPTANCE — NOT PRODUCTION APPROVED**

The corrective code and local/real-DB checks pass; the exact-branch CI gate is recorded in `R06_1_CI_DEPENDENCY_AND_RELEASE_REPORT.md`. Production release authority, backup/restore, schema convergence, Supabase settings, authenticated admin verification, and owner approvals remain outstanding.

## Gate matrix

| Gate | Evidence | Result |
|---|---|---|
| Branch isolation (no `main` mutation) | branch created at `44dd23f`; `main` still `499880e` | PASS |
| Code fix F-041 lock order | unit tests + real PG 8-round race, no deadlock | PASS on branch |
| F-042 venue lead preservation | unit + real PG venue archive | PASS on branch |
| F-043 admin state machine | unit tests | PASS on branch |
| F-044 ledger/status preserved on archive | unit + real PG race | PASS on branch |
| F-045 lead reconcile | unit + real PG race | PASS on branch |
| F-046 amount edit guard | unit + real PG concurrent edits | PASS on branch |
| F-047 venue trust gates | unit tests + code inspection | PASS on branch |
| F-048 transactional audit | unit + real PG 2 audit rows | PASS on branch |
| F-049 admin error visibility | unit test | PASS on branch |
| F-050 deprecated UTR path | no callers, code inspection | PASS on branch |
| F-051 multi-night support | documented gap | OPEN (product) |
| F-052 CSS override consumer | 7/7 tests | PASS on branch |
| Type-check | exit 0 | PASS |
| Lint | 0 errors, 73 warnings | PASS |
| Unit/regression suite | 493 passed, 11 skipped | PASS |
| Coverage thresholds | exit 0 | PASS |
| Build | exit 0 | PASS |
| Dependency audits | prod moderate + full high exit 0 | PASS |
| Local PG replay | 12 migrations, 7/7 schema tests | PASS (PG19 beta) |
| Local concurrency experiments | 4/4 pass | PASS (PG19 beta) |
| Exact-branch CI (PG16/17, E2E) | branch workflow trigger added; final result in CI report addendum | PENDING/SEE CI REPORT |
| Production health/public smoke | 200 health, public routes 200, sitemap 131 | PASS (read-only) |
| Production DB schema convergence (F-025) | no prod credentials; migrations pending | BLOCKED (owner/DBA) |
| Backup/PITR/restore (F-026) | backups empty, PITR off | BLOCKED (owner) |
| RLS/grants convergence (F-027) | migration `0010` pending | BLOCKED (owner/DBA) |
| Authenticated admin verification (F-028) | no owner session | VERIFICATION GAP |
| Cloudinary signed preset (F-021/F-012) | preset unsigned, confirmed read-only | BLOCKED (owner) |
| Genuine Journal covers (F-029) | 121 missing; placeholder served 200 | BLOCKED (editorial) |
| Public venue catalogue (F-038) | `/api/venues` empty; 0 venue sitemap URLs | BLOCKED (product/data) |
| Supabase Auth/TLS/network (F-022–F-024) | no owner console access | BLOCKED (owner) |
| Branch protection on `main` (F-039) | unprotected | BLOCKED (owner) |
| Preview isolation | preview auto-created for R-06 branch; DATABASE_URL production-only observed; full env target audit incomplete | BLOCKED / NOT APPROVED |
| Production release | not authorized; not merged/deployed | NOT DONE |

## Honest boundary

- No claim is made that the corrective branch is deployed or production-approved.
- A build/test pass is not a production release.
- No false PASS is recorded for blocked owner/DBA/runtime gates.
- Next step is owner review of this branch, CI results, preview/env policy, and explicit authorization for any merge, deploy, or production database change.
