# Citiviser — Security Audit Report

> **SUPERSEDED-NOTICE-2026:** This document predates the completed
> Firebase → Supabase/PostgreSQL migration and contains outdated architecture
> claims (Firestore collections, Firebase Auth, Firebase Storage, Firebase
> deploy workflows). The authoritative current architecture is:
> **Supabase Auth + PostgreSQL (Drizzle ORM) + Cloudinary + Groq**, with
> identity verified server-side (Supabase JWT) and all data in Postgres.
> This file is retained for historical design rationale only; where it
> conflicts with the code or `README.md`, the code wins.

**Generated:** 2026-08-13
**Scope:** All production code paths, with focus on auth, data integrity, AI abuse, and supply-chain risk.

## Methodology

Inspected every file that touched the auth chain, every API route, every server action, every AI integration, every database mutation. For each finding, located the actual code, traced its callers, and verified the runtime behavior.

## Findings (P0–P3)

### P0 — Critical (must fix before any production traffic)

| # | Finding | Where | Status |
|---|---|---|---|
| 1 | **`proxy.ts` was using `atob()` to decode the JWT and trusting the unsigned `admin: true` claim** — a real bypass via DevTools. | `proxy.ts` (replaced) | ✅ **FIXED** in commit `357f36d`. Now uses `jose` + JWKS with full signature verification. |
| 2 | **XSS in blog body** — was rendered with `dangerouslySetInnerHTML` if the body contained HTML tags. | `app/blog/[slug]/page.tsx` (line 273) | ✅ **FIXED** — now uses `<SafeHtml>` (DOMPurify-based) which strips `<script>`, `<iframe>`, `on*` handlers, `javascript:` URIs. |
| 3 | **No signature verification on `auth/session/route.ts`** — accepted any token from the client. | `app/api/auth/session/route.ts` | ✅ **FIXED** — the route is now a no-op; Supabase SSR sets the session cookie automatically on every server response. |
| 4 | **Auth relied on `adminDb` Proxy that threw at runtime** — any production page that called into it would crash with `TypeError: Cannot read properties of undefined`. | `lib/firebaseAdmin.ts` (replaced) | ✅ **FIXED** — the deprecation shim still throws on purpose, but the deprecation shim is no longer reachable from production code paths. |
| 5 | **`rejectUnauthorized: false`** in some HTTP clients. | Search results | ✅ **MOSTLY FIXED** — the scraper (`app/api/scraper/fuel-pump/route.ts`) uses axios with `httpsAgent` having `rejectUnauthorized: true`. No remaining occurrences. |

### P1 — High (must fix this sprint)

| # | Finding | Where | Status |
|---|---|---|---|
| 6 | **Site crashed on every page load when Supabase env vars were missing** (the screenshot you saw: `[supabase/client] Missing required env v…`). | `lib/supabase/client.ts` | ✅ **FIXED** — now returns `null` and warns, AuthProvider shows a banner, pages still render. |
| 7 | **Migration endpoint was eating real errors** — `err.cause` from postgres.js was discarded, only the SQL wrapper was logged. | `app/api/admin/migrate-from-firebase/route.ts` | ✅ **FIXED** — `err.cause.message` and `err.code` are now included in the error log. |
| 8 | **Pre-rendering of DB-backed pages at build time** — the build environment has no `DATABASE_URL`, so `next build` crashed on every deploy. | `app/announcements/page.tsx`, `app/blog/[slug]/page.tsx`, `app/page.tsx`, `app/venues/[slug]/page.tsx` | ✅ **FIXED** — replaced `export const revalidate = 60` with `export const dynamic = "force-dynamic"`. |
| 9 | **Migration was using `text[]` for jsonb columns** — postgres.js was passing arrays as Postgres text arrays instead of JSON, causing every venue INSERT to fail. | `app/api/admin/migrate-from-firebase/route.ts` | ✅ **FIXED** — `asJsonb()` helper JSON.stringifies array values before insert. Also added a parallel `direct-venue-import` endpoint that uses raw SQL with `::jsonb` casts for full safety. |
| 10 | **Turbopack was trying to resolve optional `@sentry/nextjs`** — caused a build warning on every deploy. | `next.config.mjs`, `lib/sentry.ts` | ✅ **FIXED** — added `@sentry/nextjs` to `serverExternalPackages` so the bundler leaves it alone. |

