# R-06.1 Changed Files and Traceability

**Date:** 2026-12-16
**Branch:** `r06.1-corrective-2026-12-16`
**Base:** `44dd23f79f27fb56fc94fff9798a31a846d1c98c`
**Corrective code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Code diff size:** 20 files changed, 1344 insertions(+), 175 deletions(-).
**Reports commit / CI head:** `fb8bb9c5cf5e4949e21837ec38e73f9dd95cc480` (CI run `#1046`: all 5 jobs success). A later doc-only addendum records the CI result and is marked `[skip ci]`.

## Code and test changes

| File | Change | Findings |
|---|---|---|
| `lib/bookingStateMachine.ts` (new) | Admin transition policy and amount-edit eligibility; `BookingPolicyError` | F-043, F-046 |
| `lib/audit.ts` | Adds mandatory in-transaction `auditTx(tx, entry)` that throws; retains best-effort `audit()` | F-048 |
| `db/repo/bookings.ts` | Lock order booking→ledger→lead; policy-checked `updateBookingStatus`; guarded `updateBookingAmount`; archive-preserving `hardDeleteBooking`; lead reconcile; deprecated `updateBookingUTR` | F-041, F-043, F-044, F-045, F-046, F-048, F-050 |
| `db/repo/venues.ts` | Archive-preserving `hardDeleteVenue`; nullable `ownerUid` and optional seed status in `createVenue`; `auditTx` | F-042, F-047, F-048 |
| `app/actions/booking.ts` | Transactional bookings/quotes with `auditTx` | F-041, F-043, F-044, F-045, F-046, F-048 |
| `app/actions/venue.ts` | Transactional `updateVenueStatus`; publish requires genuine non-admin owner; no auto-verify; `auditTx` | F-047, F-048 |
| `app/actions/admin.ts` | `adminCreateVenue` inserts unclaimed ownerless unverified venue; `auditTx` | F-047, F-048 |
| `app/admin/page.tsx` | `getGodModeData` throws with correlation ID; quick-add unclaimed seed; transactional price/status/featured/verified mutations; reason-gated verify/booking status/amount; UI reason fields | F-043, F-046, F-047, F-048, F-049 |
| `lib/auth.ts`, `proxy.ts` | Bootstrap-by-email requires verified email claim | F-036 (partial) |
| `.github/workflows/ci.yml` | Branch-scoped CI trigger for corrective branch; `workflow_dispatch`; PG16 concurrency test step | F-030, F-037, F-041 |

## Tests changed/added

| File | Purpose | Findings |
|---|---|---|
| `lib/cssWhatCompatibility.test.ts` (new) | css-what 8.1.0 override consumer behavior through Cheerio | F-052 |
| `db/repo/bookings.admin.test.ts` (new) | Admin state machine, amount guards, lock order, audit evidence | F-041, F-043, F-046, F-048 |
| `db/repo/bookings.delete.test.ts` | Archive-first delete, ledger preservation, lead reconcile | F-044, F-045 |
| `db/repo/venues.delete.test.ts` | Archive venue with history, pristine delete, audit | F-042 |
| `db/concurrency.integration.test.ts` (new) | Real PG concurrency/integrity experiments; skips without `DATABASE_URL` | F-041, F-042, F-044, F-045, F-046, F-048 |
| `app/actions/booking-lock-order.test.ts`, `app/actions/quote-lock-order.test.ts` | `auditTx` mocks and lock order | F-041, F-048 |
| `app/admin/page.test.ts` | `dbAtomic` mock and `getGodModeData` failure propagation test | F-047, F-049 |
| `lib/auth.test.ts` | Unverified bootstrap email rejected | F-036 |

## Reports added (16)

- `R06_1_EXECUTIVE_ACCEPTANCE_REPORT.md`
- `R06_1_MASTER_FINDINGS_REGISTER.md`
- `R06_1_INDEPENDENT_VERIFICATION_REPORT.md`
- `R06_1_ROOT_CAUSE_AND_DEPENDENCY_GRAPH.md`
- `R06_1_DATABASE_AND_RESTORE_REPORT.md`
- `R06_1_AUTHORIZATION_AND_ADMIN_REPORT.md`
- `R06_1_BOOKING_UTR_AND_CONCURRENCY_REPORT.md`
- `R06_1_VENUE_CLAIMS_AND_LEADS_REPORT.md`
- `R06_1_CLOUDINARY_AND_MEDIA_REPORT.md`
- `R06_1_APPLICATION_SECURITY_REPORT.md`
- `R06_1_STRESS_AND_REGRESSION_TEST_REPORT.md`
- `R06_1_CI_DEPENDENCY_AND_RELEASE_REPORT.md`
- `R06_1_PRODUCTION_RUNTIME_EVIDENCE.md`
- `R06_1_OWNER_ACTIONS_AND_BLOCKERS.md`
- `R06_1_CHANGED_FILES_AND_TRACEABILITY.md`
- `R06_1_FINAL_ACCEPTANCE_MATRIX.md`

## Follow-up rollout plan (documentation only)

- `R06_1_PRODUCTION_ROLLOUT_AND_ROLLBACK_PLAN.md` (added after CI run `#1046`; describes the owner-approved rollout, pending `0007`–`0011` migrations, backup/restore rehearsal, rollback options, and post-deploy verification checklist; not executed).

## Unchanged / not modified

- `main` branch (`499880e`) unchanged.
- No production schema/data/RLS/grants/secrets/admin roles/Cloudinary assets/Vercel env changed.
- No merge, deploy, or production write performed.
- No PR created.
- R-06 historical reports/reports artifacts left intact; any historical inconsistencies (for example R-06 branch push status) are reconciled in this register rather than rewriting history.
