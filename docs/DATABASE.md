# Citiviser Database — Production Schema (PostgreSQL / Supabase)

> **Status:** Authoritative. PostgreSQL (Supabase) is the single source of
> truth. Auth = Supabase Auth. All data lives in Postgres via Drizzle ORM.
> Firebase/Firestore was fully removed from the production architecture.
> Historical Firestore-era documents are retained in this folder with
> superseded notices.

---

## 1. Source of Truth

- **Schema (TypeScript):** `db/schema/*.ts`
- **Migrations (SQL):** `db/migrations/*.sql` — applied with `npm run db:migrate`
- **Data access:** `db/repo/*.ts` (never query from pages/actions directly when a repo function exists)
- **Transactions:** `db/transaction.ts` → `dbAtomic()` (postgres-js `BEGIN/COMMIT`)

## 2. Table Layout

| Table | Purpose | Owner column | Key constraints |
|---|---|---|---|
| `users` | Mirrors Supabase `auth.users`; profile + roles + prefs | `id` = Supabase UUID (PK) | unique(email) where not null; unique(phone) where not null; `preferences` JSONB |
| `venues` | Venue/stay listings (host-created, claimed, or admin-seeded) | `ownerUid` → users.id (SET NULL) | unique(slug) where deleted_at is null; status enum incl. `unclaimed` |
| `venue_reviews` | Guest reviews | `authorUid` → users.id | FK venue ON DELETE CASCADE |
| `leads` | Guest inquiries (pre-quote) | `guestUid` (guest), `ownerUid` (host) | FK venue ON DELETE CASCADE; status enum; **`leads_idempotency_key_unique`** — one inquiry per client retry key |
| `bookings` | Financial reservations | `guestUid` + `ownerUid` → users.id | **`bookings_active_date_unique`** — partial unique index on (venue_id, event_date) WHERE status IN (slot_locked, utr_submitted, confirmed) AND deleted_at IS NULL. **`bookings_active_lead_unique`** — one active booking per lead; `cancelled_by`, `cancel_idempotency_key`, `completed_at`; 0022 refund evidence: `refund_due_amount` + `refund_due_reason` (policy calculation) and `refund_reported_amount` + `refund_reported_at` + `refund_reported_by_uid` + `refund_reported_note` (the host's report that they sent money, which Citiviser does not verify; at most 200 characters and refused when it looks like personal or payment data). `refund_amount` / `refunded_at` are legacy. |
| `blogs` | Blog + official announcements | `authorUid` → users.id | status enum; soft delete |
| `notifications` | In-app inbox | `uid` → users.id (CASCADE) | indexed (uid, read, createdAt) |
| `error_logs` | Frontend error sink | `userId` nullable | rate-limited writes via API |
| `rate_limits` | Distributed rate limiter | — | PK key; atomic upsert-increment |
| `pipeline_saves` | Lead-pipeline dedupe log | — | PK key; 30-day TTL via expiresAt |
| `pipeline_runs` | Cron run telemetry | — | — |
| `utr_ledger` | **Immutable UTR ledger** | `guestUid` | PK utr; `status` = held → rejected (rows are NEVER deleted — replay prevention) |
| `moderation_logs` | AI/human moderation decisions | `authorUid` nullable | append-only |
| `audit_log` | Privileged-action audit trail | `actorUid` nullable | append-only; RLS: no client access |

## 3. Money & Booking Invariants

- `platformFee = 0` on every booking row (zero-commission is a database-level fact, not a UI promise).
- `totalAmount = advanceAmount + balanceAmount`; advance = 20% (rounded), enforced in `calcBookingAmounts` + both booking paths.
- **Double-booking** is impossible: the partial unique index backs the app-level conflict check. A racing second insert fails with a unique violation, surfaced as "This slot is already booked."
- **UTR replay** is impossible: `submitUTR` inserts into `utr_ledger` inside the same transaction as the booking; the PK + row lock serialize concurrent submissions; rejection/cancellation flips `status` to `rejected` — the UTR can never be reused.
- Payment state (`utrVerified`) flips to true ONLY in `confirmBooking`, which requires the verified session to own the booking. No client can set it.
- **Expiry clocks**: a quote is payable for 48 hours; a host must confirm or reject a UTR within 48 hours (or before the event date starts in India time). The daily maintenance cron (`/api/cron/retention`) runs the sweep in `lib/bookingExpiry.ts`; payment submission enforces quote expiry exactly.
- **Lifecycle completion**: `confirmed → completed` needs host-verified payment and an ended event. Refunds never change the status: a cancelled booking keeps a policy `refund_due_amount`, and only its host may add a `refund_reported_*` record. Both writes include an audit row in the same transaction; new code never writes the legacy `refunded` status.

## 4. Identity Model

- Canonical identity: Supabase Auth UUID. `users.id` = the Supabase UUID (written by `lib/supabase/mirror.ts` on first sign-in).
- `users.firebase_uid` exists only as a legacy backfill column from the one-time migration; no runtime code paths resolve through it for new data.
- Roles: `customer | host | admin` in `users.role` (mirror insert) and authoritatively in Supabase `app_metadata.role` (read from the verified JWT by `lib/auth.ts`).

## 5. Row Level Security

Enabled as defense-in-depth (`db/migrations/0003_booking_integrity.sql`). The application connects as the table owner/service role, which bypasses RLS; the policies constrain any accidental anon/authenticated table access:

- `notifications`: SELECT/UPDATE own rows only.
- `leads`, `bookings`: SELECT only for the guest or venue owner.
- `blogs`: SELECT published, non-deleted only.
- `venues`: SELECT published/unclaimed, non-deleted only.
- `utr_ledger`, `audit_log`, `moderation_logs`, `error_logs`: RLS enabled, **no** client policies at all.

## 6. Connection Management

- `db/client.ts`: postgres-js with `max: 5`, `prepare: false`, `idle_timeout: 10` — safe for Vercel serverless against the Supabase transaction pooler.
- `db/transaction.ts`: `dbAtomic()` delegates to Drizzle's `db.transaction()`, which checks out a connection from the same pool (no second client).

## 7. Migrations

```bash
npm run db:migrate     # apply pending migrations (db/migrator.ts; drizzle-compatible
                       # bookkeeping, one transaction per file, CONCURRENTLY-aware)
npm run db:generate    # generate SQL from schema changes
```

Migration list: `0000_initial` (core tables), `0001_audit_log`, `0002_supabase_auth` (uid columns + users RLS), `0003_booking_integrity` (booking unique index, utr ledger status, users.preferences, RLS everywhere), … `0019_booking_retry_and_utr_normalization`, `0020_booking_lifecycle_completion`, `0021_stay_date_range_and_quote_terms`.

## 8. Stay dates and quote terms (0021)

A stay is not an event with a second date. It has its own product semantics.

- `leads.date_mode` is `event` or `stay`. It defaults to `event`, so every row written before 0021, and every writer that does not set it, stays an event and is never reclassified.
- A stay lead stores `stay_check_in`, `stay_check_out` and `stay_nights`. `event_date` equals check-in because legacy readers use it as the range start; a CHECK keeps the two in lockstep. The range is half-open `[check-in, check-out)`.
- A stay booking stores `checkout_date`, `nights`, `nightly_rate` and `fees_amount`. An event booking keeps all four NULL/zero.
- Quote terms are explicit: `quote_unit` (`night`, `stay`, `event`, `hour`), `quote_nights`, `quote_nightly_rate`, `quote_fees`, `quote_taxes_included`, `quote_taxes_note`. `host_quote_amount` may not exist without a unit. A per-night quote must satisfy `host_quote_amount = round(nightly_rate × nights, 2) + fees` on the stored values.
- The trigger `bookings_enforce_range` rejects an active booking whose day range overlaps another active booking for the same venue. Only `slot_locked`, `utr_submitted` and `confirmed` hold a range; `cancelled`, `refunded` and `completed` do not. Pending inquiries are requests, not holds. The trigger locks the venue row first, matching the application's parent-first lock order, so direct SQL cannot double-book a range. A status-only update skips the check.
- The trigger `leads_default_quote_unit` labels an amount-only event quote as `event` (MCP RPC and older tools) and refuses that write on a stay, where a per-night rate is required.
- A stay quote may only use the `night` unit. Event dates on `leads` and `bookings` must have a real `YYYY-MM-DD` shape.

0022 adds the refund-evidence columns and constraints, copies legacy records without inventing host evidence, and replaces `mcp_cancel_booking` with a version that writes `refund_due_*` and refuses a cancellation after the start.

0023 adds `venue_verifications` (one append-only decision per verification fact, evidence type and internal case reference only) and `venue_trust_cases` (appeal, dispute, suspension). Both are server-only: RLS is enabled and browser roles hold no privilege.

Replay check: 0021, 0022 and 0023 are idempotent and were verified twice on a fresh disposable database (24 applied, second run 0). They are not applied to production in this task.
