# R-07 — Administrator authorization security review

Date: 2026-12-23
Scope: every administrator page, Server Action, admin API route, proxy gate,
role helper, audit helper, role grant/revoke, moderation and claim review.

## 1. Authorization contract (single server authority)

`lib/adminAuthorization.ts` is now the only entry point for administrator
authorization. Every admin surface calls `authorizeAdmin({ risk })`.

| Step | Behaviour |
| --- | --- |
| Session | `lib/auth.verify()` verifies the Supabase claims **and** the Auth user record; the profile mirror must succeed or the request fails closed (503). |
| Role | `authUser.app_metadata.role` is authoritative. A stale JWT claim can no longer keep a demoted administrator working. Only the exact string `admin` grants admin. |
| Bootstrap | `ADMIN_EMAIL` still works as break-glass, but only with a confirmed Auth email. |
| Risk | `read` (dashboards, lookups), `moderate` (reversible updates), `high` (privilege, ownership, hard delete, money, publication). |
| MFA | High-risk needs `aal2` when the account has a verified MFA factor, or when `ADMIN_REQUIRE_MFA=true`. AAL is read from the verified JWT. |
| Audit | High-risk role changes write a mandatory `*.requested` row before any change and an outcome row after it; `*.failed` plus compensation on error. |
| CSRF | Admin API writes reject a cross-origin `Origin` or `Sec-Fetch-Site: cross-site` before authentication. Server Actions rely on Next.js origin checking plus SameSite=Lax cookies. |

## 2. Role matrix

| Actor | Admin pages (read) | Moderate actions | High-risk actions | Admin API | Claim approval |
| --- | --- | --- | --- | --- | --- |
| Anonymous | 404 / redirect | denied | denied | 401 | denied |
| Customer | 404 | denied | denied | 401 | denied |
| Host | 404 | denied | denied | 401 | denied |
| Admin (AAL1, no MFA enrolled) | allowed | allowed | allowed, audited with `mfaEnforced:false` | allowed | allowed, audited |
| Admin (MFA enrolled, AAL1) | allowed | allowed | **denied `MFA_REQUIRED`** | allowed | **denied** |
| Admin (AAL2) | allowed | allowed | allowed | allowed | allowed |
| Deleted profile | fails closed | fails closed | fails closed | 503 | fails closed |

`ADMIN_REQUIRE_MFA=true` makes every high-risk action require AAL2 even when
the account has no enrolled factor.

### Risk classification

| Surface | Risk |
| --- | --- |
| `/admin`, `/admin/leads`, `/admin/venue-claims`, `/admin/error-logs`, `/admin/add-venue`, `/admin/press-desk`, `/admin/team` render | read |
| Lead ping (`PATCH /api/admin/leads`), venue status, featured flag, price edit, booking status | moderate |
| Admin role grant/revoke, host role grant, claim approval, claim reset, venue verified flag, venue/blog/booking hard delete, booking amount, announcement publish, blog takedown, error-log delete/clear | high |

## 3. Threat model and residual controls

| Threat | Control | Evidence |
| --- | --- | --- |
| UI-only hiding | Every action re-authorizes on the server with the live role. | `authorizeAdmin` in all actions; tests assert zero writes when denied. |
| Forged claims / `user_metadata` | Only `app_metadata` from the Auth record is authority; `user_metadata` ignored. | `lib/auth.test.ts`, `app/actions/admin.test.ts` forged-field test. |
| Stale JWT after demotion | Live Auth record read on every privileged request; proxy also uses the live record. | `lib/auth.test.ts` stale-claim test. |
| Deleted profile | Profile mirror failure blocks the caller. | `lib/auth.test.ts`. |
| Malformed role | Non-exact values are not admin. | `lib/auth.test.ts` matrix. |
| Admin self-promotion | Caller must already be an admin; self-revoke blocked; bootstrap account cannot be demoted. | `app/actions/admin.test.ts`. |
| Host self-claim | Claim requests never assign ownership; only an admin decision transfers it, with an evidence reference. | `app/actions/venueClaims.ts` (unchanged logic, now high-risk). |
| Concurrent revoke during action | Role is re-read inside the mutation; if the role already changed the action is a no-op. | `app/actions/admin.test.ts` idempotent/concurrent case. |
| Audit storage failure | Intent row first; outcome failure reverts the Auth change and records `*.failed`. Failures never leave an unaudited privilege grant. | `app/actions/admin.test.ts` audit-failure tests. |
| Partial commit | Auth and mirror changes are compensated; DB-backed mutations already run in one transaction with `auditTx`. | repo tests + new tests. |
| CSRF / wrong origin | Cross-origin admin writes rejected before auth. | `lib/adminAuthorization.test.ts`, `app/api/admin/leads/route.test.ts`. |
| Direct API bypass | Route handlers authorize independently of the UI. | route tests (401 anonymous, no DB access). |
| MFA downgrade | Once an admin enrolls a factor, high-risk actions require AAL2. | MFA policy tests. |
| User enumeration | Email lookup is admin-only; audit rows use target UID, not email. | tests assert audit row has no target email. |

