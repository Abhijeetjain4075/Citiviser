# R-06.1 Booking, UTR and Concurrency Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Scope:** F-041, F-043, F-044, F-045, F-046, F-048, F-050, F-051.

## 1. Fixes implemented

### Lock ordering (F-041)
All booking mutation paths now acquire locks in one order:
`bookings row FOR UPDATE` → `utr_ledger rows FOR UPDATE` → `lead` (updated within same transaction).
- `updateBookingStatus`: booking → ledger → lead.
- `updateBookingAmount`: booking → ledger (now uses `.limit(1).for("update")`).
- `hardDeleteBooking`: booking → ledger → lead.
No path locks ledger before booking. This removes the lock inversion that could deadlock concurrent admin cancel/archive against guest/host actions.

### Admin state machine (F-043)
`lib/bookingStateMachine.ts` enforces:
- Admin may only cancel active bookings (`slot_locked`, `utr_submitted`, `confirmed`).
- Terminal states (`cancelled`, `rejected`, `completed`, or archived/deleted) cannot be reopened.
- Admin cannot confirm or otherwise overwrite status.
- Reason is mandatory.
- Non-admin host/guest flows keep their existing policy boundaries and still use the same lock order.

### Archive-first delete preserves payment evidence (F-044)
`hardDeleteBooking`:
- With any ledger row, terminal history, or verified payment evidence: archives booking (`deletedAt` set, status preserved, rejection reason recorded) and leaves `utr_ledger` untouched.
- Only a pristine `slot_locked` booking with no ledger evidence is physically deleted.
- Never rewrites payment status to fabricate a cancellation.
- Admin list excludes soft-deleted/archived rows.

### Lead reconciliation (F-045)
Within the same transaction:
- Booking archive sets linked lead to `archived`.
- Pristine booking delete sets linked lead to `quoted` when linked.
- Venue archive no longer cascades leads away (see venue report).

### Amount edit guard (F-046)
`updateBookingAmount`:
- Only allowed when booking is pristine `slot_locked` with no UTR and no ledger evidence.
- Validates amount as positive number ≤ 1e9 with at most 2 decimal places.
- Recalculates advance and balance consistently inside the transaction.
- Locks booking then ledger; writes before/after fields and reason via `auditTx`.

### Audit in transaction (F-048)
Booking/quote actions use `auditTx(tx, ...)` inside `dbAtomic`; audit failure rolls back the business mutation.

### UTR legacy and multi-night scope (F-050, F-051)
- `updateBookingUTR` marked deprecated; repository search confirms zero callers; current flows use `utr_ledger`.
- `checkoutDate` exists in schema but no flow supports multi-night stays. No fake support was added; documented as product gap (F-051).

## 2. Automated evidence

| Test file | Result | Coverage |
|---|---|---|
| `db/repo/bookings.admin.test.ts` | 8/8 pass | admin cancel rules, terminal safeguards, missing reason, ledger preservation, amount guards/validation, audit actor/before-after, lock order |
| `db/repo/bookings.delete.test.ts` | 5/5 pass | archive with ledger/terminal, pristine delete, lead reconcile, status/ledger untouched |
| `app/actions/booking-lock-order.test.ts` | pass | transaction and lock order with `auditTx` mocks |
| `app/actions/quote-lock-order.test.ts` | pass | same |
| `db/concurrency.integration.test.ts` | 4/4 pass on real PG19 | 8 archive/cancel race rounds without deadlock; amount-edit serialization with 2 audit rows; unique slot index; venue/lead archive |
| Full suite | 493 passed, 11 skipped | no regression |

## 3. Real PostgreSQL observations

- Concurrent admin archive vs admin cancel: no SQLSTATE `40P01`; final booking archived (`deleted_at` not null), status `utr_submitted` (archive won, ledger `held`) or `cancelled` (cancel won, ledger `rejected`), lead `archived` or `cancelled`.
- Concurrent amount edits: both resolve; final total is one of the submitted values; exactly two audit rows exist; no lost update or lock error.
- Concurrent active-slot inserts: one succeeds, one `23505`.

## 4. Limits

- The DB experiments ran on PostgreSQL 19.0 beta, not PG16/17. CI job added to repeat the concurrency test on PG16.
- No live booking/UTR path was exercised on production; production mutations are prohibited. Real payment/email notifications were not tested.
- Multi-night stays remain unsupported.

## 5. Verdict

F-041, F-043, F-044, F-045, F-046, F-048, F-050 are closed on the corrective branch with unit and DB evidence. F-051 is open product scope.
