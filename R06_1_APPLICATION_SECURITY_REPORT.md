# R-06.1 Application Security Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Scope:** Application authentication, authorization, input boundaries, headers, and dependency security touched by R-06.1.

## 1. Changes affecting security posture

1. **Verified bootstrap email:** `lib/auth.ts` and `proxy.ts` now require the signed identity's verified email claim before granting bootstrap-admin status by matching `ADMIN_EMAIL`. Unverified email strings no longer satisfy bootstrap admin.
2. **No client-owned trust elevation:** Admin cannot publish a venue it owns by faking ownership; seeds are unclaimed/ownerless/unverified; verify requires an explicit reason.
3. **Admin booking transitions restricted:** only cancel active bookings from admin; terminal bookings cannot be reopened; reasons required.
4. **Payment evidence integrity:** archive preserves ledger status and rows; ledger rows are never deleted; amount changes only before payment evidence.
5. **Transactional audit:** financial/admin mutations fail closed if audit insert fails (`auditTx` throws inside transaction).
6. **Error surfaces:** `getGodModeData` no longer masks database errors as empty data.
7. **Dependency override exercised:** `css-what@8.1.0` compatibility through Cheerio is tested; both dependency audit gates pass locally.

## 2. Read-only production checks (2026-12-16)

- `/api/health` → 200 JSON, PostgreSQL healthy, version `499880e`.
- `/admin` anonymous → 307 to `/?auth=required&next=%2Fadmin`.
- `/api/auth/admin-status` anonymous → 401 JSON.
- Security headers present on `/admin`: strict CSP (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `script-src-attr 'none'`, `upgrade-insecure-requests`), `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.
- No secret values were read or printed. No production write or auth bypass was attempted.

## 3. Local security-related checks

- `npm audit --omit=dev --audit-level=moderate` → exit 0.
- `npm audit --audit-level=high` → exit 0.
- `npm run type-check` → exit 0.
- `npm run lint` → exit 0 (0 errors, 73 warnings).
- `npm run build` → exit 0.
- Auth/security tests pass within the 493-test suite, including new unverified-bootstrap test and CSS selector rejection tests.
- `lib/cssWhatCompatibility.test.ts` confirms malformed CSS selectors throw instead of mis-matching.

## 4. Residual security findings (not closed by R-06.1)

| Finding | Status | Reason |
|---|---|---|
| F-013 CSRF/Origin validation | Partial | No new explicit Origin middleware added; relies on Next Server Actions and Supabase cookie defaults. Owner/engineering decision needed. |
| F-015 CSP `'unsafe-inline'` scripts | Open (product residual) | Nonce effort conflicts with current caching; unchanged. |
| F-021 Unsigned Cloudinary preset | Open | Owner/secret action; quota abuse risk remains. |
| F-022 Supabase Auth config | Open | Owner console access needed; site URL/redirect/email confirmation/captcha unknown. |
| F-023 DB TLS enforcement | Open | No prod DB access; ensure `sslmode=require` retained. |
| F-024 DB network restrictions | Open | No fixed Vercel egress; owner decision. |
| F-025/F-027 Production schema and grants | Open | Migrations `0007`–`0011` pending, least-privilege grants not applied; production unchanged. |
| F-036 Bootstrap fallback/aliases | Partial | Verified-email requirement added; hard-coded fallback/legacy env aliases remain until owner policy decision. |
| F-039 `main` branch protection | Open | GitHub settings not changed; owner action. |

## 5. Verification gaps

- No authenticated production owner session; admin-only API and page authorization on production was not verified beyond anonymous rejection.
- No production DB credential; RLS/grants behavior could not be re-measured live.
- Browser E2E was not run locally; exact-branch CI result is reported separately.

## 6. Verdict

Application security is improved on the corrective branch and local gates pass. Production hardening (Supabase settings, DB grants/RLS, TLS/network, branch protection, signed media) remains owner-blocked.
