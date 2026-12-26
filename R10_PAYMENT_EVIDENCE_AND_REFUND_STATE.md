# R10 — Payment evidence and refund state

Date: 25 December 2026.
Scope: the guest-to-host UPI flow. Citiviser does not receive, store, escrow,
transfer, reverse or independently verify the money. That boundary is unchanged.
No gateway, wallet, settlement, paid UPI service or bank API was added. No
production migration or real transfer was run. Spend: ₹0.

## 1. The two facts that must never merge

| Fact | Evidence | Who can write it | What the app may say |
|---|---|---|---|
| The guest claims a transfer | `bookings.utr`, `utr_submitted_at`, `utr_ledger.utr` | The guest who owns the inquiry (`submitUTR`) | "UTR submitted — host checking transfer" |
| The host confirmed the money arrived | `bookings.utr_verified = true`, `utr_verified_at`, plus a `booking.confirm` audit row with `evidence: host_bank_statement` | Only the booking host (`confirmBooking` / `mcp_confirm_booking`), after ticking the statement attestation | "Payment confirmed by host" |
| The host owes money back | `refund_due_amount`, `refund_due_reason`, `refund_due_calculated_at` | The server calculation (guest cancel, host cancel, admin cancel) | "Refund due from host — not yet reported as sent" |
| The host says they sent it | `refund_reported_amount`, `refund_reported_at`, `refund_reported_by_uid`, `refund_reported_note` | Only the booking host (`hostReportRefund`) | "Refund reported by host" or "Partial refund reported by host" |

No screen, notification, email or AI tool prints "Refunded". The legacy
`refunded` status is read-only history and is displayed as a due or reported
refund, never as a completed one.

## 2. State model

### Payment evidence

| State | Condition | Customer-facing label |
|---|---|---|
| `awaiting_guest_payment` | `slot_locked`, no UTR | Awaiting guest payment |
| `utr_submitted` | `utr_submitted`, not verified, inside the 48h window and before the event | UTR submitted — host checking transfer |
| `host_verification_overdue` | `utr_submitted`, window ended or the event started in India | UTR submitted — host has not confirmed |
| `payment_confirmed_by_host` | `utr_verified = true`, active/confirmed/completed | Payment confirmed by host |
| `payment_confirmed_then_cancelled` | `utr_verified = true`, cancelled | Payment confirmed by host — booking cancelled |
| `payment_not_confirmed` | cancelled without host verification | Payment not confirmed by host |

`lib/paymentState.ts` derives these from stored rows only. `derivePaymentState`
is called by the UI; `utr_verified` has no guest or AI writer. The MCP
`confirm_booking` tool runs under the host's own authenticated token and the same
ownership check as the web action.

### Refund evidence

| State | Condition | Customer-facing label |
|---|---|---|
| `not_applicable` | no host-confirmed payment | No refund applies |
| `no_refund_due` | cancelled, verified, `refund_due_amount = 0` | No refund due under the policy |
| `refund_due` | `refund_due_amount > 0`, no report | Refund due from host — not yet reported as sent |
| `refund_reported_by_host` | `refund_reported_at` and amount present | Refund reported by host (or "Partial refund reported by host") |
| `legacy_admin_record` | status `refunded`, no host report, old `refund_amount` / `refunded_at` present | Unverified past admin refund note: the amount, the date, and "Citiviser could not verify this refund" |

A refund line appears only on a cancelled or legacy `refunded` booking. A live
or completed booking never prints one.

A report smaller than the due amount is marked partial. The due amount is not
overwritten. A report is refused when it is written by an administrator, a
different host, an unpaid booking, a zero-rupee amount, or above the confirmed
advance. The host panel offers the report only when a positive policy amount is
due (`canReportRefund`).

The optional host note is capped at 200 characters and is refused, not
truncated, when it looks like personal or payment data: an email address or UPI
ID, a link, a run of 9 or more digits (account, card, phone), an IFSC code, or a
word such as CVV, OTP, PIN, password, Aadhaar or account number
(`lib/refundNote.ts`). The check runs in the server action and again in the
repository; the database refuses a note longer than 200 characters.

## 3. UTR review and replay defence

- Shape: exactly 12 letters or digits, per the current product rule. The check is
  one function (`lib/utr.ts`) used by the web action.
- Canonical form: surrounding whitespace trimmed, letters uppercased. `abcd1234ef56`
  and `ABCD1234EF56` are one ledger key.
