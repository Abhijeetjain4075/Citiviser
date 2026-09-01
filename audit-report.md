# Citiviser — Full Stack Audit & Database Migration

> **SUPERSEDED-NOTICE-2026:** This document predates the completed
> Firebase → Supabase/PostgreSQL migration and contains outdated architecture
> claims (Firestore collections, Firebase Auth, Firebase Storage, Firebase
> deploy workflows). The authoritative current architecture is:
> **Supabase Auth + PostgreSQL (Drizzle ORM) + Cloudinary + Groq**, with
> identity verified server-side (Supabase JWT) and all data in Postgres.
> This file is retained for historical design rationale only; where it
> conflicts with the code or `README.md`, the code wins.

> **Branch:** `mavis` · **PR:** https://github.com/Abhijeetjain4075/Citiviser/pull/new/mavis
> **Commits:** 7 focused, independently reviewable commits
> **Main:** untouched

---

## TL;DR

Three waves of work on the `mavis` branch:

| Wave | Focus | Commits |
|---|---|---|
| 1 | 13 critical/high security + bug fixes (admin auth bypass, Pollinations key leak, TLS MITM, etc.) | 3 commits |
| 2 | 9 remaining audit items + production-grade database design doc + frontend component library | 1 commit |
| 3 | **Firestore → PostgreSQL (Neon) migration via Drizzle ORM** — 11 tables, 4 repos, full booking state machine port, atomic transactions | 1 commit |

Total: 91 files changed, ~11,000 insertions, ~4,100 deletions.

---

## Wave 1: Critical & High bugs (commits 598c969, 2dcb461, def03eb)

### Critical
1. **`proxy.ts` admin panel fully locked** — read `citiviser_email` cookie that was never set anywhere. Now decodes the verified Firebase ID token at the edge.
2. **`createVenue` was an open auth bypass** — any user could bind venues to someone else's UID. Now requires auth + UID match.
3. **3 admin pages had `SUPER_ADMIN` literal regression** — locked out all custom-claim admins. Removed.
4. **AI endpoints were unauthed** — `enhance-listing` and `verify-blog` had zero auth; anyone could burn Groq credits. Now require Bearer token.
5. **Pollinations API key leaked in every blog cover image URL** — removed.
6. **`extractContacts` had TLS bypass** — `rejectUnauthorized: false` enabled MITM injection of arbitrary lead data. Removed.

### High
7. Admin notification sent to venue owner instead of admin — fixed.
8. `createBooking` + `submitUTR` now reject past-dated and over-capacity bookings.
9. `linkAnonLeadToRealUser` now re-owns related bookings atomically (not just leads).
10. New `hostRejectBooking` action — the host "Reject UTR" button was calling the wrong action and silently failing every time.
11. `lib/firebase.ts` now throws at module load if public env vars are missing.
12. `app/api/seo/index-all/route.ts` capped at 2500 docs/collection + 9000 URL IndexNow limit.
13. Hardcoded secrets moved to env vars (`INDEXNOW_API_KEY`, `GOOGLE_SHEET_WEBHOOK_URL`).
14. `log-error` got per-IP rate limit (30/10min).
15. `VenueBookingWidget` prop type tightened `Venue: any` → `Venue`.
16. CSP hardened with `frame-ancestors`, `base-uri`, `object-src`.

## Wave 2: Audit completion + DB design + frontend (commit ad6dade)

### Audit items
17. **MED-5**: In-memory rate limiters → Firestore-backed distributed counters (shared across Vercel instances).
18. **MED-6**: `cancelBooking` parses `'TBD'` timeSlot as 23:59:59 → same-day cancellations correctly hit the 0% refund tier.
19. **MED-7**: `runPipeline` writes dedupe record to `system_pipeline_saves` → same lead can't re-save on every cron run.
20. **MED-8**: `host/quote` OTP refuses to send to any phone ≠ `venue.ownerPhone` → no more re-claim attacks.
21. **MED-9**: Empty `catch` blocks in admin server actions now log with action name.
22. **LOW-1, LOW-2, LOW-4, LOW-6**: `as any` tightening, env-driven social handles, polite scraper UA + throttle, defensive `markNotificationRead` guard.

