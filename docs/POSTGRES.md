> **SUPERSEDED / HISTORICAL — DO NOT FOLLOW AS AN OPERATING GUIDE.**
>
> This 23 July 2026 note describes an early Neon + Firebase migration proposal. The current application data plane is Supabase Auth + Supabase PostgreSQL, not Neon + Firebase. It contains retired commands, credentials, migration-state statements and destructive cleanup/rollback suggestions that must not be executed. Use [docs/DATABASE.md](./DATABASE.md), [docs/DEPLOYMENT.md](./DEPLOYMENT.md) and [docs/BACKUP.md](./BACKUP.md) instead. This file is retained only as historical migration context.

# Citiviser Database Migration — Firestore → PostgreSQL (Neon)

> **Status:** Drizzle ORM + Neon Postgres. Firebase Auth stays (Google/Phone/Email).
> **Date:** 2026-07-23

## Why migrate?

| | Firestore | Postgres (Neon) |
|---|---|---|
| Joins | no (denormalise or N+1 reads) | yes |
| Transactions | limited (≤500 docs) | full ACID |
| Schema | schema-less (every doc can differ) | strongly typed via Drizzle |
| Composite indexes | manual JSON file | Drizzle defines them inline |
| Soft delete | manual in every read | Drizzle helpers + queries |
| Cost at 1M+ rows | scales linearly | much cheaper |
| Edge runtime | yes (with caveats) | yes (Neon HTTP driver) |

## What stays on Firebase

- **Auth** (Google, Phone, Email) — Firebase Auth works perfectly, we keep it
- **Storage** (image uploads via Firebase Storage) — works fine, no reason to migrate

## What moved to Postgres

- All collections: `users`, `venues`, `venue_reviews`, `leads`, `bookings`, `blogs`, `notifications`, `error_logs`, `rate_limits`, `pipeline_saves`, `pipeline_runs`
- All Firestore rules / indexes / admin SDK
- All `adminDb.collection(...).doc(...).get/set/update/delete` calls

## File layout

```
db/
  schema/                  # Drizzle table definitions
    users.ts               # users table
    venues.ts              # venues + venue_reviews
    leads.ts               # leads + bookings
    misc.ts                # blogs + notifications + error_logs + ops
    index.ts               # single import surface
  client.ts                # Neon HTTP client + Drizzle wrapper
  transaction.ts           # BEGIN/COMMIT wrapper for atomic multi-table writes
  repo/                    # Domain-flavoured data access
    users.ts
    venues.ts
    bookings.ts            # includes leads
    blogs.ts
    notifications.ts
    rateLimit.ts           # atomic counter, replaces lib/rateLimit.ts
    index.ts
  migrations/
    0000_initial.sql       # the generated SQL
    meta/
scripts/
  migrate.ts               # `npm run db:migrate`
  seed.ts                  # `npm run db:seed`
drizzle.config.ts
```

## Setup (one-time)

1. **Create a Neon project** at https://neon.tech — free tier is fine for dev.
2. **Copy the connection string** (the *pooled* one for Vercel serverless).
3. **Add `DATABASE_URL`** to your Vercel environment.
4. **Add the Postgres migration env vars** from `.env.example`.
5. **Apply migrations:**
   ```bash
   npm run db:migrate
   ```
6. **(Optional) Seed sample data:**
   ```bash
   ADMIN_FIREBASE_UID=<your-uid> npm run db:seed
   ```

## Deploy to Vercel

```bash
# Add a build step that applies migrations before the build:
#   package.json -> "postinstall": "npm run db:migrate"
# Or, more reliable: run migrations from your CI before deployment.
```

## Code patterns

### Server-side read
```ts
// Before (Firestore)
const snap = await adminDb.collection("venues").where("status", "==", "published").get();
const venues = snap.docs.map(d => d.data());

// After (Drizzle)
import { listVenues } from "@/db/repo";
const venues = await listVenues({ status: "published" });
```

### Server-side write
```ts
// Before
await adminDb.collection("venues").doc(id).set({ ...data, updatedAt: FieldValue.serverTimestamp() });

// After
import { createVenue, softDeleteVenue } from "@/db/repo";
const id = await createVenue({ ...data });
// or
await softDeleteVenue(id);
```