- Inner whitespace is rejected, not stripped: `ABCD 1234 5678` is a typing
  error, and silently joining it could produce a different valid reference.
- Obvious placeholders are refused: a single repeated character,
  `123456789012`, `098765432109`.
- Uniqueness: `utr_ledger.utr` is the primary key, global across every guest,
  venue and host. A trigger (`0019`) upper-cases and trims every direct SQL
  write, and `CHECK` constraints refuse a non-canonical value.
- Replay: submission locks the ledger row; a second claim of the same UTR is
  rejected. A rejected or expired booking burns the UTR as `rejected`; the row
  is never deleted and the reference cannot be reused.
- A submitted UTR is still only a claim. Nothing in this change treats it as
  proof of payment.

## 4. Money arithmetic review

| Item | Behaviour | Verified |
|---|---|---|
| Advance | `round(total × 20 / 100)` to the nearest rupee; single constant `PLATFORM_ADVANCE_PERCENTAGE = 20` | Unit and DB tests |
| Balance | `total − advance`; never recomputed from a hardcoded percentage elsewhere | Booking rows |
| Quote expiry | 48 hours; a stay quote also ends at check-in 00:00 IST | Existing tests |
| Refund tiers | 50% at ≥72h, 25% at ≥24h and <72h, 0% below 24h; nearest rupee | Exact-boundary tests |
| Stay start | 00:00 IST on the check-in date | Timezone tests |
| Event start | recorded `time_slot`, else 23:59 IST on the event date | Timezone tests |
| Fees | A stay quote total includes mandatory fees; the fee amount is copied to the booking | Stay tests |
| Taxes | The quote's `taxesIncluded` is now copied to `bookings.taxes_included`; the host dashboard shows it and tells the host to confirm when false | New column |

## 5. Who may cancel, and when

| Actor | Allowed states | Cut-off | Result |
|---|---|---|---|
| Guest | `slot_locked`, `utr_submitted`, `confirmed` | Before the event or stay starts (India time) | `cancelled`, `cancelled_by = guest`; refund due 50/25/0 of the advance if the host had confirmed, else 0 with reason `guest_cancel_unpaid` |
| Host | `utr_submitted` (reject) | Before the event starts; rejection re-opens the quote | `cancelled`, UTR burned, quote re-opened |
| Host | `confirmed` (cancel) | Before the event or stay starts | `cancelled`, full confirmed advance recorded as due |
| Admin | `slot_locked`, `utr_submitted`, `confirmed` | No self-service cut-off, reason required, audited | `cancelled`; full advance recorded as due when payment was verified |
| System sweep | `utr_submitted` | 48h or event start | `cancelled`, `cancelled_by = system` |

After the start only support can intervene. The guest sees no cancel button and
the server refuses the action with the dispute path.

## 6. Obligations now stated in the product

Host (Terms §6, host dashboard, help centre):

- Provide a UPI ID that belongs to you.
- Check each UTR against your own bank statement before confirming. The confirm button stays disabled until you tick "I checked my own bank statement and can see this transfer".
- Never confirm money you cannot see.
- On a host cancellation, return the whole confirmed advance.
- Report the exact amount after sending it; report partial amounts honestly.
- Do not enter bank credentials, card data or upload statements. The note field
  is limited to 200 characters and is for a short reference only (last 4 digits
  at most). A note that looks like personal data is refused.

Guest (Terms §4–5, tracker, help centre):

- A UTR submission is a claim, not proof.
- The balance is paid directly to the host on the host's quoted terms.
- Self-service cancellation closes when the event or stay starts.
- A refund due is not money sent; check your bank or UPI app.
- Dispute path: host first, then Citiviser support, then your bank or UPI
  provider. Citiviser cannot reverse or retrieve a transfer.

## 7. Implementation map

