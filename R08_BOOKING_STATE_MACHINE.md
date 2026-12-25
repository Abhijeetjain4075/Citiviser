# R08 — Quote-led booking state machine, retry contract and lifecycle

Date: 2026-12-24

Scope: the lead → quote → payment-proof → host-verification journey, including
cancellation, completion, refund and expiry. The platform still takes **0%
commission**. The guest pays the host by UPI. Citiviser never holds funds and
never confirms a transfer from a bank API. Only a host can mark
`bookings.utr_verified = true` after checking the host's own bank statement.

## 1. Records

| Record | Table | Meaning |
|---|---|---|
| Inquiry | `leads` | Guest request before any payment proof exists. Carries the host quote, its expiry and the inquiry retry key. |
| Booking | `bookings` | Payment-proof record created when the guest submits a UTR. Stores the price snapshot, host UPI destination, event date, proof state and lifecycle facts. |
| Bank-reference lock | `utr_ledger` | One row per canonical UTR. Never deleted. Prevents the same bank reference from being used on another booking. |
| Verified transfer | no separate table | `bookings.utr_verified` plus `utr_verified_at`. A host attestation, not a platform-verified payment. |

A lead is not a booking. A booking is not a paid transfer. A submitted UTR is a
claim, not payment confirmation.

## 2. States and transitions

### 2.1 Lead

```text
new ──submitQuote──▶ quoted ──submitUTR──▶ pending_utr ──confirmBooking──▶ accepted
 │                     │                        │
 │                     │                        ├─hostRejectBooking──▶ quoted (fresh 48h window)
 │                     │                        ├─cancelBooking──────▶ rejected
 │                     │                        ├─admin cancel───────▶ cancelled
 │                     │                        └─verification timeout ▶ expired
 │                     └─submitUTR (expired) / sweep ─▶ expired
 └─pinged can also be quoted
```

| From | To | Actor | Preconditions | Idempotency | Timestamps / side effects |
|---|---|---|---|---|---|
| `new`, `pinged` | `quoted` | Verified host who owns the live venue | Venue is published, has an owner, and the caller is that owner; lead is `new` or `pinged`; amount is ₹500–₹1,00,00,000 | Same amount, note and time slot on a `quoted` lead returns success without extending expiry | Sets `host_quote`, `host_quote_amount`, `time_slot`, `expires_at = now + 48h`, `read_by_host = true`, `updated_at`; writes `lead.quote` audit row |
| `quoted` | `pending_utr` | Authenticated guest who owns the lead | Lead is not expired; event date is at least 24h away in India time; venue is published, owned and has a UPI ID; no active booking for the venue/date; UTR is canonical and unused | Same guest + lead + UTR on a `pending_utr` / `accepted` / `paid` lead returns success with no new writes or notifications | Creates `bookings` row in `utr_submitted`, sets `utr_submitted_at`; inserts `utr_ledger` row in `held`; writes `booking.utr_submit` audit row |
| `quoted` | `expired` | Guest payment attempt or daily sweep | `expires_at` is missing or in the past | Repeated expired attempt is stable | Updates lead status to `expired` and commits that state |
| `pending_utr` | `accepted` | Verified host, live venue owner | Booking is `utr_submitted`; live venue owner equals booking owner; host checked their own bank statement | Already `confirmed` + `utr_verified` returns success without a second audit/notification | Sets booking `confirmed`, `utr_verified = true`, `utr_verified_at`; lead `accepted`; writes `booking.confirm` audit row with `evidence: host_bank_statement`. No guest or AI path can set `utr_verified`. |
| `pending_utr` | `quoted` | Verified host, live venue owner | Booking is `utr_submitted`; reason is supplied | Same reason on a booking cancelled by that host returns success | Sets booking `cancelled`, `cancelled_by = 'host'`, stores `utr_rejected_reason`; burns ledger row to `rejected`; lead returns to `quoted` with `expires_at = now + 48h`; writes `booking.reject` audit row |
| `pending_utr` | `rejected` | Guest who owns the booking | Booking is not terminal; event or stay has not started (India time); guest supplies an idempotency key | Same key returns the original refund-due result without a second write, audit or notification | Sets booking `cancelled`, `cancelled_by = 'guest'`, stores `cancel_idempotency_key`, the policy calculation in `refund_due_amount` / `refund_due_reason` (never `refund_amount` and never a "sent" claim); burns held ledger row to `rejected`; lead `rejected`; writes `booking.cancel` audit row |
| `pending_utr` | `expired` | Daily expiry sweep | The UTR verification window ended or the event date started in India time | A second sweep finds no `utr_submitted` row and does nothing | Cancels the booking with `cancelled_by = 'system'`, burns the ledger row, marks the lead `expired`, writes `booking.expire` audit row, notifies both parties |
| `accepted` | `rejected` | Guest who owns the booking | Booking is `confirmed`; guest cancels before the event or stay starts | Same as guest cancellation above | Cancels booking; leaves the held ledger row as payment evidence; records 50% / 25% / 0% of the advance as `refund_due_amount`, which is owed and not sent; writes audit |
| `pending_utr` / `accepted` | `cancelled` | Administrator | Booking is active; admin may only cancel here | No idempotent replay for admin cancellation | Cancels booking; burns unverified ledger; records the full confirmed advance as `refund_due_amount` when payment was verified (never a sent refund); lead `cancelled` only when no other active booking remains; writes `booking.admin.status` audit row |

