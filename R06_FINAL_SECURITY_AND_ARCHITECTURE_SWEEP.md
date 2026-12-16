# R-06 Final Security and Architecture Sweep

**Date:** 2026-12-16
**Commit reviewed:** R-06 branch `r06-final-acceptance-2026-12-16` (`fc975e4`)
**Method:** Repository-wide searches after edits, source inspection, existing tests, and production read-only headers/route evidence.

## 1. Required search terms and classification

| Search term / pattern | Result classification |
|---|---|
| `firebase`, `firebase-admin`, `firebase/auth`, `firebase/firestore`, `firebase/storage`, `firestore`, `onSnapshot`, `getDoc`, `getDocs`, `addDoc`, `setDoc`, `updateDoc`, `deleteDoc`, `adminDb` | **0 runtime imports** in `app/`, `components/`, `lib/`, `hooks/`. Matches exist only in documentation/comments/tests, legacy schema compatibility fields (`firebase_uid`), historical host allowlists/migration scripts, and legacy labels. `lib/firebase.ts`, `lib/firebaseAdmin.ts`, `lib/db.ts` are absent. No Firebase SDK runtime use found. |
| `firebase_uid`, `supabase_uid` | `users` schema retains `firebase_uid` as migration compatibility column; `supabase_uid` is canonical identity field in mirror/actions. Legitimate compatibility, not runtime Firebase SDK use. |
| `dangerouslySetInnerHTML`, `innerHTML` | 15 JSX sinks: 14 are JSON-LD via `serializeJsonLd()` (static/escaped structured data); 1 is a trusted literal `<style>` block in `app/blog/write/page.tsx`. `lib/sanitize.tsx` renders sanitized HTML via DOMPurify. No raw untrusted HTML sink found. |
| `eval(`, `new Function` | 0 occurrences in application code. |
| `rejectUnauthorized: false` | 0 occurrences. Outbound fetches use `lib/safeUrl.ts`; scraper uses TLS validation. |
| `NEXT_PUBLIC_.*SECRET` / server secret names | No server secret assigned to `NEXT_PUBLIC_*`. `SUPABASE_SERVICE_ROLE_KEY` is read in server-only Supabase server module; `GROQ_API_KEY` server-only; `CRON_SECRET` checked fail-closed with timing-safe compare; `ADMIN_EMAIL` server env (plus legacy public alias listed in `.env.example`, see residual). Values not printed. |
| `isAdmin` | Client use is display/state only (e.g., `AuthProvider`, `lib/adminStatus.ts` bound to current user id). Server authority is `requireAdmin()` / verified claims; client flags not trusted. |
| `guestUid`, `hostUid`, `ownerUid`, `authorUid` | Server actions/API/repos derive guest/host/owner/author identity from verified server context for privileged writes; projected columns omit private host/guest fields. Admin blog publish fixed to use verified admin UID (F-032). Legitimate uses exist for DB filters/FKs and test fixtures. |
| `TODO`, `FIXME`, `.bak` | One application comment match: `db/repo/notifications.ts:45` explains FCM is left as a TODO while in-app inbox exists. No `.bak` files in application sources; not a security defect. |
| `ADMIN_EMAIL` | Used by shared bootstrap helper (`lib/authCookies.ts`) with env aliases and hard-coded fallback (F-036 residual). `.env.example` also lists `NEXT_PUBLIC_ADMIN_EMAIL`; production env listing showed legacy entries disabled/prefixed per R-05 evidence. No values printed. |
| Raw SQL / dynamic queries | Drizzle parameterized queries; raw `sql` usages fixed/parameterized. No user-controlled arbitrary SQL found. |
| Unbounded JSON parsing | Mutating API routes use `lib/requestBody.ts` bounded streaming JSON and zod schemas; existing tests cover malformed/oversized payloads. |
| Empty catch / swallowed failures | Many older historical catches existed; R-06 admin mutations now rethrow generic errors after logging (F-035). Remaining background/best-effort catches (e.g., cleanup/notification fallback) inspected as non-critical; no silent core transaction corruption found. |

## 2. Environment variable matrix

Derived from `.env.example` and code references. No values are reproduced.