| Area | File |
|---|---|
| UTR rules | `lib/utr.ts`, `lib/utr.test.ts` |
| Payment/refund state and tiers | `lib/paymentState.ts`, `lib/paymentState.test.ts` |
| Refund note content rules | `lib/refundNote.ts`, `lib/refundNote.test.ts` |
| Guest request, confirm, cancel, host cancel, refund report | `app/actions/booking.ts`, `app/actions/booking-payment.test.ts`, `app/actions/booking-cancel.test.ts` |
| Host-side refund report (host-only) | `db/repo/bookings.ts` (`reportBookingRefund`) |
| Schema, constraints, AI cancel cutoff | `db/migrations/0022_payment_evidence_and_refund_state.sql`, `db/schema/leads.ts` |
| DB proof | `db/paymentEvidence.integration.test.ts`, `db/bookingLifecycle.integration.test.ts` |
| Guest UI | `app/guest/page.tsx`, `app/track/[leadId]/page.tsx` |
| Host UI | `app/host/bookings/page.tsx` |
| Admin UI (no refund write) | `app/admin/page.tsx` |
| Policy copy | `app/terms/page.tsx`, `app/help-center/HelpCenterClient.tsx`, `app/help-center/page.tsx` |
| Docs | `R08_BOOKING_STATE_MACHINE.md`, `docs/DATABASE.md`, `R09_STAY_INQUIRY_AND_BOOKING.md` |

Admin refund recording was removed. An administrator can no longer set
`refunded` or record a refund sent. The admin table now shows the due amount and
the host's report, if any.

### Legacy `refunded` / `refund_amount` readers

Every reader was checked after the change:

| Reader | Before | Now |
|---|---|---|
| Guest dashboard | Styled chip | `bookingStatusLabel` only; legacy rows read as cancelled with refund evidence |
| Host dashboard | Refund panel opened only on `cancelled` | Panel opens for `cancelled` or legacy `refunded`; copy derived from evidence |
| Admin table | Printed the raw status, e.g. `refunded` | Prints `bookingStatusLabel`; a due amount is never invented from `advance_amount` (shows "No refund due recorded" instead) |
| MCP `cancel_booking` result | `refundAmountINR` (reads like a completed refund) | `refundDueAmountINR`; the RPC no longer returns the old key |
| Types and schema | `refund_amount` / `refunded_at` still declared | Declared as deprecated legacy columns; no code reads them |
| Notifications, tracker, help centre, terms | — | Never claim a completed refund |

## 8. Evidence collected in this task

- `npm run db:bootstrap` + `npm run db:migrate` twice on a fresh disposable
  PostgreSQL: `23 applied, 0 already present`, then `0 applied, 23 already present`.
- `db/paymentEvidence.integration.test.ts` + `db/bookingLifecycle.integration.test.ts`:
  15/15 pass on real PostgreSQL (UTR canonicalization, case-variant replay, refund
  constraints, guest cancellation due without report, AI/API cutoff, host-only
  `utr_verified`, host report, partial report, missing report, duplicate report).
- Full suite with `DATABASE_URL` attached: 810/810 tests pass, 93 files.
- `tsc --noEmit`: exit 0.
- `npm run build`: exit 0.
- `npm run lint`: exit 0 (0 errors, 77 pre-existing warnings; the new and
  changed files add no error).

## 9. Unresolved questions (need a product, legal or payment review)

1. **UTR length.** The product assumes 12 letters or digits. Some bank reference
   numbers are longer. A future review must decide whether to widen the rule, and
   how to keep one global uniqueness key if formats differ by bank.
2. **Who owns a disputed transfer.** When a guest says they paid and the host
   says they did not receive it, the platform currently records both statements
   and points to the bank. There is no adjudication process, no SLA and no
   liability rule beyond the existing Terms cap.
3. **Host cancellation timing and penalties.** The app records a full refund due.
   It does not define a deadline, interest, or a penalty for a host who never
   returns the money.
4. **Partial refunds as final settlement.** A partial report leaves the due
   amount unchanged and no acceptance step exists. Decide whether the guest must
   accept a partial amount, or whether the rest stays owed indefinitely.
5. **Retention of refund notes.** Content that looks like personal or payment
   data is now refused and the note is capped at 200 characters, but a note that
   passes the check is still free text kept with the booking. Decide its
   retention period. Bank statements, screenshots and credentials are not
   accepted anywhere.
6. **Tax treatment.** The quote carries a tax-included flag only. GST treatment,
   invoices and the host's tax obligations are outside this change.
7. **Advance percentage.** 20% is a platform constant. A per-venue or seasonal
   advance needs a reviewed product decision and a schema column, not a silent
   client value.
8. **AI-initiated actions.** Host confirmation through the MCP tool is
   host-authenticated and ownership-checked, but an AI client acts for the host.
   Decide whether a distinctly labelled confirmation-source field is needed for
   disputes.