## 4. Code changes

| File | Change |
| --- | --- |
| `lib/adminAuthorization.ts` (new) | Single contract, pure MFA policy, cross-origin guard. |
| `lib/auth.ts` | Live-role authority, AAL/AMR/MFA state on `Caller`, `requireAdmin({minAssurance})`. |
| `lib/audit.ts` | `auditMandatory()` and explicit `ip`/`userAgent` support. |
| `app/actions/admin.ts` | Risk-based authorization; role change with intent/outcome audit and compensation; announcement audit with rollback; admin-created venue and claim reset are high-risk. |
| `app/admin/page.tsx` | One guard per risk; high-risk on deletes, verification, publish, booking amount; blog publish/takedown audited. |
| `app/admin/{add-venue,error-logs,venue-claims,team}` | Contract guard; error-log deletes audited; role UI requires a reason. |
| `app/actions/{venue,blog,venueClaims}.ts` | Contract guard; blog takedown audited. |
| `app/api/admin/leads/route.ts` | Contract guard plus cross-origin rejection on PATCH. |
| `app/api/auth/admin-status/route.ts`, `proxy.ts` | Contract / live-role gate. |

## 5. Test evidence

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npx vitest run` | 81 files passed, 670 tests passed, 11 skipped |
| `npm run build` | success |
| `npm run lint` | 0 errors, 77 warnings (pre-existing) |
| New security tests | `lib/adminAuthorization.test.ts`, extended `lib/auth.test.ts`, `app/actions/admin.test.ts`, `app/api/admin/leads/route.test.ts`, `app/admin/page.test.ts` |
| E2E / Deno | not run in this environment (no PostgreSQL, no browser stack). Not claimed as passing. |

## 6. Operations that still need manual owner approval

1. **Enroll MFA** (TOTP) for every admin account in the Supabase dashboard, then set `ADMIN_REQUIRE_MFA=true` in production. Until then, high-risk actions by accounts without MFA are allowed and audited with `mfaEnforced:false`.
2. **Remove the hard-coded fallback** `therealabhijeetjain@gmail.com` from `lib/authCookies.ts` after confirming the production `ADMIN_EMAIL` value. Not changed here: it is the only break-glass path and the environment value is not visible from this workspace.
3. **Protect `main`** in GitHub: require a pull request, at least one review, passing CI, no force-push and no deletion. This is a repository setting; it was not changed.
4. **Rotate** the Supabase service-role key if it was ever shared outside the project secret store. Not changed here.
5. **Review audit retention**: `audit_log` rows are purged after 365 days by `lib/retention.ts`. Confirm that window with counsel.

## 7. Limits of this review

- No live Supabase, database or browser session was available. The tests use mocks for Auth and the database.
- Admin role changes and their audit rows were not exercised against a real deployment.
- `/api/verify-blog` and `/api/enhance-listing` are authenticated-user AI endpoints with per-user and per-IP rate limits and no privileged writes; they are outside the admin surface and were left unchanged.

## Break-Glass Recovery (Role Grant/Revoke Now Require AAL2 In Every Case)

As of this change, `setAdminClaim`, `setHostRole` and `removeAdminClaim` call
`authorizeAdmin({ risk: "high", minAssurance: "aal2" })`. A password-only
(AAL1) session is rejected with `MFA_REQUIRED`, even when the account has no
enrolled MFA factor. This closes the gap where high-risk role changes ran
for password-only sessions.

### Enrol MFA (normal path)
1. Sign in to the admin account.
2. Enrol a TOTP factor in Supabase Auth (Dashboard → Authentication → MFA).
3. Complete one sign-in that reaches AAL2.
4. Only then can role grants/revokes run.

### Break-glass when no admin has AAL2
1. Use the bootstrap `ADMIN_EMAIL` account. It is checked first in
   `removeAdminClaim` and cannot be demoted via the API.
2. If the bootstrap account also lacks MFA, promote a recovery account
   directly in the Supabase Auth dashboard:
   - Supabase Dashboard → Authentication → Users → select user →
     App Metadata → set `{"role":"admin"}`.
   - This write requires the service-role key / dashboard access, which is
     the break-glass channel. Record the change in the audit log manually.
3. Enrol MFA on the recovery account, sign in at AAL2, then use the normal
   team UI to repair roles.
4. After recovery, set `ADMIN_REQUIRE_MFA=true` and confirm every admin has
   a verified factor. Remove any temporary dashboard edits.

### Notes
- Role changes are still audit-first (`*.requested`), then mutation, then
  outcome row, with Auth revert + `*.failed` row on error.
- The bootstrap admin email cannot be revoked via the API (by design).
- No production admin assignments were changed by this code change.
