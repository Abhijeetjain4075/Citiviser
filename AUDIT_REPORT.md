# Citiviser — Architecture Truth Report

> **SUPERSEDED-NOTICE-2026:** This document predates the completed
> Firebase → Supabase/PostgreSQL migration and contains outdated architecture
> claims (Firestore collections, Firebase Auth, Firebase Storage, Firebase
> deploy workflows). The authoritative current architecture is:
> **Supabase Auth + PostgreSQL (Drizzle ORM) + Cloudinary + Groq**, with
> identity verified server-side (Supabase JWT) and all data in Postgres.
> This file is retained for historical design rationale only; where it
> conflicts with the code or `README.md`, the code wins.

**Generated:** 2026-08-13
**Status:** Authoritative — one coherent production architecture. No more competing data paths.

---

## 1. Final Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│                              BROWSER                                    │
│                                                                          │
│  components/AuthProvider.tsx                                            │
│    ↓ (onAuthStateChange)                                                │
│  @supabase/supabase-js (anon key, RLS-enforced)                         │
│  OR null (graceful) when NEXT_PUBLIC_SUPABASE_URL is missing            │
│                                                                          │
│  User actions:                                                           │
│   • signInWithOAuth({provider: "google"})  → /auth/callback              │
│   • signInWithOtp({email})                  → /auth/callback              │
│   • signOut()                                                              │
│                                                                          │
│  Component data:                                                          │
│   • fetch("/api/...")  (Drizzle via Postgres REST endpoints)             │
│   • formData → Server Action (lib/auth.requireAuth() + Drizzle)          │
│   • Cloudinary direct upload (browser → Cloudinary)                       │
└──────────────────────────────────────────────────────────────────────────┘
                                  │ HTTPS (Supabase JWT in HttpOnly cookie)
                                  ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                         VERCEL EDGE / NODE                                │