Terminal lead states: `rejected`, `expired`, `archived`, `cancelled`, `paid`.
`accepted` is not terminal. `paid` and `pinged` have no production writer.

### 2.2 Booking

```text
slot_locked ──admin cancel──▶ cancelled
utr_submitted ──host confirm──▶ confirmed ──guest cancel (before start)──▶ cancelled + refund due
confirmed ──host cancel (before start)──▶ cancelled + full advance due
utr_submitted ──host reject / guest cancel / admin cancel / sweep──▶ cancelled
confirmed ──guest/admin complete (after event)──▶ completed
cancelled ──host reports refund sent──▶ cancelled (refund_reported_* set; status unchanged)
```

`refunded` remains an enum value for legacy rows only. New code never writes
it. "Refund due" (a policy calculation) and "refund reported by host" (the
host's statement) are separate facts; neither proves money moved.

| From | To | Actor | Preconditions | Idempotency | Timestamps / side effects |
|---|---|---|---|---|---|
| `slot_locked` | `cancelled` | Administrator | Legacy direct-booking state | No | Audit row; unverified ledger burned if present |
| `utr_submitted` | `confirmed` | Verified host who owns the live venue | Host checked the bank statement; live `venues.owner_uid` still equals `bookings.owner_uid` | Repeated confirmation returns success without another write or notification | `utr_verified_at`, `updated_at`; lead `accepted`; audit |
| `utr_submitted` | `cancelled` | Host, guest, administrator or system sweep | Host must be the live owner and supply a reason; guest must own the booking and supply an idempotency key; admin must supply a reason; the sweep applies the verification window | Host retry with the same reason, guest retry with the same key | `cancelled_by` records the actor; unverified ledger burned; lead `quoted` (host), `rejected` (guest), `cancelled` (admin) or `expired` (sweep) |
| `confirmed` | `cancelled` | Guest (before start), host (before start) or administrator | Booking is not terminal; self-service actors must act before the event or stay starts | Guest retry with the same key; host retry with the same reason | Ledger stays `held` as payment evidence; guest cancel records 50% / 25% / 0% due, host cancel records the full advance due; audit |
| `confirmed` | `completed` | Guest who owns the booking, or administrator | Host verified the payment; the event ended (23:59 IST on the event date, or the recorded slot time) | Repeated call returns success without a second write or audit | `completed_at`, `updated_at`; audit `booking.complete`; frees the date |
| `cancelled` | `cancelled` (refund reported) | Booking host only | Host verified the payment; host states they sent money back; amount is 0…advance; short note optional | Same amount and note returns success without a second write or audit | `refund_reported_amount`, `refund_reported_at`, `refund_reported_by_uid`, `refund_reported_note`; audit `booking.refund_reported`. A partial amount is allowed. Administrators cannot write this. Citiviser never moves or verifies the money. |

`bookings.status` has no `pending_utr`; `pending_utr` is a lead state only.

## 3. Idempotency and retry contract

| Operation | Natural idempotency key | Duplicate retry behaviour |
|---|---|---|
| `submitLead` | Client `idempotencyKey` (8–100 chars) | Returns the original inquiry when the key, venue and inquirer match; never notifies the host twice. No key means no replay protection. |
| `submitQuote` | Lead ID + host + amount + note + time slot | Returns `{ success: true }` without changing expiry, audit or notification |
| `submitUTR` | Lead ID + guest UID + canonical UTR | Returns `{ success: true }`; no second booking, ledger row, audit row or notification |
| `confirmBooking` | Booking ID + host + `utr_verified = true` | Returns `{ success: true }` without a second update or notification |
| `hostRejectBooking` | Booking ID + host + same reason + `cancelled_by = 'host'` | Returns `{ success: true }` without a second update or notification |
| `cancelBooking` | Booking ID + guest + `idempotencyKey` | Returns the original `refundDueAmount` / `refundDueReason` / `paymentVerified` result, no second audit or notification |
| `completeBooking` | Booking ID + `completed` | Returns `{ success: true }` without a second write or audit |
| `hostReportRefund` | Booking ID + host + same amount + same note | Returns success without a second write or audit; the booking stays `cancelled` |
| Admin cancellation | None | A second call is rejected. This is intentional: it is not a client retry path. |

A guest cancellation without a key is rejected before any database work, so a
client cannot silently lose replay protection.

## 4. Lock order

Every workflow that touches the booking graph uses this parent-first order:

```text
venues → leads → bookings → utr_ledger
```

- `submitLead`: locks `venues`, then inserts the lead.
- `submitQuote`: locks `venues` → `leads`.
- `submitUTR`: reads the lead's `venue_id` without a lock, locks `venues` → `leads`, then checks the date conflict and locks/read-checks `utr_ledger` before inserting.
- `confirmBooking`, `hostRejectBooking`, `hostCancelBooking`, `cancelBooking`, `hostReportRefund`, `completeBooking`, admin status/amount/reassign and archive/delete: read parent pointers without a lock, then lock `venues` → `leads` → `bookings` → `utr_ledger`.
- The expiry sweep processes one row per transaction and uses the same order: lock `venues` → `leads`, then `bookings`, then `utr_ledger`.
- The venue lock serialises a claim or ownership change against inquiry creation, quote submission and payment submission.
- The lead lock serialises two payment attempts for the same inquiry and a quote change against payment.
- The ledger primary key serialises two attempts with the same UTR.
- The booking row lock serialises host confirm, host reject, guest cancel, completion, refund and admin changes.

A lock is always taken in the order above. No path takes a child lock before its
parent. The sweep never waits for a venue after taking a lead, so it cannot form
a cycle with `submitUTR`.

## 5. Database constraints

Migration `db/migrations/0019_booking_retry_and_utr_normalization.sql`:

1. `bookings_active_date_unique` on `(venue_id, event_date)` where
   `status IN ('slot_locked', 'utr_submitted', 'confirmed') AND deleted_at IS NULL`.
   Replaces `bookings_active_slot_unique`, which included `time_slot` and let a
   different slot bypass the one-booking-per-date rule.
2. `bookings_active_lead_unique` on `(lead_id)` with the same predicate. One
   inquiry can have at most one active booking.
3. `utr_ledger` primary key on `utr` remains the global replay lock.
4. A `BEFORE INSERT OR UPDATE OF utr` trigger on `utr_ledger` and `bookings`
   normalises every value with `upper(btrim(utr))`.
5. `CHECK` constraints require stored UTRs to already equal `upper(btrim(utr))`.
6. A preflight raises a clear error before the migration changes anything if
   existing rows would collapse to one canonical UTR or one active booking.

Migration `db/migrations/0020_booking_lifecycle_completion.sql`:

7. `bookings.cancelled_by` is restricted to `host`, `guest`, `admin`, `system`.
8. `bookings.cancel_idempotency_key` and `leads.idempotency_key` are trimmed to
   8–100 characters, and `leads.idempotency_key_unique` prevents two inquiries
   from sharing one retry key.
9. `completed_at` is required when the status is `completed`; legacy
   `refunded_at` and `refund_amount` are required for the legacy `refunded`
   status only.
10. `bookings_unverified_sweep_idx` supports the verification-timeout scan.

Migration `db/migrations/0022_payment_evidence_and_refund_state.sql`:

11. `refund_due_amount` is 0…advance and `refund_due_reason` is a fixed policy
    reason. It is a calculation, not a refund sent.
12. `refund_reported_amount` needs `refund_reported_at`, is 0…advance, and is
    allowed only on a cancelled (or legacy refunded) booking. The note is at
    most 200 characters, and a note that looks like personal or payment data
    (email, UPI ID, link, 9+ digit run, IFSC, secret word) is refused, not
    truncated (`lib/refundNote.ts`). No bank credentials or screenshots are
    stored.
13. `mcp_cancel_booking` writes the due amount and refuses a cancellation after
    the event or stay starts.

Neither migration was applied to production. Apply them only after the
preflight queries return no rows.

## 6. Expiry clocks

| Clock | Window | Enforced by | Effect |
|---|---|---|---|
| Quote expiry | 48h from the quote | `submitUTR` (exact, every attempt) and the daily sweep | The lead becomes `expired`; payment is refused |
| UTR verification | 48h from submission, or the start of the event date in India time, whichever comes first | The daily sweep | The booking becomes `cancelled` with `cancelled_by = 'system'`; the ledger row becomes `rejected`; the lead becomes `expired`; the venue date is released; both parties are notified |

The sweep runs inside the existing daily maintenance cron
(`/api/cron/retention`, `CRON_SECRET`-protected). A date can stay blocked for at
most one extra day if the host misses the window; payment submission itself is
still gated to the minute.

## 7. Tests

Unit tests (no database):
- `app/actions/booking-lock-order.test.ts` — lock order, duplicate UTR retry, a
  different UTR on the same lead.
- `app/actions/quote-lock-order.test.ts` — duplicate quote retry, changed quote
  refusal.
- `app/actions/booking-confirm.test.ts` — duplicate confirmation, ownership
  change refusal, identical rejection retry, guest-cancellation text is not a
  host retry, rejection re-opens the quote with a fresh 48h window.
- `app/actions/booking-cancel.test.ts` — guest cancellation replay, different
  key refusal, host cancellation is not a guest replay, key required, refund
  due recorded without a sent claim, no-advance cancellation, started-event
  refusal.
- `app/actions/booking-payment.test.ts` — forged and reused UTR, case/space
  canonicalization, guest cannot confirm or report a refund, host cannot
  confirm another host's booking, partial refund report, host cancellation and
  its cutoff.
- `lib/paymentState.test.ts` — payment/refund evidence states, refund tiers at
  exact boundaries, IST start-of-stay and 23:59 event cutoffs, partial report.
- `lib/utr.test.ts` — UTR shape, canonical form, inner-space and placeholder
  rejection.
- `lib/bookingPolicy.test.ts` — quote/verification clocks and IST boundary.

Real PostgreSQL tests:
- `db/schema.integration.test.ts` — date-level uniqueness, UTR normalization and
  replay, cancelled slot reuse, foreign keys, role grants.
- `db/concurrency.integration.test.ts` — admin archive vs cancel, venue archive,
  concurrent slot inserts, concurrent amount edits.
- `db/bookingRace.integration.test.ts` — 20-iteration same-venue/date race,
  20-iteration same-UTR race with case/space differences, duplicate checkout
  retry, expired quote, unpublished venue, rollback, competing host decisions,
  venue ownership vs inquiry creation, ownership change before confirmation.
- `db/bookingLifecycle.integration.test.ts` — completion, host refund report,
  refund due without a report, partial report, owner reassignment, inquiry
  idempotency and their refusals.
- `db/paymentEvidence.integration.test.ts` — UTR canonicalization and replay,
  refund evidence constraints, guest-cancel cutoff and host-only
  `utr_verified`.
- `db/bookingExpiry.integration.test.ts` — quote expiry, verification timeout,
  UTR burn, event-date rule, fresh rows untouched, 10-iteration concurrent sweep
  race.

CI: the `schema-replay` job runs the full migration replay and every database
test above on PostgreSQL **16 and 17**.

### 7.1 Race iteration results

```text
same-venue-date race: 20 iterations, outcomes=1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1,1/1/1
same-UTR race: 20 iterations, outcomes=1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1,1/1
expiry sweep race: 10 iterations, outcomes=1/cancelled,1/cancelled,1/cancelled,1/cancelled,1/cancelled,1/cancelled,1/cancelled,1/cancelled,1/cancelled,1/cancelled
```

Each value is `accepted bookings / ledger rows` for the first two lines, and
`expiry audit rows / booking status` for the sweep race. Every iteration had
exactly one committed decision.

## 8. Exact commands and output

The run below used a disposable local database, not production.

Environment:

```text
Node v24.22.1
Vitest 5.0.5
Linux x86_64
Embedded PostgreSQL 19.0 (disposable, port 55432)
```

```text
$ npx tsc --noEmit
TSC_EXIT=0

$ npx vitest run
Test Files  82 passed | 5 skipped (87)
     Tests  680 passed | 34 skipped (714)
VITEST_EXIT=0

$ npx vitest run --coverage
All files | 54.03 statements | 53.78 branches | 49.6 functions | 55.67 lines
COV_EXIT=0

$ npm run build
BUILD_EXIT=0

$ npm run lint
✖ 76 problems (0 errors, 76 warnings)
LINT_EXIT=0
```

Migration replay on a fresh database:

```text
$ npm run db:migrate
→ 21 migration(s) in ./db/migrations
✓ Migrations applied: 21 applied, 0 already present.

$ npm run db:migrate
✓ Migrations applied: 0 applied, 21 already present.

applied_migrations 21
new_indexes bookings_active_date_unique,bookings_active_lead_unique,bookings_unverified_sweep_idx,leads_idempotency_key_unique
```

Database-backed tests on the replayed schema:

```text
$ npx vitest run db/schema.integration.test.ts db/bookingLifecycle.integration.test.ts \
    db/bookingExpiry.integration.test.ts db/bookingRace.integration.test.ts \
    db/concurrency.integration.test.ts
Test Files  5 passed (5)
     Tests  34 passed (34)
DB_TESTS_EXIT=0
```

## 9. Remaining limits

1. **One active booking per venue and date.** `time_slot` is not a capacity
   unit. A venue that can host two separate events on one date needs a real
   inventory model first.
2. **UTR verification is a host statement.** The platform does not call a bank
   or payment gateway.
3. **Refunds are off-platform.** Citiviser calculates a due amount and can
   relay the host's report that they sent it. It cannot send, reverse or verify
   the money, and it never labels a booking "Refunded".
4. **The daily sweep is coarse.** Expiry is exact at payment time; the sweep
   reconciles at most one day later.
5. **Ownership changes need an explicit admin decision.** `reassignBookingOwner`
   copies the live owner and UPI destination onto the booking, with a reason and
   an audit row. It does not decide which bank account holds the money.
6. **Administrators cannot reopen a terminal booking.** Cancel and complete are
   the only admin state powers over bookings. Only the host can report a refund;
   an administrator cannot mark money as returned.