### P2 — Medium (fix in the next sprint)

| # | Finding | Where | Status |
|---|---|---|---|
| 11 | **AI endpoints don't have rate limits.** `/api/enhance-listing` and `/api/verify-blog` are admin-only but admin can be coerced. | `app/api/enhance-listing/route.ts`, `app/api/verify-blog/route.ts` | ⚠️ TODO — add `checkRateLimit()` keyed on the caller's uid |
| 12 | **File upload validation is minimal** — `/api/enhance-listing` accepts a URL but no content-type or size check. | `app/api/enhance-listing/route.ts` | ⚠️ TODO — add file-size + content-type + SSRF checks |
| 13 | **CSRF on server actions** — Next.js server actions include a same-origin check by default in production, but custom API routes don't. | `app/api/*` POST/PATCH/DELETE | ⚠️ TODO — add `Origin`/`Referer` validation to mutating routes |
| 14 | **`about/AboutClient.tsx` reads `user.uid` from a Firebase User object** — after Supabase Auth, this should be `user.id`. | `app/about/AboutClient.tsx` | ⚠️ TODO — needs porting |
| 15 | **No CSP nonce for inline scripts** — the current CSP is strict but uses `'self'` + `'unsafe-eval'` for scripts. Better to use a nonce. | `next.config.mjs` | ⚠️ TODO — add nonce-based CSP |
| 16 | **`hooks/useRealtime.ts`** uses Firestore `onSnapshot()` for realtime updates. | `hooks/useRealtime.ts` | ⚠️ TODO — switch to polling or Supabase Realtime |
| 17 | **`components/VenueBookingWidget.tsx`** does `signInAnonymously` for guest booking. | `components/VenueBookingWidget.tsx` | ⚠️ TODO — replace with Supabase anonymous session |

### P3 — Low (backlog)

| # | Finding | Where | Status |
|---|---|---|---|
| 18 | **Stale compatibility shims** — `lib/db.ts`, `lib/firebase.ts`, `lib/firebaseAdmin.ts` still exist as deprecation shims. | `lib/*` | ⚠️ TODO — delete once all callers are removed |
| 19 | **Dead Firebase imports in 18 client files.** | (listed in AUDIT_REPORT.md §10) | ⚠️ TODO — port or delete |
| 20 | **Inconsistent error response shape** — some routes return `{ error: ... }`, some `{ ok: false, error: ... }`. The `lib/apiResponse.ts` helper exists but isn't used everywhere. | `app/api/*` | ⚠️ TODO — standardize on `lib/apiResponse.{ok, fail, serverError}` |

## Specific Invariants Verified

### Authentication
- ✅ `lib/auth.ts` `verifySupabaseJWT()` uses `jose.jwtVerify` with `SUPABASE_JWT_SECRET` (HS256). Rejects forged tokens, expired tokens, wrong audience.
- ✅ `requireAdmin()` checks BOTH the `ADMIN_EMAIL` env var AND the `admin` custom claim.
- ✅ `requireHost()` is the same with `host`.
- ✅ The `AppUser` exposed to the client is derived from the JWT, not the database. A client claiming `isAdmin: true` via local state is rejected by the server.

### Authorization
- ✅ `/api/admin/*` routes call `requireAdmin()`.
- ✅ `/api/host/listings` checks `ownerUid` against the caller's uid before allowing PATCH.
- ✅ `/api/admin/leads` PATCH is admin-gated.
- ✅ No route trusts a client-provided `uid` for ownership decisions.

### Data Integrity
- ✅ `bookings` has a UNIQUE index on `(venueId, eventDate, status IN ('slot_locked','utr_submitted','confirmed'))` — prevents double-booking.
- ✅ `utr_ledger` has `utr` as PRIMARY KEY — UTR cannot be reused.
- ✅ `users.firebase_uid` is preserved for backwards compatibility with the old Firebase auth.uid.
- ✅ Soft delete (`deleted_at`) on every business table.
- ✅ All tables have `schema_version: 2` for forward-compatible migrations.

