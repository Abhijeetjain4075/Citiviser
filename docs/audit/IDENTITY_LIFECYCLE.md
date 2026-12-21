# Identity lifecycle

## The three identifiers

| Identifier | Behaviour |
| --- | --- |
| `auth.users.id` | Supabase Auth UID (UUID). The only authentication identity. |
| `public.users.id` | Canonical profile key. **Must equal** the Auth UID for an active Supabase user. |
| `public.users.supabase_uid` | Audit copy of the same UID. Nullable, trimmed, unique once migration 0019 is applied. |
| `public.users.firebase_uid` | Legacy Firebase identity. Kept for history. Never used to authenticate. |

## Canonical invariant

1. The signed access token is the only authentication source. Signature,
   expiry, issuer and audience are checked (`lib/supabase/claims.ts`).
2. `sub` is the identity. The Auth record from `getUser()` must have the same
   `id`.
3. Email and `email_verified` come from the Auth record, not the token.
4. `public.users.id = sub` and `supabase_uid` is null or equal to `sub`.
   One UID maps to at most one row.
5. `is_admin`, `is_host` and `role` come from `resolveRoles()` in
   `lib/authPolicy.ts`. `user_metadata` never grants a role.

## Sign-in paths

| Path | What happens |
| --- | --- |
| Email OTP | Callback exchanges the code; `requireAuth()` verifies claims, reads the Auth record, mirrors the profile. |
| Google OAuth | Same path. The provider identity is not used for authorization. |
| Refresh | The same claim checks run on every request; `exp` must be in the future. |
| Sign-out | Cookies are cleared. The mirror row is untouched. |
| Multiple devices | Each request is independent; the mirror update is idempotent. |
| Legacy Firebase account | No Auth identity. The row stays. Email equality **never** merges it. |
| Email changed after a session | The token may carry the old email; the Auth record wins. A verified new email is adopted only if no other profile owns it. |
| Email revoked / unverified | `email_verified` is written false and the verified flag is dropped. |
| Deleted profile | `AccountDeletedError` → HTTP 403 `ACCOUNT_DELETED`. No write, no privilege restore. |
| Missing mirror row | Created once. Concurrent inserts use `onConflictDoNothing` on the primary key. |
| Stale mirror row | Corrected: stored UID must equal `sub`, or `IDENTITY_REVIEW_REQUIRED`. |
| Ambiguous UID | More than one row claims the UID, or the canonical row stores a different one → `IdentityMappingConflictError` → HTTP 409. |
| Duplicate email | The new row is created **without** the email, `email_verified=false`, and the conflict is logged by correlation id only. |

## Failure codes seen by a caller

| Code | HTTP | Meaning |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | No valid claims, or the Auth record does not match `sub`. |
| `INVALID_TOKEN` | 401 | Claims present but `sub` is missing. |
| `ACCOUNT_DELETED` | 403 | Canonical profile is soft-deleted. |
| `IDENTITY_REVIEW_REQUIRED` | 409 | Ambiguous or contradictory mapping. Routes to the operator procedure. |
| `PROFILE_SYNC_UNAVAILABLE` | 503 | Transient database failure. Fails closed. |

## Current production state (21 December 2026)

- 13 profiles, 2 canonical, 2 distinct UIDs.
- 1 duplicate UID group: 12 rows, 11 extra claims.
- 3 Auth users have no canonical profile.
- 11 rows keep a `firebase_uid`.
- 0 soft-deleted rows, 1 admin row, 1 host row.

**No automatic reconciliation is performed.** The procedure is
`docs/remediation/IDENTITY_RECONCILIATION_PROCEDURE.md`, and every row needs a
reviewer decision before its production mutation.

## Why the migration is not the reconciliation

`0019_identity_mapping_uniqueness.sql` only refuses to build indexes while the
data violates the invariant. It cannot decide who owns a legacy row. Applying it
to today's production data aborts, by design.
