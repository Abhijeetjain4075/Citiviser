# Auth and identity lifecycle — threat model, implementation and evidence

**Date:** 20 December 2026
**Branch:** `fix/auth-identity-lifecycle-2026-12-20` (from `origin/main` `02222d3`)
**Scope:** Supabase Auth → `public.users` identity mapping in the Next.js app.
**Production changes:** none. No secret was read, printed or changed. No account,
email, role or mapping was changed. No bulk reconciliation was run.

---

## 1. What was inspected

| Area | Files |
| --- | --- |
| Server authorization | `lib/auth.ts`, `lib/supabase/server.ts` |
| Token claim boundary | `lib/supabase/claims.ts` (new), `proxy.ts` |
| Profile mirror | `lib/supabase/mirror.ts` |
| OAuth / PKCE callback | `app/auth/callback/route.ts` |
| Account schema | `db/schema/users.ts`, migrations 0000, 0002, 0007, 0010, 0012, 0019 |
| Role changes | `lib/hostRole.ts`, `app/actions/venueClaims.ts` |
| Existing tests | `lib/auth.test.ts`, `lib/supabase/mirror.test.ts`, `tests/e2e/auth-boundary.spec.ts` |
| Open PRs | #123 (draft) `fix/auth-mirror-uid-conflict-fail-closed-2026-11-11` |

`main` and this branch were compared (`git diff 9ed4102 HEAD -- lib/auth.ts
lib/supabase/mirror.ts` was empty before the change), so the reviewed code is the
released code.

---

## 2. Identity contract

1. The signed Supabase access token is the only authentication source. The
   signature, expiry, issuer and audience are verified before any claim is used
   (`@supabase/ssr getClaims` + `acceptsSessionClaims`).
2. `sub` is the identity. The authoritative Auth user record (`getUser()`) must
   return the same `id`; its `email` and `email_confirmed_at` override the token.
3. `public.users.id` must equal the verified `sub`, and `public.users.supabase_uid`
   must be null or equal to it. One UID maps to at most one profile.
4. `role`, `is_admin` and `is_host` come from one function, `resolveRoles()` in
   `lib/authPolicy.ts`, using server-controlled `app_metadata` or the
   bootstrap-admin policy with a confirmed email. Every call site uses it, so the
   mirror cannot reach a different decision from the caller. `user_metadata` is never
   read for authorization.
5. A matching email or phone never merges identities. The mirror detaches a
   colliding contact field and keeps the verified flag closed.
6. A missing, stale, duplicated, deleted or ambiguous mapping fails closed with a
   typed error and a safe reconciliation path. It never produces a `Caller`.

---

## 3. Threat model