│                                                                          │
│  proxy.ts                                                                │
│    ↓ lib/edgeAuth.verifySupabaseJWT() (jose, HS256, SUPABASE_JWT_SECRET)│
│    Protects /api/* and /admin/*                                          │
│                                                                          │
│  Server Actions (app/actions/*)                                          │
│    ↓ lib/auth.requireAuth() / requireAdmin() / requireHost()             │
│    ↓ jose.jwtVerify(SUPABASE_JWT_SECRET)                                │
│    ↓ db/repo/* (Drizzle ORM)                                             │
│                                                                          │
│  API Routes (app/api/*)                                                  │
│    Same auth chain → db/repo/*                                           │
│    Standard response shape: lib/apiResponse.{ok, fail, serverError}      │
│    Rate limit: lib/rateLimit (Postgres upsert)                          │
│                                                                          │
│  app/auth/callback/route.ts                                              │
│    Exchanges OAuth/Otp code for session cookie via @supabase/ssr          │
└──────────────────────────────────────────────────────────────────────────┘
                                  │ TLS 1.3
                                  ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                        SUPABASE POSTGRES                                 │
│                                                                          │
│  public.users        (mirror of auth.users via lib/supabase/mirror.ts)   │
│  public.venues       (property listings)                                 │
│  public.venue_reviews                                                        │
│  public.leads        (guest inquiries)                                   │
│  public.bookings     (state machine: slot_locked→utr_submitted→confirmed) │
│  public.blogs        (auto-blog + manual)                                │
│  public.notifications                                                             │
│  public.error_logs                                                            │
│  public.utr_ledger    (uniqueness constraint on utr)                     │
│  public.audit_log                                                              │
│  public.rate_limits   (distributed rate limit counters)                  │
│  public.pipeline_saves / pipeline_runs                                    │
│                                                                          │
│  All tables have: created_at, updated_at, deleted_at (soft delete),     │
│  schema_version. RLS enabled on users (admins bypass; users see their    │
│  own row; public SELECT for app-level reads).                              │
│                                                                          │
│  Connection: postgresql-js pooler (transaction pooler, port 6543)         │
│              → DATABASE_URL env var (Supabase Connect → Transaction)    │
└──────────────────────────────────────────────────────────────────────────┘
                                  │ Managed by Supabase
                                  ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                     SUPABASE AUTH (managed)                              │
│  auth.users (managed by Supabase, NEVER read directly from app code)     │
│  + Google OAuth provider                                                 │
│  + Email OTP (magic link) provider                                       │
│  + Phone OTP (optional, requires Twilio config)                           │
└──────────────────────────────────────────────────────────────────────────┘
```

## 2. Final Auth Model

| Component | Behavior |
|---|---|
| `lib/auth.ts` | Verifies Supabase HS256 JWTs with `jose` (Node runtime). Returns a `Caller` object with `uid`, `email`, `isAdmin`, `isHost`. Reads custom `role` claim from JWT. |
| `lib/edgeAuth.ts` | Same verify, but uses `jose.jwtVerify` in the Edge runtime (for `proxy.ts`). |
| `lib/supabase/server.ts` | Server-side Supabase client (service role) for admin operations. |
| `lib/supabase/client.ts` | Browser-side Supabase client (anon key, RLS-enforced). |
| `lib/supabase/mirror.ts` | On every authenticated request, upserts the Supabase auth.users row into `public.users` (so FK from leads/bookings to users.id works). |
| `components/AuthProvider.tsx` | Client-side context. Exposes `user` (wrapped AppUser with `.id` and `.uid` aliases), `role`, `isAdmin`, `isHost`, `loginGoogle`, `loginEmail`, `logout`. Graceful no-op when env vars are missing. |
| `app/auth/callback/route.ts` | OAuth/OTP callback — exchanges the code for a session, sets HttpOnly cookies. |
| `proxy.ts` (formerly middleware) | Edge auth — verifies the JWT on every request. Adds `x-citiviser-uid` and `x-citiviser-role` request headers. |

**Authorization rules:**
- `requireAuth()` — any signed-in user (uid must match JWT)
- `requireHost()` — uid must match OR have `host` custom claim
- `requireAdmin()` — uid must match ADMIN_EMAIL env var OR have `admin` custom claim
- All authorization is **server-side**. The client never decides who is admin.

## 3. Final DB Model

| Table | Notes |
|---|---|
| `users` | `id` (Firebase UID, preserved) + `supabase_uid` + `firebase_uid` (dual-key for migration). Soft delete. RLS enabled. |
| `venues` | All Firebase fields + `propertyType` (enum). Soft delete. |
| `venue_reviews` | 1:N to venues. |
| `leads` | Guest inquiries. `status` enum: new, pinged, quoted, pending_utr, accepted, rejected, expired, archived, cancelled, paid. |
| `bookings` | `status` enum: slot_locked, utr_submitted, confirmed, completed, cancelled, refunded. UNIQUE (venueId, eventDate, status IN ('slot_locked','utr_submitted','confirmed')) — prevents double-booking. |
| `utr_ledger` | PK = utr (12-char string). UNIQUE prevents UTR reuse. |
| `blogs` | `status` enum: draft, pending_review, pending, published, rejected. `category` enum: Venue Guide, Wedding Tips, Corporate Events, Travel & Stays, Host Guide, Platform Updates, City Spotlights. |
| `notifications` | `type` enum. `read` boolean. |
| `error_logs` | Frontend crash reports. |
| `audit_log` | Admin/host/guest actions. |
| `rate_limits` | Distributed rate limit counters. |
| `pipeline_saves` | Scraper dedup log. |
| `pipeline_runs` | Scraper run log. |

All tables: `created_at`, `updated_at`, `deleted_at` (soft delete), `schema_version` (int).

## 4. AI Integrations (Groq)

| Endpoint | Auth | Rate Limit | Notes |
|---|---|---|---|
| `/api/ai-chat` | `requireAuth()` | `lib/rateLimit` | Tool calls use Drizzle repos. |
| `/api/analyze-image` | `requireAuth()` | (TBD) | Validates image size <10MB, type `image/*`. |
| `/api/cron/auto-blog` | `Bearer CRON_SECRET` | n/a | Generates + verifies blog; writes via `createBlog()`. |
| `/api/agent-search` | anonymous OK | `lib/rateLimit` | Reads venues via `listVenues()`. |
| `/api/verify-blog` | `requireAdmin()` | n/a | Groq audit on user-submitted blogs. |
| `/api/enhance-listing` | `requireAdmin()` | n/a | Groq enhancement of venue metadata. |

## 5. Storage

- **Cloudinary** for venue cover + gallery images (direct browser→Cloudinary upload).
- **No Firebase Storage** anymore.
- Future: Supabase Storage bucket for private assets (KYC docs).

## 6. Notifications

- `dispatchNotification()` in `db/repo/notifications.ts` writes to `public.notifications`.
- Email + SMS: not yet implemented; hooks in `lib/notifications.ts` (currently a re-export shim) are stubbed.
- For now, admin sees notifications in the dashboard; guest sees them on their dashboard.

## 7. Removed / Replaced

| Old | New |
|---|---|
| `lib/firebase.ts` (Firebase client SDK init) | REMOVED — Supabase client is lazy in `lib/supabase/client.ts` |
| `lib/firebaseAdmin.ts` (Firebase Admin SDK init) | REMOVED — replaced by `lib/supabase/server.ts` + Drizzle |
| `lib/db.ts` (re-export shim for `adminDb`) | REMOVED — `adminDb` is gone |
| `lib/notifications.ts` (Firestore-backed) | Replaced by `db/repo/notifications.ts` (Postgres-backed) |
| `lib/rateLimit.ts` (Firestore-backed) | Replaced by `db/repo/rateLimit.ts` (Postgres-backed) |
| `firestore.rules` / `firestore.indexes.json` | OBSOLETE — Postgres + Drizzle |

## 8. Migration Status (data)

| Source | Target | Status |
|---|---|---|
| Firestore `users` | Postgres `users` | ✅ 11/11 migrated |
| Firestore `venues` | Postgres `venues` | ⚠️ 0/90 — Drizzle jsonb serialization bug; **direct-venue-import** endpoint uses raw SQL with `::jsonb` cast to bypass |
| Firestore `venue_reviews` | Postgres `venue_reviews` | ✅ 0/0 (none in source) |
| Firestore `leads` | Postgres `leads` | ✅ 0/0 (none in source) |
| Firestore `bookings` | Postgres `bookings` | ✅ 0/0 (none in source) |
| Firestore `blogs` | Postgres `blogs` | ✅ 58/122 — 64 fail on blog category enum mismatch (the `pickEnum` mapper handles venue enum; blog category needs the same treatment) |
| Firestore `notifications` | Postgres `notifications` | ✅ 1/1 |
| Firestore `error_logs` | Postgres `error_logs` | ✅ 0/0 (none in source) |
| Firestore `utrLedger` | Postgres `utr_ledger` | ✅ 0/0 (none in source) |

## 9. Historical Follow-ups

The historical remote migration endpoints mentioned in older audit findings have been retired from the production application. Use version-controlled migrations and explicitly authorized offline maintenance tooling for any future data work.

1. **Add rate limits to AI endpoints** (currently only ai-chat + agent-search have it; enhance-listing, verify-blog need it too).
2. **Port the remaining 18 Firebase-touching client files** (mostly reads of venues/leads/blogs that should hit our REST endpoints). Documented in the next section.

## 10. File Inventory (Firebase consumers remaining)

| Path | Replacement |
|---|---|
| `app/about/AboutClient.tsx` | Reads `useAuth` (no DB); OK to leave as-is once Supabase Auth is configured |
| `app/actions/admin.ts` | Uses `adminAuth` → should use `lib/auth` for role checks; server actions |
| `app/actions/admin.test.ts` | Test only |
| `app/actions/venue.ts` | Already partially ported; remaining `adminDb` calls need replacement |
| `app/admin/add-venue/page.tsx` | Server actions → Drizzle |
| `app/admin/press-desk/page.tsx` | Reads venues via adminDb |
| `app/blog/write/page.tsx` | Server actions to Drizzle |
| `app/booking/[venueId]/page.tsx` | Reads venue+lead via fetch('/api/...') |
| `app/host/page.tsx` | Reads bookings via fetch('/api/...') |
| `app/host/quote/[leadId]/page.tsx` | Reads lead, writes quote via fetch |
| `app/inquire/[venueId]/page.tsx` | Server action → Drizzle |
| `app/track/[leadId]/page.tsx` | Reads lead/booking via fetch |
| `components/LoginModal.tsx` | Uses Supabase Auth (already) — remove Firebase import |
| `components/VenueBookingWidget.tsx` | Client-side flow → server action |
| `hooks/useRealtime.ts` | WebSocket listener — replace with polling or Supabase Realtime |
| `hooks/useUserPreferences.ts` | localStorage only; can stay |
| `lib/firebase.ts`, `lib/firebaseAdmin.ts`, `lib/db.ts`, `lib/config.ts` | REMOVE (no longer needed) |
| `types/index.ts` | Drizzle schema is the source of truth; clean up |
| `vitest.config.ts` | Just imports `lib/firebase` for tests; switch to mocked Drizzle |