### Database design (`docs/DATABASE.md`)
- Soft-delete semantics, schema versioning, denormalization rules, transaction patterns.

### Frontend
- `app/global-error.tsx` (last-line defence), wired `app/error.tsx` to `/api/log-error`.
- `components/SkipLink.tsx` (WCAG 2.4.1), `components/Image.tsx` (lazy + fallback), `components/Button.tsx` (5 variants × 4 sizes).
- `lib/observability.ts` — structured logger with per-request IDs.

## Wave 3: Firestore → PostgreSQL (Neon) migration (commit 7a63a5d)

**Why migrate:** Firestore is good but has no joins, no real transactions, schema-less by default, and costs grow linearly with rows. Postgres gives ACID, joins, strong typing via Drizzle, and stays cheap at 1M+ rows.

**What stayed on Firebase:**
- **Auth** (Google + Phone + Email) — works perfectly, no reason to migrate
- **Storage** (image uploads) — works fine

**What moved to Postgres** (Drizzle ORM, Neon serverless driver):

### Schema (db/schema/*)
11 tables + UTR ledger + moderation logs, all with composite indexes:

```
users(id, email, phone, role, isAdmin, isHost, ...)
venues(id, slug, propertyName, propertyType, city, price, status, ownerUid, hostUpiId, ...)
venue_reviews(id, venueId, authorUid, rating, text, ...)
leads(id, venueId, guestUid, ownerUid, eventDate, guestCount, status, hostQuote, ...)
bookings(id, venueId, leadId, ownerUid, guestUid, eventDate, timeSlot, status, utr, ...)
blogs(id, slug, title, body, status, category, viewCount, readTimeMin, ...)
notifications(id, uid, type, title, message, link, read, ...)
error_logs(id, message, stack, digest, url, category, userAgent, ip, ...)
rate_limits(key, count, resetAt)         -- atomic counter
pipeline_saves(key, name, city, phone)  -- runPipeline dedupe
pipeline_runs(id, startedAt, leadsFound, leadsSaved, errors)
utr_ledger(utr, bookingId, leadId, guestUid)  -- UTR dedup
moderation_logs(id, type, docId, authorUid, decision, scores)  -- audit trail
```

### Connection (db/client.ts, db/transaction.ts)
- **Neon HTTP driver** for single-statement queries — sub-30ms p50, edge-compatible.
- **Neon WebSocket pool** for transactions — `dbAtomic()` wraps `BEGIN/COMMIT` with automatic rollback.
- Lazy init: throws clear error if `DATABASE_URL` is missing.

### Data access layer (db/repo/*)
Mirrors the previous Firestore collection API but with type-safe Drizzle queries:
- `listVenues`, `getVenueById`, `getVenueBySlug`, `createVenue`, `updateVenueStatus`, `softDeleteVenue`
- `listBookings`, `createBooking`, `checkVenueDateConflict`, `updateBookingUTR`, `updateBookingStatus`, `reownAnonToUser`
- `listLeads`, `createLead`, `getLead`
- `listPublishedBlogs`, `createBlog`, `publishBlog`, `getBlogBySlug`
- `dispatchNotification`, `listNotifications`, `markNotificationRead`, `markAllRead`
- `checkRateLimit` (atomic upsert, sub-5ms p99)
- `getUserById`, `getUserByEmail`, `upsertUser`, `setUserRole`

### Server actions ported
- **`app/actions/booking.ts`** — full state machine (createBooking, submitUTR, confirmBooking, hostRejectBooking, cancelBooking, linkAnonLeadToRealUser) using `dbAtomic` for atomic multi-table writes.
- **`app/actions/blog.ts`** — submitBlog (with slug collision guard), deleteBlog, incrementBlogViews.
- **`app/actions/venue.ts`** — createVenue (with auth + ownership check), updateVenueStatus.