| # | Threat | Attack example | Control | Status |
| --- | --- | --- | --- | --- |
| T1 | Forged token | Edit `sub`/`role`, keep signature | RS256/HS256 verification in `getClaims` | Enforced; E2E |
| T2 | Expired token replay | Reuse a 1-hour token later | `exp` checked by SDK and by `acceptsSessionClaims` | Enforced; E2E |
| T3 | Foreign-project token | Sign a token with another project's key/`iss` | Exact `iss = <project>/auth/v1` | **Fixed**; was accepted |
| T4 | Cross-audience token | OAuth resource token with `aud = <resource>` | `aud` must contain `authenticated` | **Fixed**; was accepted |
| T5 | Subject-less token | Valid signature, no `sub` | Empty `sub` rejected in proxy + claims helper | **Fixed** |
| T6 | Privilege claim spoof | Set `user_metadata.role = admin` | Roles read only from `app_metadata` / verified bootstrap email | Enforced; unit |
| T7 | Stale privilege after email change | Change email, keep old token | Caller email and verified flag come from the Auth record | **Fixed**; unit + E2E |
| T8 | Email/verification downgrade | Remove email confirmation | Mirror syncs `email_verified = false` | **Fixed**; unit + DB |
| T9 | Deleted account resurrection | Sign in again after soft delete | `AccountDeletedError`; no row update | **Fixed**; unit + DB + E2E |
| T10 | UID claimed by a legacy profile | Legacy row holds the new UID | `IdentityMappingConflictError("ambiguous_uid")`, no insert | **Fixed** (from PR #123, extended); unit + DB + E2E |
| T11 | Two profiles for one UID | Two app instances insert at once | App preflight + partial unique index | **Fixed**; DB + E2E concurrency |
| T12 | Canonical row stores another UID | `id = A`, `supabase_uid = B` | `canonical_mismatch` error before write | Enforced; unit + DB |
| T13 | Email merge | Legacy profile owns the email | New profile created with email detached; never merged | Enforced; unit + DB |
| T14 | Case/space email duplicate | `A@x.test` and ` a@x.test ` | Normalized unique index + preflight | **Fixed**; DB |
| T15 | Provider error with a code | Cancelled consent plus `code` | Provider error wins; code not exchanged | **Fixed**; unit |
| T16 | Callback open redirect | `next=https://evil.test` | `safeNextPath` + configured origin only | Enforced; unit |
| T17 | Profile sync outage treated as success | DB down during sign-in | `PROFILE_SYNC_UNAVAILABLE` 503, no caller | Enforced; unit |
| T18 | Ambiguous mapping rendered as a normal page | Signed in with a conflicting mapping | Proxy passes, then API returns 409; server actions fail closed | Enforced; E2E |

### Role boundaries

| Actor | `app_metadata.role` | `requireAuth` | `requireAdmin` | `requireHostOrAdmin` |
| --- | --- | --- | --- | --- |
| customer | `customer` | pass | 403 | 403 |
| host | `host` | pass | 403 | pass |
| admin | `admin` | pass | pass | pass |
| bootstrap admin | any | pass | pass only with confirmed email | pass |
| forged `user_metadata.role=admin` | `customer` | pass as customer | 403 | 403 |

A host promotion writes `app_metadata.role = host` through the service-role
admin client and then the mirror, and never downgrades an admin
(`lib/hostRole.ts`). Verified-email checks re-read the Auth record before a claim
is approved.

---

## 4. Changes

### 4.1 `lib/supabase/claims.ts` (new)

`acceptsSessionClaims(claims, supabaseUrl)` requires a non-empty `sub`, exact
`iss`, `aud` containing `authenticated`, and a numeric future `exp` (5 s leeway).
`getClaims` verified only the signature and expiry, so T3/T4 were live gaps.
Applied in `lib/supabase/server.ts` (`getServerClaims`) and `proxy.ts`.

### 4.2 `lib/auth.ts`

- Email and verification come from the Auth user record, not the token.
- Bootstrap-admin matching uses that authoritative email.
- Typed mapping:
  - `IdentityMappingConflictError` → `IDENTITY_REVIEW_REQUIRED` (API 409)
  - `AccountDeletedError` → `ACCOUNT_DELETED` (API 403)
  - other mirror failures → `PROFILE_SYNC_UNAVAILABLE` (503, unchanged)
- Logs contain no UID, email, phone or SQL. When two lines must be correlated, use `correlationId()` from `lib/logPrivacy.ts` (a stable, non-reversible digest). `lib/supabase/mirror.test.ts` asserts that the raw UID never reaches a warning line.

### 4.3 `lib/supabase/mirror.ts`

- Rejects a UID attached to another profile, or to two profiles, before any write.
- Rejects a soft-deleted canonical profile without modifying it.
- Rejects a canonical row whose stored UID differs from its primary key.
- Syncs `email_verified` from the Auth record on every sign-in.
- Adopts a changed verified email only when no other profile owns it; otherwise
  keeps the old email, drops the verified flag, and logs only booleans.
- Detaches a colliding email and phone independently (an earlier version dropped
  the email when only the phone collided — found by a failing test and fixed).
- Keeps the concurrent-insert retry with contact fields detached.

### 4.4 `proxy.ts`

- Uses the shared claim boundary (issuer, audience, subject, expiry).
- `getUser()` must still return the same `sub`; email and verification are taken
  from that record.

### 4.5 `app/auth/callback/route.ts`

- A provider error now wins over a code in the same request (previously the code
  was still exchanged after `access_denied`).
- Typed cookie adapter (removed `any`).

### 4.6 Database

- `db/migrations/0019_identity_mapping_uniqueness.sql`: preflight aborts on
  duplicate normalized UID or email claims, then creates
  `users_supabase_uid_unique_idx` on `btrim(supabase_uid)` and
  `users_email_normalized_unique_idx` on `lower(btrim(email))`. Partial
  (`IS NOT NULL`), idempotent, forward-only, no data change, no down migration.
- `db/schema/users.ts` declares both indexes.
- `db/migrations/meta/_journal.json`: idx 19, `when 1797700000000`.

---

## 5. Tests and observed results

All commands ran against a disposable local PostgreSQL 16.11 on
`127.0.0.1:55432` and the local Supabase Auth stub. Nothing pointed at
production.

### 5.1 Unit suite (Vitest)

```
npx vitest run
Test Files  74 passed | 3 skipped (77)
Tests       590 passed | 20 skipped (610)
```

New/updated files:

| File | Tests | Covers |
| --- | --- | --- |
| `lib/supabase/claims.test.ts` (new) | 7 | issuer, audience, subject, expiry, malformed |
| `lib/auth.test.ts` | 21 | stale email, downgrade, 409/403 mapping, roles, outage |
| `lib/supabase/mirror.test.ts` | 14 | create, collisions, race, refresh, deleted, ambiguous, mismatch |
| `app/auth/callback/route.test.ts` (new) | 6 | exchange, origin, safe `next`, provider error, no leak |
| `db/migrations/0019_identity_mapping_uniqueness.test.ts` (new) | 4 | journal, preflight order, indexes, no destructive SQL |

### 5.2 Database integration (real PostgreSQL)

```
IDENTITY_DB_TESTS=1 DATABASE_URL=postgres://postgres@127.0.0.1:55432/citiviser_identity \
  npx vitest run lib/supabase/identity.integration.test.ts
Test Files  1 passed (1)
Tests       9 passed (9)
```

Cases: duplicate UID insert → `23505` on `users_supabase_uid_unique_idx`;
case/space email duplicate → `23505` on `users_email_normalized_unique_idx`;
8 concurrent first sign-ins → one row; two UIDs racing for one email → two rows,
one email; legacy UID claim → conflict, no row; canonical mismatch; deleted
profile unchanged; stale verified flag cleared; verified email change adopted;
collision keeps the old email. The suite refuses any non-loopback
`DATABASE_URL`.

### 5.3 Auth E2E (real Next server, real JWT verification, real DB)

```
E2E_AUTH_STUB=1 ... PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
  npx playwright test tests/e2e/auth-boundary.spec.ts
17 passed (3.0s)
```

| Case | Observed |
| --- | --- |
| Anonymous → `/guest` | 307 to sign-in with `next=/guest` |
| Customer → `/guest` | 200 |
| Customer → `/admin` | redirect to sign-in |
| Admin → `/admin` | 200 |
| Admin API anonymous / admin | 401–403 / 200 |
| Host → `/host/listings` | 200 |
| Forged signature | rejected |
| Expired token | rejected |
| Wrong issuer | rejected (**failed before the fix**) |
| Wrong audience | rejected (**failed before the fix**) |
| Empty subject | rejected |
| Email change after sign-in | DB email = new Auth email, verified true |
| Legacy UID claim | 409 `IDENTITY_REVIEW_REQUIRED`, no profile created |
| Deleted profile | 403 `ACCOUNT_DELETED`, `deleted_at` and `is_host` unchanged |
| 5 concurrent first requests | one profile, `supabase_uid = sub` |
| Two devices, one signed out | other device still 200; signed-out jar redirected |

### 5.4 Migration replay and preflight

```
npx tsx scripts/migrate.ts   → 20 applied, 0 already present
npx tsx scripts/migrate.ts   → 0 applied, 20 already present
```

With one UID on two profiles:
`✗ Migration failed: identity preflight: 1 Supabase UID value(s) are attached to more than one profile...`

With `Case@Example.test` and ` case@example.test`:
`✗ Migration failed: identity preflight: 1 email value(s) are claimed by more than one profile...`

After removing the test rows: `1 applied, 19 already present`, then
`0 applied, 20 already present`. Neither failure created an index or changed a row.

### 5.5 Static checks

```
npx tsc --noEmit        → exit 0
npx eslint <changed>    → 0 errors, 0 warnings
npm run build           → exit 0
```

### 5.6 Failures found and fixed during this work

1. A phone-only collision also detached the email (unit test failed → fixed).
2. A provider error plus a code still exchanged the code (callback test failed
   → fixed).
3. Wrong-issuer and wrong-audience tokens were accepted (E2E failed → fixed with
   `claims.ts`). This was a real authentication gap, not a test problem.

---

## 6. Relationship to open PR #123

PR #123 (`fix/auth-mirror-uid-conflict-fail-closed-2026-11-11`, draft, unmerged)
introduced `IdentityMappingConflictError`, a UID collision scan and a 409 path.
That idea is correct and is kept here. This branch was built from current `main`
and extends it with: deleted-account handling, canonical mismatch, authoritative
email/verification sync, claim issuer/audience enforcement, the callback error
fix, database uniqueness plus preflight, and integration/E2E coverage. PR #123
should be closed as superseded after this branch merges; merging both would
conflict in `mirror.ts` and `auth.test.ts`.

---

## 7. Migration requirements and production risk

1. Apply `0019` only after a backup and an isolated restore drill (see
   `BACKUP_RECOVERY_AUDIT_2026-12-20.md`).
2. The preflight aborts if production already contains a UID shared by two
   profiles, or an email shared by two profiles (case/space-insensitive). The
   audit evidence says duplicate UID linkage existed historically, so **assume
   this migration will abort until the crosswalk is reconciled**. An abort is the
   safe outcome: it changes nothing.
3. PR #134 also adds a `0019` migration (`0019_align_legacy_nullability`). Both
   cannot keep the same number. Whichever merges second must renumber to `0020`
   and update its journal entry and CI count. This branch's CI expects 20
   migrations; with #134 merged it becomes 21.
4. No type or column change is needed for this work.

---

## 8. Unresolved legacy accounts (production, read-only evidence)

From the 20 December baseline: 13 `public.users` rows, 2 canonical
(`id = supabase_uid`), 11 non-canonical; 5 `auth.users`. Therefore at least 8
profiles have no Auth identity, and 11 profiles do not satisfy the canonical
mapping. Every account-scoped MCP read and write fails closed for them.
No row was changed or migrated here.

Operator procedure: `docs/IDENTITY_MIGRATION_RUNBOOK.md` → "Operator-only
reconciliation procedure".

---

## 9. Residual risks and unverified items

- Real Supabase issuer is assumed to be `<project-url>/auth/v1` and the audience
  `authenticated`. This matches GoTrue and the project's earlier token inspection,
  but it was not re-observed against production in this task. Verify one real
  token's `iss`/`aud` before release; a wrong assumption signs everyone out (fail
  closed, not open).
- The Auth Custom Access Token Hook and `app_metadata` values are controlled in
  the Supabase dashboard and cannot be read through the connected tools.
- The MCP Edge Function has its own verifier and crosswalk; it was not changed.
  It already fails closed on non-canonical profiles.
- Email OTP and Google sign-in were verified at the code and callback level, not
  against the real providers (no production credentials used).
- There is no in-app account-deletion action. Deletion is an operator action that
  sets `deleted_at`; the new gate prevents resurrection if it happens.
- Browser-rendered UI was not inspected. The E2E suite uses HTTP request
  contexts, so it proves status codes and the database, not visual output.

---

## 10. Production steps that need separate approval

1. Back up production and prove a restore (paid or approved process; Free plan has
   no backups).
2. Reconcile duplicate UID/email claims using the runbook.
3. Deploy this branch.
4. Apply migration `0019` with `npm run db:migrate` and watch the preflight.
5. Verify one real token's `iss`/`aud`; then sign in as a test customer, host and
   admin and repeat the auth E2E cases against the deployment.
6. Only then enable the MCP OAuth client allowlist (separate task).

No step above was performed.
