# R09 — Stay inquiry and booking workflow

Scope: make check-in/check-out stays a first-class product without pretending
Citiviser has live availability. Branch: `fix/prompt-06-clean-main-2026-12-21`.
No production migration, no live payment, no live inventory lock. Spend ₹0.

## 1. What the branch actually contained

The earlier finding was that a feature branch added a checkout-date migration.
Checked before relying on it:

- `966542d` and `dc7368b` added `db/migrations/0012_stay_checkout_date.sql` and
  `lib/leadService.ts` validation. That branch (`feat/mobile-api-bff-2026-12-10`)
  was never merged, and this branch's `0012` is `0012_mcp_rate_limit_and_actions`.
- On this branch, `bookings.checkout_date` exists (from `0000`/`0005`) but no
  application code writes it. `leads` has **no** checkout column at all.
- `lib/leadService.ts` does not exist on this branch; `app/actions/leads.ts` is
  the live inquiry path.

So the "stay checkout migration" did not exist in the current database. This
task adds it as a forward migration, `0021`, reviewed against the real schema.

## 2. Data-model decision

A stay is not an event plus a second date. The model is explicit:

| Table | Event | Stay |
| --- | --- | --- |
| `leads.date_mode` | `'event'` (default) | `'stay'` |
| `leads.event_date` | the event day | equals check-in (range start for legacy readers) |
| `leads.stay_check_in` / `stay_check_out` / `stay_nights` | NULL | required; `[check-in, check-out)` |
| `leads.quote_unit` | `event` (backfilled) | `night` |
| `leads.quote_nights` / `quote_nightly_rate` / `quote_fees` | NULL / 0 | set and checked |
| `bookings.checkout_date`, `nights`, `nightly_rate`, `fees_amount` | NULL / 0 | set and checked |

Why keep `event_date` non-null instead of renaming it:

- It is the range start every existing reader already uses (guest page, track
  page, admin, MCP projection, exports). A CHECK forces
  `stay_check_in = event_date`, so the two can never disagree.
- `date_mode` is the classification. Legacy rows default to `event`, so they are
  readable and can never be misread as stays.
- The feature branch's `leads.checkout_date` name was rejected: it says nothing
  about check-in or nights and invites the same single-date overload.

Quote units are never inferred. A stay must be quoted per night, and the
database enforces `host_quote_amount = round(nightly_rate × nights, 2) + fees`
on stored values. Taxes are included only when the host sets
`quote_taxes_included`; otherwise the quote says excluded or unknown, with an
optional host note.

## 3. Migration — `0021_stay_date_range_and_quote_terms.sql`

Idempotent, forward-only. Summary:

1. `leads`: `date_mode` (default `event`), `stay_check_in`, `stay_check_out`,
   `stay_nights`, `quote_unit`, `quote_nights`, `quote_nightly_rate`,
   `quote_fees`, `quote_taxes_included`, `quote_taxes_note`.
2. Backfill: every legacy quote with an amount gets `quote_unit = 'event'`.
3. CHECKs: valid date mode; stay range required and consistent
   (`check_out > check_in`, exact night count, 1…90); event mode has no stay
   columns; quote unit required with an amount; amount > 0; per-night
   arithmetic; quote nights match stay nights; taxes note ≤ 300 chars.
4. `bookings`: `nights`, `nightly_rate`, `fees_amount`, plus a CHECK that keeps
   a one-day event free of stay facts and makes a stay carry all of them.
5. Trigger `bookings_enforce_range`: rejects an active booking whose day range
   overlaps another active booking for the same venue. It locks the venue row
   first, so it serializes with the application's parent-first lock order and
   also protects direct SQL. Error code is `23505`, the same code the existing
   active-date index uses, and both actions already translate it. A status-only
   update skips the check, because it cannot create an overlap and would only
   re-take the venue lock.
6. Trigger `leads_default_quote_unit`: the MCP quote RPC and older tools write a
   quote amount with no unit. For an event lead the trigger labels it `event`;
   for a stay lead it raises `23514`. This keeps those writers working after
   0021 instead of breaking them, and never guesses a per-night price.
7. A stay quote can only use `night`. Event and booking dates must have a real
   `YYYY-MM-DD` shape (`NOT VALID` for event dates, so a production apply cannot
   fail on legacy rows; new writes are still checked).

Journal entry `idx 21` added. Not applied to production.

Verified on a **fresh** disposable PostgreSQL 19 database (embedded, port
55432): `db:bootstrap`, then `db:migrate` twice →
`22 applied, 0 already present`, second run `0 applied, 22 already present`.
`applied_migrations 22`. Trigger and columns present.

## 4. The flow

1. **Guest request.** `/inquire/[venueId]` and the venue booking card show two
   date fields for a `Stay` listing. The browser shows a night preview; the
   server recomputes nights from the Indian calendar. A stay needs check-in and
   check-out; check-in cannot be in the past (India); check-out must be after
   check-in; the platform cap is 90 nights. An event listing still takes one
   date and refuses stay fields. Listing type is read from the locked venue row,
   not from the client.
2. **Host quote.** `/host/quote/[leadId]` shows the range and night count. For a
   stay the host enters a nightly rate, mandatory fees, a taxes-included flag
   and an optional tax note. The page previews `rate × nights + fees`; the
   server recomputes and rejects a mismatch, a missing rate, a non-night unit,
   a zero rate, negative fees, or a total below ₹500.