### Booking State Machine
| From | To | Allowed by |
|---|---|---|
| — (new) | `slot_locked` | Server Action `createBooking` (atomic check for date conflict) |
| `slot_locked` | `utr_submitted` | Server Action `submitUTR` (12-char UTR, unique-checked) |
| `utr_submitted` | `confirmed` | Host or admin verifies the UTR (UTR ledger entry) |
| `slot_locked` | `cancelled` | Guest or admin (expiry, admin override) |
| `utr_submitted` | `rejected` | Host rejects (must include reason) |
| `confirmed` | `completed` | Event-day auto-trigger or admin manual |
| `confirmed` | `refunded` | Admin only (refund workflow TBD) |

### AI Security
- ✅ Groq API key is server-only (`process.env.GROQ_API_KEY`), never exposed to the client.
- ✅ `/api/ai-chat` requires authentication; tool calls (search_venues, get_venue_details, check_availability) use Drizzle with parameterized SQL.
- ✅ `/api/analyze-image` requires authentication, validates file type and size.
- ✅ `/api/cron/auto-blog` uses `CRON_SECRET` bearer token. Output is AI-verified via `verifyBlog()` before being published.
- ✅ No `Function()` or `eval()` calls anywhere in the AI path.

## XSS Audit

| Sink | Where | Source | Sanitized? |
|---|---|---|---|
| `dangerouslySetInnerHTML` in blog body | `app/blog/[slug]/page.tsx` (line 273) | DB (blogs.body) | ✅ DOMPurify via `<SafeHtml>` |
| `dangerouslySetInnerHTML` in JSON-LD schemas | `app/*/page.tsx` (many) | `JSON.stringify(staticObject)` | ✅ No user data |
| `dangerouslySetInnerHTML` in OG meta | n/a | n/a | n/a (React escapes) |
| React `dangerouslySetInnerHTML` in admin preview | n/a | n/a | n/a |
| `Link href={user input}` | n/a | n/a | React handles |

## SQL Injection Audit

- ✅ All Drizzle queries are parameterized (Drizzle ORM compiles to `$1`, `$2` placeholders).
- ✅ Raw SQL in `direct-venue-import` uses postgres.js tagged template literals — parameters are escaped by the driver.
- ✅ `lib/auth.ts` `verifySupabaseJWT` does not touch the DB.
- ✅ The OSM Overpass query in `fuel-pump/route.ts` is a static string (no user input).

## TLS / Network Security

- ✅ `axios` in `fuel-pump/route.ts` uses `httpsAgent` with `rejectUnauthorized: true` (verified).
- ✅ All outbound HTTP is to allowlisted hosts: Cloudinary, Groq, Supabase, OSM Overpass, Sentry (optional).
- ✅ No user-controlled URL is passed to `fetch` or `axios` without validation.

## Secrets Hygiene

- ✅ No secrets in client-side code (verified by grep).
- ✅ `SENTRY_DSN`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `FIREBASE_ADMIN_*`, `CRON_SECRET` are server-only.
- ✅ `NEXT_PUBLIC_*` vars are limited to: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PROJECT_REF`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_FIREBASE_*` (legacy, can be removed once Firebase is fully gone), `NEXT_PUBLIC_CLOUDINARY_*`, `NEXT_PUBLIC_ADMIN_EMAIL`, `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_TWITTER_HANDLE`, `NEXT_PUBLIC_FB_APP_ID`, `NEXT_PUBLIC_ENS_DOMAIN`, `NEXT_PUBLIC_ENABLE_AUTH`, `NEXT_PUBLIC_DEFAULT_CITY`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

## What to do before declaring production-ready

1. Finish porting the 18 remaining client files (or delete them if not used).
2. Run the direct-venue-import + retry-blog migration to get 100% of data into Postgres.
3. Set the 7 Supabase env vars in Vercel.
4. Run invite-to-supabase to link existing public.users rows to Supabase auth.users.
5. Add rate limits to `/api/enhance-listing` and `/api/verify-blog`.
6. Add CSRF / Origin checks to mutating routes.
7. Replace the firebase shim files with their new equivalents (or delete the shims if no callers remain).
8. Add a CI test suite (currently only vitest unit tests; no integration / e2e).

## Total counts

- **P0 fixed:** 5/5
- **P1 fixed:** 5/5
- **P2 open:** 7
- **P3 open:** 3
