# R-05 Workstream A — Administrator Access Recovery

**Verdict: PARTIAL — code fix tested, production access not verified**

Branch: `freebuff/09ff0a730e71fab52c0318a2`
Base commit: `7e570228fe055d58f73bd73af9d74b2574a3c9ba`
Implementation commit: `dff10126f53b890527daf9f052be5d8b190f8afc`

## Baseline and production evidence (read-only)

- Production `https://citiviser.vercel.app/admin` (anonymous): `HTTP/2 307`, `location: /?auth=required&next=%2Fadmin`. This is expected proxy protection.
- Production `/api/health`: `{"ok":true,"version":"7e57022","checks":{"postgres":{"ok":true,...}}}`. Live code is `7e57022`, not this branch.
- Supabase project `ckdcdelruphylesnmwjv`, read-only query on `auth.users`:
  - email matches `therealabhijeetjain@gmail.com`
  - `email_verified = true`
  - `raw_app_meta_data->>'role' = NULL`
  - `raw_user_meta_data->>'role' = NULL`
- Vercel has two production-only sensitive entries: `ADMIN_EMAIL` and `Admin_Email`. Their values cannot be read safely through the connected Vercel tools (`decrypted:false`). Exact normalized value match and deployment runtime injection remain **UNVERIFIED**.
- Baseline defect: `app/admin/page.tsx` called `verifySuperAdmin()` in actions, but default `AdminDashboard` called `getGodModeData()` without first calling the guard.
- Baseline client mismatch: `AuthProvider` derived `isAdmin` only from `app_metadata.role`. A verified bootstrap `ADMIN_EMAIL` admin could pass server pages but failed client subpage gates.

## Implemented code corrections

1. `app/admin/page.tsx`: `AdminDashboard` now calls `await verifySuperAdmin()` before `getGodModeData()`. Failure renders `notFound()` and reads no admin rows.
2. `proxy.ts`: now uses shared `isBootstrapAdmin()` from `lib/authCookies.ts`. Matching normalizes case and whitespace, and requires `email_verified`.
3. `components/AuthProvider.tsx`: still derives immediate admin state from verified `app_metadata.role`. For bootstrap admins, it asks the server for status and never trusts client-supplied flags.
4. `app/api/auth/admin-status/route.ts`: server-only endpoint calls `requireAdmin()` and returns booleans only (`isAdmin`), with `Cache-Control: no-store`. It returns 401/403/503, fails closed on profile-mirror failure, and exposes no data.
5. Existing `requireAdmin()` remains the server authority. Server actions and admin APIs keep their independent guards. No proxy was disabled and `/admin` is not public.

No hardcoded admin email was added. Existing `app_metadata` multi-admin and verified-email bootstrap mechanisms are preserved. Profile mirroring still fails closed.

## Validation evidence

| Check | Command | Exit | Result |
|---|---|---|---|
| TypeScript | `npx tsc --noEmit` | 0 | pass |
| Lint | `npm run lint` | 0 | 0 errors, 73 existing warnings |
| Unit tests | `npx vitest run` | 0 | 59 passed / 1 skipped files; 462 passed / 7 skipped tests |
| Coverage | `npx vitest run --coverage` | 0 | 49.56% stmts, 49.17% branch, 44.15% funcs, 50.84% lines; thresholds pass |
| Production build | `npx next build` | 0 | pass |

Targeted admin tests passed: `lib/auth.test.ts` (13), `lib/authCookies.test.ts` (5), `app/admin/page.test.ts` (2), `app/api/auth/admin-status/route.test.ts` (4), plus existing `app/actions/admin.test.ts` (14) and `app/api/admin/leads/route.test.ts` (14).

Tested with synthetic identities: verified bootstrap admin, verified `app_metadata` admin, ordinary customer, unverified same-email account, misleading `user_metadata` role/isAdmin, missing/invalid session, profile-mirror failure, unauthorized page render and admin actions/APIs. Expired-session and live cookie persistence paths are covered only by existing Playwright spec design; **Playwright E2E was not run** because the local auth stub, PostgreSQL test database and browser setup were not available.

## Production approval required

Do not change production yet. The separate approval should cover:

1. Verified check of `ADMIN_EMAIL` value in a trusted runtime (boolean output only), and correction/rename of the duplicate `Admin_Email` only if approved.
2. Deploy/merge this branch to production after review.
3. If bootstrap value is missing or wrong, set the correctly named production `ADMIN_EMAIL` to the verified account, then redeploy.
4. Optional multi-admin hardening: use the existing audited `setAdminClaim` server path, not direct SQL on `auth.users`. Not required to activate bootstrap access, and not executed.

Rollback: if later deployed, redeploy the current production deployment `dpl_DRcA4ijDGGFSqND6r9ChKd6D2BuX` or revert commit `dff10126...`; no production data or auth metadata changes were made.

**Why not PASS:** a local build and tests do not prove production access. Production still runs `7e57022`, and the sensitive `ADMIN_EMAIL` value/runtime injection was not verifiable.
