# Citiviser Database — Production-Grade Schema

> **Firestore is the single source of truth.** This document describes
> the production collection layout, denormalization rules, indexing
> strategy, soft-delete semantics, and the migration plan for legacy
> data.

---

## 1. Collection Layout

```
/users/{uid}                                    — auth-linked profile
/venues/{venueId}                               — property listings
  /reviews/{reviewId}                           — subcollection
/leads/{leadId}                                 — guest inquiries
/bookings/{bookingId}                           — confirmed reservations
/blogs/{blogId}                                 — auto/published content
/notifications/{notifId}                        — in-app inbox
/error_logs/{logId}                             — error monitoring
/system_rate_limits/{docId}                     — rate-limit counters
/system_pipeline_saves/{docId}                  — runPipeline dedupe
```

### Why no subcollections for `bookings` and `leads`?

A booking naturally belongs to one user (guest) + one host (venue
owner). Splitting into `/users/{guestUid}/bookings/{id}` would force
host queries to be `collectionGroup` (more expensive + requires an
index). Keeping them root-level + indexing `(guestUid, status,
eventDate)` and `(ownerUid, status, eventDate)` gives us sub-100ms
reads on both sides at 100k+ docs.

---

## 2. Standard Fields

Every document MUST include:

```ts
{
  createdAt:  admin.firestore.Timestamp,  // serverTimestamp()
  updatedAt:  admin.firestore.Timestamp,  // serverTimestamp() on every write
  // optional:
  deletedAt:  admin.firestore.Timestamp | null,   // soft delete
  schemaVersion: number,                            // see §5
}
```

Server actions MUST set `serverTimestamp()` directly (NOT `Date.now()`).
Firestore's `serverTimestamp()` ensures consistency across regions and
is what the indexes use for ordered queries.

---

## 3. Soft Delete

**All writes that "delete" a document are actually soft-deletes.**

```ts
// Bad — permanent
adminDb.collection("venues").doc(id).delete();

// Good — reversible
adminDb.collection("venues").doc(id).update({
  deletedAt: admin.firestore.FieldValue.serverTimestamp(),
  status:    "deleted",
});
```

### Why?

- A host accidentally deletes a listing, and we have 30 days to restore.
- An admin removes a user-generated lead, but the guest later asks for
  a refund and we need the history.
- A booking is "cancelled" but never actually destroyed, for the
  accounting ledger and audit trail.

### Reads

Every collection query MUST include `where("deletedAt", "==", null)`
(or the `where("status", "!=", "deleted")` shorthand) unless
explicitly requesting a deleted record.

The `lib/db.ts` helper centralises these filters — use it.

---

## 4. Indexes

See `firestore.indexes.json`. The current set covers:

| Collection | Query | Index |
|---|---|---|
| `notifications` | User inbox | `(uid, read, createdAt desc)` |
| `notifications` | Admin view | `(createdAt desc)` |
| `bookings` | Host dashboard | `(ownerUid, status, eventDate asc)` |
| `bookings` | Guest my-bookings | `(guestUid, status, eventDate desc)` |
| `bookings` | Conflict check | `(venueId, eventDate, status IN)` |
| `leads` | Host inquiries | `(ownerUid, status, createdAt desc)` |
| `leads` | Guest inquiries | `(guestUid, status, createdAt desc)` |
| `leads` | Venue page | `(venueId, status, createdAt desc)` |
| `venues` | Public browse | `(status, city, createdAt desc)` |
| `venues` | Filter by type | `(status, propertyType, city)` |
| `venues` | Owner dashboard | `(ownerUid, status, updatedAt desc)` |

Deploy with:
```bash
firebase deploy --only firestore:indexes
```

---

## 5. Schema Versioning

Every collection has a `schemaVersion` field. Migrations read the
field, transform if stale, and write the new value atomically.

```ts
const SCHEMA_VERSION = 2;

async function migrateVenue(snap: DocumentSnapshot) {
  const v = snap.get("schemaVersion") ?? 0;
  if (v >= SCHEMA_VERSION) return;

  const updates: any = { schemaVersion: SCHEMA_VERSION };

  if (v < 1) {
    // v0 → v1: split `name` into `propertyName` + `propertyType`
    const name = snap.get("name") ?? "";
    const [propertyName, ...rest] = name.split(" — ");
    updates.propertyName = propertyName;
    updates.propertyType = rest.join(" — ") || "Banquet Hall";
  }

  if (v < 2) {
    // v1 → v2: add `slug` for SEO
    updates.slug = slugify(snap.get("propertyName") ?? snap.get("name") ?? "");
  }

  await snap.ref.update(updates);
}
```

Run migrations in a cron route guarded by `CRON_SECRET`.

---

## 6. Denormalization

Denormalize for read performance. The classic examples:

- `bookings.venueName` and `bookings.venueImage` so the guest's
  "my bookings" page can render without a join.
- `leads.ownerUid` so the host can query leads in their own
  collection without knowing the venue ID.
- `notifications.venueId` (optional) so the notification can deep-link.

### Invariant maintenance

Denormalized fields get out of sync. The rule: **the source of truth
wins.** A background job (or a write trigger) re-derives denormalized
fields when the source changes. The `lib/invariants.ts` helper runs
the checks on every relevant server action.

---

## 7. Transactions

For any write that touches 2+ documents, use `adminDb.runTransaction`:

- `linkAnonLeadToRealUser` — lead + bookings together
- `submitUTR` — lead + booking + counter
- `hostRejectBooking` — booking + UTR ledger + lead reversion

The pattern is in `app/actions/booking.ts` — always read all docs
before writing, so the transaction retries are deterministic.

---

## 8. Rate Limiting

Two layers:

1. **Per-route in-memory** (cheap, but per-Vercel-instance) — for
   endpoints with very high traffic where the per-instance cap is
   acceptable.
2. **Firestore-backed** via `lib/rateLimit.ts` — for all AI endpoints
   and any public surface where the per-instance cap is bypassable.

The Firestore counters live in `system_rate_limits` with a 24h TTL
(document expiry). A daily cron route can prune old docs.

---

## 9. Monitoring

- `error_logs` collection: every client-thrown error in production
  goes here via `/api/log-error` (rate-limited, see audit report).
- `notifications`: every server action that sends a notif has a
  sibling write to `error_logs` on send failure.
- Vercel logs: every `console.error` in a server action gets captured.

---

## 10. Security Rules

See `firestore.rules`. Highlights:

- Public read is limited to `status == "published"`.
- Bookings and leads can only be created by the matching guest UID.
- Hosts can update their leads' status, but only the listed fields.
- Admin claim is the only path to admin collections.
- All cross-tenant access is denied by the `callerUid` comparison.

The rules are still the **last line of defence** — every server
action re-verifies the same condition in code. The reason: the
client SDK can be reverse-engineered; the server action is what we
actually trust.
