# R-06.1 Master Findings Register

**Date:** 2026-12-16
**Branch:** `r06.1-corrective-2026-12-16`
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Base:** `44dd23f` (R-06 branch), `main` at `499880e`
**Sources:** R-06 register (`R06_MASTER_FINDINGS_REGISTER.md`), R-06 reports, source inspection, local unit/coverage/lint/type/build/audit runs, real PostgreSQL 19.0 experiments, read-only production HTTP checks, GitHub/Vercel/Supabase/Cloudinary read-only tooling.

## Summary of R-06.1 dispositions (F-041 to F-052)

| ID | Severity | Category | Disposition | Residual / dependency |
|---|---|---|---|---|
| F-041 | P1 | Booking concurrency / deadlock | **Closed on branch (unit + real PG)** | Verified on PG19; CI PG16 step added |
| F-042 | P1 | Venue delete / lead loss | **Closed on branch (unit + real PG)** | Verified archive preserves lead |
| F-043 | P1 | Admin booking state machine | **Closed on branch (unit)** | Admin limited to cancel active |
| F-044 | P1 | Payment ledger rewrite on delete | **Closed on branch (unit + real PG)** | Archive no longer rewrites ledger |
| F-045 | P2 | Stale lead status | **Closed on branch (unit + real PG)** | Reconciled in transaction |
| F-046 | P1 | Unrestricted amount edits | **Closed on branch (unit + real PG)** | Pristine pre-payment only |
| F-047 | P1 | Admin venue trust bypass | **Closed on branch (unit)** | Seed unclaimed; publish/verify gated |
| F-048 | P1 | Audit failure swallowed / split connection | **Closed on branch (unit + real PG)** | Financial paths use `auditTx` |
| F-049 | P2 | Admin error masked as empty | **Closed on branch (unit)** | Throws with correlation ID |
| F-050 | P2 | Legacy UTR update path | **Closed on branch (inspection)** | Deprecated, zero callers |
| F-051 | P2 | `checkoutDate` unused | **Open (product scope)** | Multi-night not implemented; documented |
| F-052 | P1 | `css-what` override consumer risk | **Closed on branch (unit)** | Cheerio compatibility tests pass |

## Register F-041 to F-052 (evidence)

| ID | Affected files / functions | Root cause | Corrective change | Evidence | Status |
|---|---|---|---|---|---|
| F-041 | `db/repo/bookings.ts` (`updateBookingStatus`, `updateBookingAmount`, `hardDeleteBooking`) | Different update paths locked ledger before booking, allowing lock inversion under concurrent admin/cancel/delete. | All paths lock `bookings` row first, then ledger row(s), then lead (via transaction ordering); no ledger-before-booking lock remains. | Unit tests `bookings.admin.test.ts`, `bookings.delete.test.ts`; real PG test 8 rounds archive-vs-cancel, no `40P01`; CI concurrency step. | **Closed on branch.** |
| F-042 | `db/repo/venues.ts::hardDeleteVenue`, `app/admin/page.tsx` | Venue delete physically removed venue; `leads.venue_id ON DELETE CASCADE` destroyed lead history. | Transaction locks venue; if any lead/booking/review exists, archive (`status='deleted'`, `deletedAt`, `verified=false`); only pristine venue is physically deleted; transactional audit. | `venues.delete.test.ts`; real PG test confirms venue archived and lead row preserved. | **Closed on branch.** |
| F-043 | `lib/bookingStateMachine.ts`, `db/repo/bookings.ts::updateBookingStatus` | Admin could set arbitrary status (e.g. confirm unpaid bookings, reopen terminals) without reason. | Policy module: admin may only cancel an active (`slot_locked`/`utr_submitted`/`confirmed`) booking; terminal statuses cannot reopen; reason required; host/guest flows keep their own transitions; ledger burned for unverified UTR on cancel; transactional audit. | `bookings.admin.test.ts` 8 tests; real PG cancel/archive race. | **Closed on branch.** |
| F-044 | `db/repo/bookings.ts::hardDeleteBooking` | Hard delete rewrote `utr_ledger.status='rejected'` and booking status, destroying payment evidence. | With any ledger row or terminal/verified state, archive booking (`deletedAt`, rejection reason) without rewriting status or ledger; only pristine `slot_locked` without ledger is physically deleted; auditTx. | `bookings.delete.test.ts`; real PG race accepts ledger `held` (archive) or `rejected` (cancel), never deleted. | **Closed on branch.** |
| F-045 | `db/repo/bookings.ts`, `db/repo/venues.ts` | Deleting/archiving venue or booking left related lead in stale `pending_utr`/quoted state. | Lead status reconciled inside same transaction: booking archive sets lead `archived`; pristine booking delete sets lead `quoted` if linked; venue archive keeps leads untouched and valid. | `bookings.delete.test.ts`; real PG race lead ends `cancelled` or `archived`. | **Closed on branch.** |
| F-046 | `db/repo/bookings.ts::updateBookingAmount`, `app/admin/page.tsx` | Any booking amount could be changed at any time (including after payment) with no bounds. | Allowed only for pristine `slot_locked` booking with no UTR/ledger evidence; integer/2-decimal validation, >0 and ≤1e9; recalculates advance/balance; locks booking→ledger; auditTx with before/after and reason. | `bookings.admin.test.ts`; real PG two concurrent edits serialize, one final amount, 2 audit rows. | **Closed on branch.** |
| F-047 | `app/actions/venue.ts`, `app/actions/admin.ts`, `db/repo/venues.ts`, `app/admin/page.tsx` | Admin-created venues were owned by admin and published; publish auto-set `verified=true`, bypassing genuine-owner trust. | Admin/quick-add venues are `unclaimed`, `ownerUid=null`, `verified=false`; publish requires real non-admin `ownerUid`; verify requires reason ≥8 chars and does not fake ownership; `updateVenueStatus` transactional with auditTx. | Venue action tests and `app/admin/page.test.ts`; type/lint/test pass. | **Closed on branch.** |
| F-048 | `lib/audit.ts`, `app/actions/booking.ts`, `app/actions/venue.ts`, `app/actions/admin.ts`, `app/admin/page.tsx` | `audit()` swallowed write failures and used a separate connection outside the transaction, so state could commit without audit evidence. | Added `auditTx(tx, entry)` using the transaction handle and throwing on failure; all financial/admin mutations use it; best-effort `audit()` retained for non-critical telemetry. | Lock-order tests updated; real PG amount race asserts 2 `booking.admin.amount` audit rows; full test suite. | **Closed on branch for financial/admin paths.** Best-effort `audit()` still exists for non-financial events. |
| F-049 | `app/admin/page.tsx::getGodModeData` | Catch block returned empty arrays, hiding database outage as an empty admin dashboard. | Logs correlation ID and rethrows; admin page shows error instead of false empty state. | `app/admin/page.test.ts` includes failure-path test. | **Closed on branch.** |
| F-050 | `db/repo/bookings.ts::updateBookingUTR` | Legacy function updates `bookings.utr`; current flows use `utr_ledger`; unused code could confuse future callers. | Marked deprecated with documentation; confirmed zero callers; current booking submission uses ledger path. | Repository search; `utr-canonical.test.ts` passes. | **Closed on branch (no caller).** |
| F-051 | Booking/quote flows, schemas (`checkoutDate`) | `checkoutDate` exists but no flow calculates or enforces multi-night stays; admin amount edits previously ignored it. | No fake multi-night implementation added. Documented as product-functional gap; current single-date/slot model remains. | Search of `checkoutDate`; flow inspection. | **Open — product scope.** |
| F-052 | `package.json` overrides `css-what@8.1.0`, test `lib/cssWhatCompatibility.test.ts` | Security override could break Cheerio selector parsing at runtime. | Added consumer tests: installed version is 8.1.0; tag/id/class/attribute/combinators; attribute operators/pseudo-classes; malformed selectors throw; empty selector matches none. | `lib/cssWhatCompatibility.test.ts` 7/7 pass; audits exit 0. | **Closed on branch.** |

