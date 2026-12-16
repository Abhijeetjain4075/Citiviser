# R-06.1 Production Runtime Evidence

**Date:** 2026-12-16 (read-only checks performed during this session)
**Production URL:** `https://citiviser.vercel.app`
**Observed production commit:** `499880ebf7a86f2bb2f6c43e36c115d3038cb459`
**Deployment:** `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` (READY, target `production`, promoted)
**Mutating requests:** none. No login, no admin session, no secrets printed.

## 1. Health and API

`GET /api/health` → `200 application/json`:

```json
{"ok":true,"uptime":2,"version":"499880e","checks":{"postgres":{"ok":true,"latencyMs":4}}}
```

- PostgreSQL reachable from production runtime.
- Reported version matches `main` commit `499880e`.
- `GET /api/venues?limit=1` → `200 application/json`; public venue catalogue is empty (consistent with F-038).
- `GET /api/auth/admin-status` (anonymous) → `401 application/json` (`{"isAdmin":false}` per R-06; anonymous rejection observed again).

## 2. Route smoke matrix

| Route | HTTP | Content type / result |
|---|---:|---|
| `/` | 200 | `text/html; charset=utf-8` |
| `/venues` | 200 | `text/html; charset=utf-8` |
| `/blog` | 200 | `text/html; charset=utf-8` |
| `/blog/citiviser-png-transition-advisory` | 200 | `text/html; charset=utf-8` |
| `/announcements` | 200 | `text/html; charset=utf-8` |
| `/robots.txt` | 200 | `text/plain; charset=utf-8` |
| `/sitemap.xml` | 200 | `application/xml` |
| `/feed.xml` | 200 | `application/rss+xml; charset=utf-8` |
| `/atom.xml` | 200 | `application/atom+xml; charset=utf-8` |
| `/host` | 200 | `text/html; charset=utf-8` |
| `/guest` | 307 | redirect to auth |
| `/notification` | 307 | redirect to auth |
| `/admin` (anonymous) | 307 | `location: /?auth=required&next=%2Fadmin` |
| `/nonexistent-xyz` | 404 | `text/plain; charset=utf-8` |
| `/journal/venue-guide-0.png` | 200 | `image/png` (placeholder cover) |

## 3. Sitemap observation

- `sitemap.xml` contains **131 `<loc>` entries**.
- **0** entries contain `/venues/` (no venue detail URLs published).
- Consistent with R-06 F-038; catalogue emptiness is a data/product condition.

## 4. Security headers observed on `/admin` redirect

- `content-security-policy`: `default-src 'self'`; connects limited to self, Supabase, Google APIs, Cloudinary, Groq, Sentry, Clarity; `script-src 'self' 'unsafe-inline' https://*.clarity.ms`; `script-src-attr 'none'`; `frame-ancestors 'none'`; `base-uri 'self'`; `object-src 'none'`; `upgrade-insecure-requests`.
- `strict-transport-security: max-age=63072000; includeSubDomains; preload`
- `x-content-type-options: nosniff`
- `x-frame-options: DENY`
- `location: /?auth=required&next=%2Fadmin`

## 5. Deployment metadata read-only

- Latest production deployment remains `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP` at `499880e` (READY, PROMOTED), consistent with `/api/health` version.
- A Vercel Preview deployment exists for branch `r06-final-acceptance-2026-12-16` at `44dd23f` (`dpl_F1HiGbUVbdUFHEcv6vLU6SW4Dsok`, READY/STAGED, target null). It is not production.
- R-06.1 did not deploy or promote anything.

## 6. Runtime log limitations

The Vercel deployment log sample available in R-06 was insufficient to attribute historical error groups; R-06.1 did not obtain a new comprehensive error-group export. F-040 remains a Verification Gap with current anonymous-request warnings only.

## 7. What this proves and does not prove

Proves:
- Production is serving `499880e`; public routes and health endpoint respond; Postgres connection healthy; anonymous admin entry is redirected with strict headers; placeholder journal asset served.

Does not prove:
- Authenticated owner/admin flows, write paths, booking/payment flows, or venue detail flows on production.
- Production schema/RLS/grants correctness or backup restorability.
- That the corrective branch build (`2006477`/report commit) is deployed — it is not.