3. **Quote expiry.** 48 hours, capped at check-in midnight in India time. A
   host rejection restores a fresh window, still capped at check-in. The daily
   sweep (`lib/bookingExpiry.ts`) expires `quoted` leads whose `expires_at`
   passed, and `submitUTR` re-checks the same clock under lock.
4. **Checkout.** `/booking/[venueId]` shows the stay range, included nights,
   nightly rate, mandatory fees and the taxes line before payment. Payment is
   still direct UPI to the host, 20% advance, no platform fee.
5. **Payment.** `submitUTR` copies `checkout_date`, `nights`, `nightly_rate`
   and `fees_amount` onto the booking, checks the range overlap for the venue,
   and leaves an event booking with all stay fields NULL.
6. **Host decision.** Host confirms after checking the bank statement. The
   guest notification names the range, not just the first day.
7. **Close.** A stay can be marked `completed` after check-out midnight (India);
   an event after the event day. `completed`, `cancelled` and `refunded` release
   the range.
8. **History and exports.** Guest, host and admin booking views show the range
   and night count. `/api/bookings` returns the row, including the new columns.
   `/api/booking-context` and `/api/host/quote-context` carry the range, quote
   terms and taxes line. Guest tracker (`/track/[leadId]`) shows the range.

## 5. Overlap policy

Half-open day ranges: an event occupies `[date, date+1)`, a stay occupies
`[check-in, check-out)`. Two ranges overlap when
`start_a < end_b AND start_b < end_a`. The check-out day is free for the next
guest.

| Booking state | Holds the range? |
| --- | --- |
| `slot_locked` | Yes (provisional hold) |
| `utr_submitted` | Yes, until confirmed, rejected or swept |
| `confirmed` | Yes |
| `cancelled`, `refunded`, `completed` | No |
| Lead in `new`/`pinged`/`quoted` | No — it is a request, not a hold |

Enforcement is layered:

- application conflict read inside the same transaction, after the venue
  `FOR UPDATE` lock (friendly error),
- trigger `bookings_enforce_range` for the database invariant (direct SQL and
  races),
- existing partial unique indexes for one active booking per venue/date and per
  lead, kept as narrower backstops.

A confirmed stay therefore blocks the nights it covers, and an event inside
those nights is refused.

## 6. Limits stated honestly

- **No live availability.** The platform does not read the host's calendar and
  does not claim that a range is free. The guest sends a request; the host
  confirms the range.
- Minimum/maximum nights are platform limits (1…90). There is no per-venue
  override UI yet.
- Age rules, ID requirements and house rules are host-supplied text; they are
  not machine-validated.
- Taxes are a disclosure, not a tax engine. The host states included/excluded.
- The MCP edge function and the Android client still create event inquiries
  only. They default to `date_mode = 'event'`, so they are safe but not
  stay-aware. The MCP quote RPC keeps working because the quote-unit trigger
  labels its amount-only update as a per-event quote.
- Optional extras (extra bed, airport pickup) are not separate line items.
- Production migration is deliberately not applied.

## 7. Tests and evidence

Unit (`vitest`, no database): `lib/stayBooking.test.ts` — 37 cases:
strict date parsing, same-day range, one night, month boundary, year boundary,
leap day (2028) and invalid 29 February (2027, 2100), DST irrelevance
(US/EU changes), process timezone changes (UTC / Asia/Kolkata / America/New_York
give the same nights), malformed dates, past check-in, today check-in, 90-night
boundary, huge multi-year stay, overlap (adjacent, partial, contained, event
inside stay), quote arithmetic (missing unit, non-night unit, zero/negative
rate, negative fees, paise rounding), quote expiry capped at check-in, labels.

Database (`vitest` against disposable PostgreSQL, 22 migrations):
`db/bookingStay.integration.test.ts` — 12 cases:
legacy event lead stays an event; missing check-out / same-day / reversed /
wrong night count rejected; quote amount with no unit rejected; wrong per-night
total rejected; legacy amount-only event quote is labelled `event` while the
same write on a stay is refused; overlapping stay rejected, adjacent accepted,
event inside a stay rejected, cancellation releases the range; real `submitUTR`
copies all stay facts; second guest refused; expired quote refused with durable
`expired`; legacy event payment has NULL stay fields; `submitQuote` caps expiry
and stores terms; concurrent overlapping payments → exactly one booking; real
`submitLead` computes nights on the server and refuses a same-day range.

Observed results on the fresh database:

```
overlapping stay race: 5 iterations, outcomes=1/1,1/1,1/1,1/1,1/1
same-venue-date race: 20 iterations, outcomes=1/1/1,…
same-UTR race: 20 iterations, outcomes=1/1,…
expiry sweep race: 10 iterations, outcomes=1/cancelled,…
Test Files  6 passed (6)
     Tests  46 passed (46)
```

Full suite with the disposable database attached: `89 passed`, `763 passed`.
Without a database: `83 passed | 6 skipped`, `717 passed | 45 skipped`.
TypeScript: `tsc --noEmit` exit 0. Build and lint exit 0 (lint: 0 errors).

## 8. Launch statement

The stay flow is **launch-ready as a quote-led, host-confirmed booking
workflow**, not as a real-time availability product. A guest can request exact
nights, a host can quote a per-night price with disclosed fees and taxes, the
quote expires, payment is verified by the host against their bank statement, the
range is blocked for other guests, and the booking closes with a night count in
history.

It is **not** launch-ready for instant booking, live calendar sync, automated
tax calculation, or per-venue minimum-night rules. Those remain explicit product
gaps, not hidden behaviour.