## R-06 legacy findings F-001 to F-040 status carried forward

| IDs | Carried status | R-06.1 note |
|---|---|---|
| F-001–F-011, F-014, F-016–F-019 | Closed | No regression observed; local checks pass on corrective branch. |
| F-012 | Partial | Admin MIME/size cap remains; signed Cloudinary preset still owner action. |
| F-013 | Partial / residual | Server Actions same-origin + SameSite cookies; no new Origin middleware. |
| F-015 | Open (product residual) | CSP `'unsafe-inline'` for scripts remains. |
| F-020 | Open (P3 maintainability) | API response consistency unchanged. |
| F-021 | Open (owner action) | Cloudinary preset `citiviser_uploads` verified unsigned; jpg/jpeg/png/webp/avif. |
| F-022–F-024 | Open (owner actions) | Supabase Auth settings, DB TLS, network restrictions unverified/unchanged. |
| F-025 | Open (owner/DBA) | Production schema still `0007`–`0011` pending; not re-measured live (no prod credential). |
| F-026 | Open (owner approval) | Backups empty, PITR off; no restore possible. |
| F-027 | Partial / owner-blocked | Production grants/RLS unchanged; migration `0010` pending. |
| F-028 | Verification Gap | No authenticated owner session on production; anonymous `/admin` 307 and admin-status 401 observed again. |
| F-029 | Partial | Production still serves placeholder journal covers; 121 covers still missing genuine art. |
| F-030 | Closed on branch | Local audits exit 0; branch CI run `#1046` at `fb8bb9c` passed validate/audit gates, migration contracts, schema replay with concurrency, and E2E. |
| F-031 | Reclassified/superseded by F-044 | R-06 soft-delete ledger rewrite replaced by archive-preserving behavior; branch unit + real PG tests pass. |
| F-032–F-035 | Closed on branch | Preserved; admin tests updated and passing. |
| F-036 | Partial / owner-blocked | Verified email claim now required for bootstrap; hard-coded fallback and legacy aliases remain until owner confirms env/policy. |
| F-037 | Closed on branch for CI matrix | Local PG19 schema + concurrency tests passed; CI run `#1046` passed PG16/17 migration contracts, PG16 schema replay + concurrency tests, and PG16 browser E2E. Local PG16/17 binary still absent. |
| F-038 | Open (data/product owner) | Production `/api/venues?limit=1` empty; sitemap 131 URLs, 0 venue detail confirmed again. |
| F-039 | Open (owner action) | `main` remains unprotected. |
| F-040 | Verification Gap | Runtime log sample still insufficient for historical error groups. |

## Counts (F-001 to F-052)

- R-06 carried: 40 findings (21 closed, 6 partial, 13 open per R-06 register).
- R-06.1 additions: 12 findings (F-041 to F-052): 10 closed on branch, 1 closed on branch/no-caller (F-050), 1 open product scope (F-051).
- F-031 reclassified as superseded by F-044 (archive-preserving behavior); F-036 improved to partial (verified-email requirement added, owner policy pending); F-037 partially closed by local PG19 evidence.
- External/owner blockers are unchanged and are not counted as engineering closures.
