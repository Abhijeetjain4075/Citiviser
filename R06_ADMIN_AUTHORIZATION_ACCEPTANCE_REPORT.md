# R-06 Admin Authorization Acceptance Report

**Date:** 2026-12-16
**Branch:** `r06-final-acceptance-2026-12-16` (`fc975e4`)
**Production inspected:** `https://citiviser.vercel.app` at `499880e`

## 1. Server-side authorization design

- **Supabase Auth + verified claims:** `lib/auth.ts` verifies the session (Supabase `getClaims`/`jose` path), mirrors the profile into `users` via `ensureUserRow`, and fails closed if profile sync fails. Client-supplied `isAdmin`, `user_metadata.role`, cookies, query params, hidden fields, or localStorage are never server authority.
- **`requireAdmin()`:** requires verified claims; admin if `app_metadata.role === "admin"` OR `isBootstrapAdmin(payload.email)`. `requireAuth()`/`requireApiAuth()` used for non-admin protected routes.
- **`proxy.ts`:** protects `/admin` (and subpaths), `/host/listings`, `/host/bookings`, `/host/quote`, `/guest`, `/booking`, `/notification`; uses verified `getClaims()`, shared `isBootstrapAdmin`, and returns `/?auth=required&next=<path>` for anonymous requests. `/host` landing itself is public (by design); protected host subroutes redirect.
- **Shared bootstrap helper (`lib/authCookies.ts`):** normalizes email and accepts env names `ADMIN_EMAIL`, `Admin_Email`, `admin_email`, `NEXT_PUBLIC_ADMIN_EMAIL`, `NEXT_PUBLIC_Admin_Email`, plus hard-coded fallback `therealabhijeetjain@gmail.com`. `isBootstrapAdmin()` matches the email claim only (no email-verified-claim requirement at this helper). This is a residual risk (F-036), left unchanged to avoid breaking owner break-glass access before env confirmation.
- **Admin status API:** `app/api/auth/admin-status/route.ts` calls `requireAdmin()`, returns `{isAdmin: boolean}` only, `Cache-Control: no-store`, fails closed 401/403/503; no data exposure.
- **Client state:** `components/AuthProvider.tsx` derives admin from `app_metadata.role` and asks server status for bootstrap; `lib/adminStatus.ts` binds to the current user id to prevent cross-account leakage on account switch.
- **Admin page:** `app/admin/page.tsx` `export default AdminDashboard` calls `await verifySuperAdmin()` (which wraps `requireAdmin()` and `notFound()`) **before** reading admin data; unauthorized/mirror failure renders fake 404 and reads no rows. Server actions each call `verifySuperAdmin()`.
- **Other admin surfaces:** `/admin/add-venue`, `/admin/venue-claims`, `/admin/leads`, `/admin/team`, `/admin/press-desk`, `/admin/error-logs`; `app/actions/admin.ts` server actions call `requireAdmin`; `/api/admin/leads` requires admin; existing tests cover denial.

## 2. Route/action authorization matrix (inspected)

| Entry point | Anonymous | Customer/guest | Host (own) | Host (other) | Admin | Evidence |
|---|---|---|---|---|---|---|
| `/admin` | 307 sign-in | denied (404/redirect) | denied | denied | allowed if admin claim/bootstrap | `app/admin/page.test.ts`; CI auth-boundary test; production anon 307 |
| `/api/auth/admin-status` | 401 `{"isAdmin":false}` | 403/401 | 403/401 | 403/401 | 200 `{"isAdmin":true}` | route tests; production anon 401 |
| Admin server actions (`app/admin/page.tsx`, `app/actions/admin.ts`) | denied via `verifySuperAdmin` | denied | denied | denied | allowed | static review; `app/actions/admin.test.ts` |
| `/api/admin/leads` GET/PATCH | 401/403 | denied | denied | denied | allowed | `route.test.ts`; CI E2E auth-boundary admin API test passed at `499880e` |
| `/host/listings`, `/host/bookings`, `/host/quote` pages/APIs | redirect/401 | denied | own data | denied by `ownerUid` checks | admin as authorized | tests + proxy |
| `/guest`, `/booking`, `/notification` | redirect | own data only | own data | other guest denied by `guestUid` checks | admin where applicable | tests + proxy |
| Public `/venues`, `/blog`, `/api/venues`, `/api/health` | allowed | allowed | allowed | allowed | allowed | production smoke; projection tests |

## 3. R-06 admin fixes (`fc975e4`)

1. **F-032 `publishBlog` author identity:** now captures `const admin = await verifySuperAdmin()` and stores `authorUid: admin.uid` (valid `users.id`; old `"admin"` could violate `blogs.author_uid` FK). Title/body trimmed; title min length; body min 1000 chars and topic gate retained; `createBlog` policy gate runs.
2. **F-033 data visibility/revalidation:** dashboard queries filter `deleted_at IS NULL` for venues, bookings, blogs; quick venue price validates finite non-negative value and revalidates both `/admin` and `/`.
3. **F-034 atomic deletes:** venue/booking hard deletes are transactional; booking with UTR history is soft-deleted and ledger burned.
4. **F-035 failure visibility/validation:** admin venue/status/delete/toggle/blog/booking-status mutations log and rethrow generic errors instead of swallowing; quick-add validates name (2–120), city, price; admin cover upload allows only JPEG/PNG/WebP/AVIF and max 10 MB; delete blog revalidates `/blog` and `/`.
5. **Tests:** existing admin page tests updated to mock `deletedAt`; full suite passes (470 tests). New repo delete tests pass.

## 4. Production verification status

Read-only production checks on 2026-12-16:

- Anonymous `/admin`: `HTTP/2 307`, `location: /?auth=required&next=%2Fadmin` — expected denial only.
- Anonymous `/api/auth/admin-status`: HTTP 401, `{"isAdmin":false}` — denial only.
- Anonymous `/guest`, `/notification`: 307 to sign-in.
- `/host`: HTTP 200 public landing; protected subroutes denied anonymously.
- Health `/api/health`: HTTP 200 with `{"ok":true,"version":"499880e",...}` — production runs base commit including R-05 admin code, **not** R-06 branch fixes.

**Not verified:** an authorized owner browser session could not be obtained without exposing credentials/session; therefore live `/admin` render, admin actions, real admin-status `true`, and logout/expiry on production remain **unverified (Verification Gap, F-028)**. No claim is made that production admin access is working.

## 5. Residuals and verdict

- **F-036 (Open P2):** hard-coded fallback admin email and multiple env aliases; bootstrap matching by email claim only. Server-side signed session is still required, but owner should confirm `ADMIN_EMAIL` value, ensure the account is email-verified/appropriately protected (MFA/recovery), remove fallback and duplicates, then test with a real session.
- **F-028 (Verification Gap):** authenticated production admin acceptance blocked by missing session.
- **Verdict: PARTIAL.** Server-side authorization architecture and admin action fixes are verified locally by code/tests, and anonymous denial is confirmed live. Production admin acceptance remains unverified and bootstrap trust needs owner hardening.
