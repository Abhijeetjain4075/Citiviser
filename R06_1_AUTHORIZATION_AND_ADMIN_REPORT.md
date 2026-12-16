# R-06.1 Authorization and Admin Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Scope:** F-036 (bootstrap trust), F-043 (booking transitions), F-047 (venue trust), F-048/F-049 (admin audit and error handling), F-028 (production admin verification gap).

## 1. Admin bootstrap hardening (F-036)

- `lib/auth.ts` and `proxy.ts` now require the verified email claim from the signed identity before email-based bootstrap admin is granted. An email string alone, without a verified claim, is not sufficient.
- The bootstrap allowlist logic still accepts `ADMIN_EMAIL`, legacy aliases (`Admin_Email`, `admin_email`, `NEXT_PUBLIC_*` variants are disabled/legacy), and the hard-coded owner fallback. Removing those requires the owner to confirm the production env policy and break-glass account; they remain F-036 owner action.
- No unsigned client-controlled admin flag was introduced; server paths continue to rely on Supabase/JWT verified claims.
- Test added in `lib/auth.test.ts` for unverified bootstrap email rejection.

## 2. Admin booking authority (F-043)

New `lib/bookingStateMachine.ts`:
- Administrators may only cancel a booking that is active (`slot_locked`, `utr_submitted`, `confirmed`).
- Administrators cannot confirm a booking, cannot reopen a terminal (`cancelled`, `rejected`, `completed`, archived/deleted) booking, and cannot bypass host/guest transitions.
- Every admin status change requires a non-empty reason.
- `updateBookingStatus` runs inside `dbAtomic`, applies the policy, burns an unverified UTR (`rejected`) on cancel when ledger evidence exists, preserves verified payment evidence, reconciles the lead, and writes `auditTx` inside the same transaction.
- Lock order is fixed: booking → ledger → lead.

Evidence: `db/repo/bookings.admin.test.ts` 8 tests, `app/actions/booking-lock-order.test.ts`, `quote-lock-order.test.ts`, real PG concurrency test.

## 3. Admin venue trust (F-047)

- `adminCreateVenue` and the admin quick-add form create venues as `status="unclaimed"`, `ownerUid=null`, `verified=false` — not admin-owned published venues.
- `updateVenueStatus` is transactional with `auditTx`; publishing requires a genuine non-admin `ownerUid`. Publishing no longer silently sets `verified=true`.
- Verify requires an explicit reason of at least 8 characters; UI inputs were added for booking status/amount and venue verify reason.
- `createVenue` accepts nullable `ownerUid` so unclaimed seeds are representable.
- Tests updated for admin page/actions; full suite passes.

## 4. Transactional audit and error visibility (F-048, F-049)

- `lib/audit.ts` now exports `auditTx(tx, entry)`, which writes through the transaction handle and throws on failure. All booking/payment/admin financial mutations use it. `audit()` remains best-effort for non-critical events only.
- `getGodModeData` no longer catches DB errors and returns empty arrays; it logs a correlation ID and throws. `app/admin/page.test.ts` covers the failure path.
- Admin mutations rethrow failures and revalidate affected paths; previously silent failures are surfaced.

## 5. Production admin boundary (read-only)

- Anonymous `/admin` → `307` redirect to `/?auth=required&next=%2Fadmin`.
- Anonymous `/api/auth/admin-status` → `401` JSON.
- Security headers observed on the redirect: strict CSP with `frame-ancestors 'none'`, `object-src 'none'`, `script-src-attr 'none'`; HSTS preload; `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`.
- No authenticated owner session exists in this environment, so owner-only `/admin` pages and admin API behavior on production were **not** exercised. This is a Verification Gap (F-028), not a pass.

## 6. Residual owner actions

1. Confirm production `ADMIN_EMAIL`/legacy env policy and remove hard-coded bootstrap fallback/aliases (F-036).
2. Perform authenticated owner verification on production after an authorized release (F-028).
3. Configure/confirm Supabase Auth settings (site URL, redirect allowlist, email verification, captcha/providers) (F-022).
4. Protect `main` and require CI checks (F-039).
