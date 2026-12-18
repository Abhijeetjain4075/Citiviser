# R-06 Production Runtime Acceptance Report

**Date:** 2026-12-16
**Domain:** `https://citiviser.vercel.app`
**Repository:** `AbhijeetJain4075/Citiviser`

## 1. Deployment attribution

| Check | Evidence |
|---|---|
| GitHub `main` HEAD | `499880ebf7a86f2bb2f6c43e36c115d3038cb459` (`499880e`) |
| Vercel latest production deployment | `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` |
| Deployment state | `READY` / `PROMOTED`, alias assigned |
| Deployment git SHA | `499880e` |
| Previous deployments observed | `900a079`, `8659ffb`, `c310ff3`, `4a0d923` |
| Health version reported live | `"version":"499880e"` |
| Vercel project | `citiviser` (`prj_yEpuvv7L6lCZmsYYtpCiryaVZEzG`), team `team_sZFpcYjSuzfcIK9DpF1kTAYu` |

The live deployment matches `main` at `499880e`. It does **not** include R-06 branch commit `fc975e4` (deployment not allowed by prompt). Historical runtime errors from older deployments must not be attributed to this SHA without evidence.

## 2. Read-only route smoke tests

| Path | Status | Content-Type / size | Notes |
|---|---:|---|---|
| `/` | 200 | `text/html`, 109,346 bytes | Marketplace home; CSP/HSTS/security headers present; `x-vercel-cache: HIT`, prerendered |
| `/venues` | 200 | `text/html`, 43,458 bytes | Directory loads; no `href="/venues/..."` venue links found |
| `/api/venues?limit=1` | 200 | JSON | `{"venues":[]}` — no public published claimed venues |
| Representative venue detail | **Not tested** | — | Sitemap has 0 venue-detail URLs; API inventory empty |
| `/blog` | 200 | `text/html`, 243,406 bytes | Journal index loads |
| `/blog/citiviser-png-transition-advisory` | 200 | `text/html`, 93,954 bytes | Representative published article renders |
| `/announcements` | 200 | `text/html`, 38,841 bytes | Loads |
| `/robots.txt` | 200 | `text/plain`, 4,664 bytes | Public/SEO routes allowed; `/guest` disallowed in head |
| `/sitemap.xml` | 200 | `application/xml`, 24,944 bytes | 131 URLs: 122 blog detail + 1 `/blog` + static pages; **0 venue-detail URLs** |
| `/feed.xml` | 200 | RSS, 107,525 bytes | Loads |
| `/atom.xml` | 200 | Atom, 58,897 bytes | Loads |
| `/api/health` | 200 | JSON | `{"ok":true,"uptime":93,"version":"499880e","checks":{"postgres":{"ok":true,"latencyMs":4}}}` (uptime varies); no DB internals/secrets exposed |
| `/admin` (anonymous) | 307 | `text/plain` redirect | `location: /?auth=required&next=%2Fadmin` — denial only, **not** proof admin access works |
| `/api/auth/admin-status` (anonymous) | 401 | JSON | `{"isAdmin":false}` — denial only |
| `/host` | 200 | HTML | Public host landing; protected subroutes (`/host/listings`, `/host/bookings`, `/host/quote`) redirect anonymously |
| `/guest` (anonymous) | 307 | redirect | Sign-in required |
| `/notification` (anonymous) | 307 | redirect | Sign-in required |
| `/nonexistent-xyz` | 404 | `text/plain`, 9 bytes | Real 404 |
| `/journal/venue-guide-0.png` | 200 | `image/png`, 16,021 bytes | Local placeholder (not genuine editorial media) |

## 3. Security headers observed

On `/` and `/admin` responses, production includes:

- `Content-Security-Policy` with `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `script-src-attr 'none'`, `upgrade-insecure-requests`; `script-src` includes `'unsafe-inline'` (residual F-015).
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictions, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Embedder-Policy: credentialless`, `Cross-Origin-Resource-Policy: same-site`.

## 4. Runtime logs and error attribution

Tool: connected Vercel integration `VERCEL_GET_DEPLOYMENT_LOGS2` for deployment `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP`.

- First call failed with integration service error; retry returned 50 log rows.
- Only returned entry in preview: deployment `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP`, timestamp `1797397792550` = 2026-12-16T05:09:52.550Z, domain `citiviser.vercel.app`, source `function`, level `warn`, method `GET`, path `/api/auth/admin-status`, responseStatusCode `-1`, message `[auth] requireAdmin denied at verify: UNAUTHENTICATED`.
  - Attribution: this matches the R-06 anonymous admin-status smoke request made at that time. It is expected anonymous denial, not an admin failure on an authenticated session.
- Historical observations (host-booking errors, contact-delivery configuration errors, Groq model 404, Node deprecation warnings) were **not present** in the returned 50-row sample. They cannot be declared fixed or reproduced from this evidence. Full log/error-group access is a Verification Gap (F-040).
- No provider credentials, booking records, email configuration, or model settings were modified.

## 5. Authenticated production verification limitation

No valid authorized owner browser session was available, and credentials/cookies/tokens were not requested or printed. Therefore:

- `/admin` authenticated render and admin actions were **not** tested live.
- `/api/auth/admin-status` success state `{"isAdmin":true}` was **not** observed live.
- Admin action fixes in `fc975e4` are verified only by code/tests/typecheck, not production runtime.

## 6. Production data observation

- Public directory API returns an empty list and sitemap has no venue-detail entries. This is consistent with the documented rule that public listings must be host-claimed and published. It means a representative venue-detail page could not be smoke-tested and indicates the live marketplace currently has no public claimed inventory (F-038). Owner should confirm whether this is intended.

## 7. Verdict

**PARTIAL.** The latest production deployment is `READY`, matches `main` `499880e`, reports healthy PostgreSQL in `/api/health`, serves public/static routes with correct status and security headers, and denies anonymous admin routes correctly. Production readiness is **not** established: authenticated admin behavior is unverified, public venue inventory is empty, runtime log coverage is limited, and the R-06 fixes are not deployed.
