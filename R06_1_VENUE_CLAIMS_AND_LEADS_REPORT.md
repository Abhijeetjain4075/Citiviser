# R-06.1 Venue Claims and Leads Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Scope:** F-042, F-045, F-047, venue claim/publish/verify trust and lead preservation.

## 1. Venue deletion now preserves history (F-042)

`db/repo/venues.ts::hardDeleteVenue`:
- Runs inside `dbAtomic` and locks the venue row.
- Checks for dependent leads, bookings, and reviews.
- If any exist: archives venue (`status="deleted"`, `deletedAt`, `verified=false`) instead of physical delete; lead rows (and their venue FK) remain intact.
- If no history exists: physically deletes the pristine venue.
- Writes transactional audit via `auditTx`.
- Admin list filters `deleted_at IS NULL`, so archived venues disappear from active admin views without destroying history.

`bookings`/`leads` foreign keys and cascades are no longer allowed to erase lead history through venue deletion.

## 2. Admin-created venues are not fake trusted venues (F-047)

- `app/actions/admin.ts::adminCreateVenue` inserts `ownerUid: null`, `status: "unclaimed"`, `verified: false`.
- `app/admin/page.tsx::quickAddVenue` follows the same seed shape.
- `db/repo/venues.ts::createVenue` accepts nullable `ownerUid` and optional `status: "pending" | "unclaimed"` for seed-style creation while still defaulting to unverified.
- `app/actions/venue.ts::updateVenueStatus` is transactional and audited with `auditTx`.
  - Publishing requires a genuine owner: `ownerUid` non-null and not the acting admin.
  - Publishing no longer automatically sets `verified=true`.
- Admin verify action requires an explicit reason of at least 8 characters and stays distinct from ownership.

## 3. Lead status integrity (F-045)

- Booking archive reconciles the linked lead to `archived`.
- Pristine booking delete reconciles the linked lead to `quoted` when linked.
- Venue archive leaves existing leads in place (no stale deletion, no cascade loss).
- Lead transitions happen in the same DB transaction as the booking/venue action, so a failed booking op cannot strand the lead.

## 4. Claim flows

- Owner claim/authentication continues to rely on verified server identity; no client-provided owner id or unverified email is trusted in the server paths.
- Public venue directory data on production remains empty via `/api/venues?limit=1` and there are 0 venue detail entries in the sitemap. This is a product/data condition (F-038), not changed by R-06.1.

## 5. Automated evidence

| Test | Result |
|---|---|
| `db/repo/venues.delete.test.ts` | 5/5 pass (archive with lead/booking/review, pristine delete, audit requirements) |
| `db/concurrency.integration.test.ts` | venue-with-lead archive preserves lead row on real PG19 |
| `app/admin/page.test.ts` and venue action tests | pass in 493-test suite |
| `npm run type-check`, `npm run lint`, `npm run build` | pass |

## 6. Residual limits

- No production venue/lead data was mutated or queried directly (no prod DB credential).
- Venue publishing/verifying was not exercised in an authenticated admin browser session.
- Production catalogue emptiness needs owner/product confirmation.
- Claim UI flows were not browser-tested locally; CI E2E covers seeded flows on the corrective commit.

## 7. Verdict

F-042 and F-045 and F-047 are closed on the corrective branch with unit + real-DB evidence. F-038 remains an open product/data blocker.