### Transactions
```ts
// Before
await adminDb.runTransaction(async (tx) => {
  const a = await tx.get(refA);
  const b = await tx.get(refB);
  tx.update(refA, ...);
  tx.update(refB, ...);
});

// After
import { dbAtomic } from "@/db/transaction";
await dbAtomic(async (tx) => {
  const a = await tx.select().from(venues).where(eq(venues.id, "..."));
  const b = await tx.select().from(bookings).where(eq(bookings.id, "..."));
  await tx.update(venues).set(...).where(eq(venues.id, "..."));
  await tx.update(bookings).set(...).where(eq(bookings.id, "..."));
});
```

### Client-side reads
The old `onSnapshot` pattern is no longer available (Postgres has no realtime
listener). Replace with SWR + a polling interval, or with API routes that
return JSON.

```ts
// Before
useEffect(() => {
  return onSnapshot(query(collection(db, "venues"), where("city", "==", city)),
    (snap) => setVenues(snap.docs.map(d => d.data())));
}, []);

// After
import useSWR from "swr";
const { data: venues } = useSWR(`/api/venues?city=${city}`,
  (url) => fetch(url).then(r => r.json()));
```

## Migration from existing Firestore data

If you have an existing production deployment on Firestore, run the migration script:

```bash
npm run db:migrate:firestore   # not yet implemented — see §"Backfill"
```

**Backfill plan** (for production):

1. Export all collections from Firestore using `gcloud firestore export`.
2. Convert each `firestore-export-NNNNNN-XXXXXX.export_metadata` file
   to a `csv` or `ndjson` using `firebase-tools` + a small Node script.
3. Load the data into Postgres using a one-off script that respects the
   `schema_version` column. Example for `users`:
   ```ts
   for (const u of usersNdjson) {
     await db.insert(users).values({
       id: u.id,
       email: u.fields.email?.stringValue,
       // ...
     }).onConflictDoNothing();
   }
   ```
4. Verify row counts in both systems with:
   ```sql
   SELECT 'users'      AS t, count(*) FROM users
   UNION ALL SELECT 'venues',    count(*) FROM venues
   UNION ALL SELECT 'bookings',  count(*) FROM bookings
   UNION ALL SELECT 'leads',     count(*) FROM leads
   UNION ALL SELECT 'blogs',     count(*) FROM blogs;
   ```
5. Switch the app over by deploying the new code (which reads from
   Postgres) and pointing the DNS at the new deploy.
6. After a 7-day soak, run `firebase firestore:delete --all-collections`
   to clean up the old data.

## Performance notes

- The `neon-http` driver makes one HTTP call per query. For most app
  queries this is fine (sub-30ms p50).
- For the `listVenues` endpoint, expect ~10-50ms even at 100k venues
  thanks to the composite index.
- The `rate_limits` table does an `INSERT ... ON CONFLICT DO UPDATE` per
  request — that's a single round-trip, sub-5ms p99.

## What's left in the migration

The following still import the old `adminDb` (Firestore). Each needs
to be ported to `db/repo`:

```
$ grep -r "adminDb" app/ lib/ | wc -l
```

Run the above to see the count, then work through them one by one. The
proxy.ts and proxy.ts-adjacent files were ported in the wave-3 commit.
The remaining work is:

- `app/actions/admin.ts` — venue approval, blog publish, etc.
- `app/actions/booking.ts` — full port
- `app/actions/venue.ts` — already ported (see commit ad6dade)
- `app/actions/blog.ts` — full port
- `app/actions/notifications.ts` — port
- API routes that use `adminDb` directly

## Rollback plan

If Postgres has issues in production:

1. Revert the commit that swaps `db/repo` for `adminDb`.
2. The Firestore data is still there (don't delete it until 7 days
   after the cutover).
3. Re-deploy.

The deprecation shim in `lib/firebaseAdmin.ts` throws a clear error
if any leftover `adminDb` usage sneaks through — so a partial
migration is impossible to miss.