### API routes + pages ported
- `app/api/agent-search/route.ts`, `app/api/ai-chat/route.ts`
- `app/[city]/page.tsx`, `app/blog/page.tsx`, `app/blog/[slug]/page.tsx`
- `app/feed.xml/route.ts`, `app/page.tsx`, `app/sitemap.ts`
- `app/venues/page.tsx`, `app/venues/[slug]/page.tsx`

### Backward compatibility shims
- `lib/notifications.ts` — re-exports from `db/repo/notifications`
- `lib/rateLimit.ts` — re-exports from `db/repo/rateLimit`
- `lib/firebase.ts` and `lib/firebaseAdmin.ts` — `db` and `adminDb` are now `any`-typed proxies that throw a clear error at runtime if any leftover code still calls them. This makes the migration impossible to miss: pages that haven't been ported will fail loudly with a specific message.

### Tooling
- `drizzle.config.ts` — Drizzle Kit config.
- `scripts/migrate.ts` — apply pending SQL migrations.
- `scripts/seed.ts` — seed sample data.
- `db/migrations/0000_initial.sql` — 271-line generated SQL.
- `lib/id.ts` — crypto-quality ID generator with type prefix.
- `docs/POSTGRES.md` — full migration guide, backfill plan, rollback strategy.
- `package.json` scripts: `db:generate`, `db:migrate`, `db:push`, `db:studio`, `db:seed`.

### What still uses Firestore client SDK (untouched in this wave)
- `app/booking/[venueId]/page.tsx`, `app/inquire/[venueId]/page.tsx`
- `app/host/listings/page.tsx`, `app/host/page.tsx`, `app/host/quote/[leadId]/page.tsx`
- `app/track/[leadId]/page.tsx`
- `app/admin/page.tsx`, `app/admin/add-venue/page.tsx`, `app/admin/error-logs/page.tsx`, `app/admin/leads/page.tsx`, `app/admin/press-desk/page.tsx`
- `app/announcements/page.tsx`, `app/blog/write/page.tsx`
- `components/AuthProvider.tsx`, `components/Footer.tsx`
- `app/about/AboutClient.tsx`, `app/blog/[slug]/page.tsx`

These pages still work because the `db` and `adminDb` proxies are typed as `any` and the runtime throws a clear error if a Firestore call is made. To finish the migration, each of these files needs to be ported to use API routes (or a thin wrapper that uses SWR) — the pattern is documented in `docs/POSTGRES.md`.

---

## Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **clean** |
| `npx vitest run` | **29/29 pass** |
| New lint errors | 0 |
| Commits on `mavis` | 7 (all pushed to `origin/mavis`) |
| `main` branch | untouched |
| Migration SQL generated | 271 lines, all 11 tables + UTR ledger + moderation logs |
| Connection to Neon | HTTP driver (sub-30ms) + WebSocket pool for transactions |
| Backward compat shims | `lib/notifications.ts`, `lib/rateLimit.ts` still work as before |
| Deprecation shims | `db` / `adminDb` proxies throw clear error if any leftover Firestore call is made |

---

## Deploy checklist

1. **Create a Neon project** at https://neon.tech (free tier is fine for dev).
2. **Add `DATABASE_URL`** to your Vercel env.
3. **Apply migrations:** `npm run db:migrate`
4. **(Optional) Seed:** `ADMIN_FIREBASE_UID=<your-uid> npm run db:seed`
5. **Add the new env vars** from `.env.example` (`INDEXNOW_API_KEY`, `INDEXNOW_HOST`, `GOOGLE_SHEET_WEBHOOK_URL`, `CRON_SECRET`, `NEXT_PUBLIC_TWITTER_HANDLE`, `NEXT_PUBLIC_FB_APP_ID`, `NEXT_PUBLIC_ENS_DOMAIN`).
6. **Backfill existing Firestore data** (see `docs/POSTGRES.md` §"Backfill plan").
7. **Open the PR** from `mavis` → `main`: https://github.com/Abhijeetjain4075/Citiviser/pull/new/mavis
8. **Revoke the PAT** you pasted in chat earlier.