| Variable | Purpose | Exposure | Required / optional | Sensitive | Production dependency / verified status |
|---|---|---|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | Server only | Required | Yes | Used by server/DB; value not available; live health DB ok. |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Public | Required (client) | No | Public config; production pages/health work. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key | Public | Required (client) | No (RLS-dependent) | Public config; R-04 notes broad grants + RLS; no direct Data API browser queries intended. |
| `NEXT_PUBLIC_SUPABASE_PROJECT_REF` | Project ref | Public | Optional/public | No | Config. |
| `SUPABASE_JWT_SECRET` | Legacy JWT verification | Server only | Optional/legacy | Yes | Not exposed. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role | Server only | Required server | Yes | Only in server-only module; not exposed. |
| `ADMIN_EMAIL` | Bootstrap admin identity | Server runtime env | Required for break-glass | Yes (identity) | Production value unreadable via safe tooling; duplicate `Admin_Email`/legacy variants existed (F-028/F-036). |
| `NEXT_PUBLIC_ADMIN_EMAIL` | Legacy public admin identity | Public if set | Optional/legacy | No (disclosure risk) | Should remain unset; `.env.example` still lists it. |
| `GROQ_API_KEY`, `GROQ_MODEL_*` | AI provider auth/models | Server only (models public config) | Optional for AI | Key: Yes | Keys server-only; model setting not modified. |
| `CRON_SECRET` | Cron/automation auth | Server only | Required for cron | Yes | Fail-closed timing-safe auth verified in `lib/cronAuth.ts`. |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Cloudinary upload target | Public | Required for uploads | No (public preset) | Unsigned preset risk F-021. |
| `RESEND_API_KEY`, `EMAIL_FROM`, `FAST2SMS_API_KEY`, `GOOGLE_SHEET_WEBHOOK_URL` | Email/SMS/webhook delivery | Server only | Optional/required per feature | Yes | Not modified; historical delivery errors not reproduced. |
| `INDEXNOW_API_KEY`, `INDEXNOW_HOST` | SEO submission | Server only / host | Optional | Key yes | Not exercised against production. |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_SITE_URL` | Canonical origin | Public | Required | No | R-02 canonical redirect uses server/canonical logic; production redirect observed. |
| `NEXT_PUBLIC_CLARITY_ID` | Analytics | Public | Optional | No | Public ID. |
| `NEXT_PUBLIC_TWITTER_HANDLE`, `NEXT_PUBLIC_FB_APP_ID`, `NEXT_PUBLIC_ENS_DOMAIN` | Metadata/social | Public | Optional | No | Public config. |
| `SEED_DATABASE` | Seed guard | Server only | Optional | No | Seed script control; not production run by R-06. |

## 3. Security architecture classification

| Area | Finding | Status |
|---|---|---|
| XSS | JSON-LD serialized via `serializeJsonLd`; blog HTML sanitized with DOMPurify via `<SafeHtml>`; ReactMarkdown path for markdown; CSP blocks objects/frames/attributes; residual `'unsafe-inline'` script source (F-015). | **PASS WITH LIMITATION** |
| SSRF | URL validation (`lib/safeUrl.ts`) checks HTTPS, DNS/public IPs, redirects, pins host; image hosts allowlist. Tests pass. | **PASS** |
| Auth/session | Supabase verified claims; proxy protects routes; server actions check auth; no client-role trust. Residual bootstrap email-only/hard-coded fallback (F-036) and no live owner session (F-028). | **PASS WITH LIMITATION** |
| Admin authorization | Central `requireAdmin`, admin-status endpoint, ID-bound client state, all admin pages/actions guarded. R-06 fixed admin action bugs. | **PASS WITH LIMITATION** |
| Booking/UTR | Zero platform fee/0% commission policy; guests pay hosts directly by UPI; UTR is a reference only; host confirms independently; DB unique rules in migrations; R-06 stops ledger deletion. | **PASS WITH LIMITATION** (no live DB concurrency test in R-06) |
| Database/RLS | Production broad grants/RLS gaps, pending migrations, drift, no backup (F-025–F-027). | **PARTIAL / BLOCKED** |
| AI | Server-only key; authenticated endpoints with rate limits/quotas; bounded tool schemas; no arbitrary SQL/network; no auto payment/booking confirmation. | **PASS WITH LIMITATION** |
| Media | Host allowlist, MIME/size admin check; unsigned Cloudinary preset and missing genuine covers remain (F-021, F-029). | **PARTIAL** |
| CSRF | Next server actions same-origin built-ins; API routes rely on SameSite cookies; no explicit custom API Origin check (F-013). | **PARTIAL / RESIDUAL** |
| Cron | `checkCronAuth` fail-closed timing-safe; replay/duplicate protections in routes/repos inspected. | **PASS** |
| Secrets | No secret values exposed in repo/reports/commands; server-only boundaries maintained. | **PASS** |
| Legacy architecture | All Firebase runtime use removed/classified; docs/compat fields remain intentionally. | **PASS** |

## 4. Residual register

- F-013 explicit API Origin validation not added.
- F-015 CSP nonce not added (CDN trade-off).
- F-021 Cloudinary unsigned preset.
- F-036 bootstrap admin fallback/email-only trust.
- F-025/F-026/F-027 production database/backup/platform blockers.
- F-040 runtime log visibility limited.

## 5. Verdict

**PASS WITH LIMITATION** for repository security architecture after `fc975e4`; **not** accepted for production until the residual owner/platform/database blockers are closed and the R-06 branch passes CI and is reviewed/deployed.
