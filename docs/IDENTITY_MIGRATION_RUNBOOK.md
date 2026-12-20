# Supabase identity migration - controlled reconciliation runbook

**Status: BLOCKED - do not run an automatic legacy account invitation or UID backfill.**

## Why this runbook exists

The application uses public.users.id as the canonical Supabase Auth UID. Legacy Firebase user IDs may remain in firebase_uid while the associated profile and every dependent record are reconciled.

The former scripts/invite-users-to-supabase.ts implementation linked rows by email equality and wrote supabase_uid before migrating the dependent records. Email equality alone is not a reviewed identity crosswalk. A partial link can leave one Auth identity associated with several legacy profiles and can disconnect ownership, booking, lead and notification history.

The script is now deliberately disabled. Running npm run auth:invite:supabase must not send invitations or change the database.

## Non-negotiable invariants

1. One Supabase Auth UID maps to at most one canonical public.users.id.
2. One legacy Firebase UID maps to at most one canonical Supabase UID.
3. No profile is merged using email, phone, display name or user-editable user_metadata alone.
4. A role is sourced from verified Supabase app_metadata or a separately approved server-side process. Never trust user_metadata for authorization.
5. Every dependent record is accounted for before its owner/actor reference changes.
6. The migration is transactional, repeatable only by a stable migration batch ID, auditable, and reversible from a tested backup.
7. A failed preflight aborts the entire batch. It must never partially link a subset.

## Required pre-migration evidence

- A fresh encrypted PostgreSQL backup and a separately retained Storage object backup.
- A tested restore into an isolated project.
- An immutable crosswalk file with legacy_firebase_uid, supabase_auth_uid, evidence/case reference, reviewer, approval timestamp and batch ID. Do not put passwords, access tokens or raw identity documents in the crosswalk.
- Exactly one source profile and one destination Auth user per proposed mapping.
- Independent verification of the legacy account relationship. A verified email can be supporting evidence but is not a substitute for the reviewed crosswalk.
- A complete inventory of the foreign-key-like references in venues, leads, bookings, reviews, blogs, notifications, UTR ledger and operational logs.
- Conflict checks for unique email/phone fields, UTR references, active bookings, venue ownership and role assignments.

## Controlled execution sequence

1. Run npm run audit:identity against the intended database. Save its aggregate report with the release evidence.
2. Export the specific rows and dependent references for the reviewed batch. Keep this export access-restricted.
3. Load the approved crosswalk into a staging-only table with unique constraints on both legacy and canonical UID columns.
4. Run preflight queries for missing profiles, duplicate mappings, duplicate destination IDs, parent/child orphans, role conflicts, UTR collisions and active reservation conflicts.
5. Rehearse the exact transaction against a production-shaped restored clone. Verify row counts and every relationship after the rewrite.
6. Obtain an independent review of the SQL and the before/after reconciliation report.
7. Execute one bounded batch in a maintenance window, using a transaction and a stable batch ID. Abort on any unexpected row count.
8. Re-run the audit, compare before/after counts, test sign-in as the affected account, and test ownership/booking visibility as separate host and guest accounts.
9. Retain the encrypted pre-migration export and rollback procedure under the approved retention policy.

## Never do these things

- Never write a Supabase UID into many legacy profiles using a bulk email join.
- Never use ON CONFLICT DO UPDATE to silently choose a profile winner.
- Never delete duplicate profiles or reassign venue ownership to make a constraint pass.
- Never reset production user passwords or send bulk invitations as a substitute for proving account ownership.
- Never execute the crosswalk against production before a restore rehearsal and independent review.

## Current release gate

The production audit previously observed duplicate supabase_uid values and multiple Auth users without a canonical profile. This gate remains blocked until a reviewed crosswalk has reconciled the production records and the aggregate audit returns zero identity blockers.

## Application failure modes

lib/auth.ts returns these codes. None of them creates a session or a profile.

| Code | HTTP | Meaning |
| --- | --- | --- |
| `IDENTITY_REVIEW_REQUIRED` | 409 | The verified UID is attached to another profile, to two profiles, or the profile stores a different UID. |
| `ACCOUNT_DELETED` | 403 | The canonical profile is soft-deleted. Sign-in does not restore it. |
| `PROFILE_SYNC_UNAVAILABLE` | 503 | A transient database failure. Retry later; do not change identity data. |
| `UNAUTHENTICATED` / `INVALID_TOKEN` | 401 | Bad, expired, wrong-issuer, wrong-audience or forged token. |

## Operator-only reconciliation procedure

This procedure is for the project owner or a named operator. Do not delegate it to a bulk script, and do not run any step against production without the approval and backup gates in this document.

### Step 0 - confirm the failure class

Read-only. Aggregate counts only:

```sql
SELECT count(*) AS profiles, count(*) FILTER (WHERE id = supabase_uid) AS canonical
FROM public.users;

SELECT btrim(supabase_uid) AS uid, count(*)
FROM public.users WHERE supabase_uid IS NOT NULL
GROUP BY 1 HAVING count(*) > 1;

SELECT lower(btrim(email)) AS normalized_email, count(*)
FROM public.users WHERE email IS NOT NULL
GROUP BY 1 HAVING count(*) > 1;
```

### Step 1 - resolve one identity at a time

Read-only, by the reported Auth UID (redact any email in tickets):

```sql
SELECT id, supabase_uid, deleted_at, role, is_admin, is_host, email_verified,
       email IS NOT NULL AS has_email
FROM public.users
WHERE id = '<auth_uid>' OR btrim(supabase_uid) = '<auth_uid>';
```

Decide with evidence, not with email equality:

1. One canonical row, correct UID, not deleted: no action. Re-check the token
   issuer and audience.
2. Canonical row plus a legacy row with the same UID: collect proof that the
   legacy row belongs to the same person (KYC, claim case, support ticket). The
   approved action is to clear the UID from the legacy row only, keeping its
   `firebase_uid` and all dependent records. Do not delete the row.
3. Canonical row stores another UID: treat as data corruption. Restore from the
   approved backup or correct it under a reviewed transaction with before/after
   exports.
4. Soft-deleted canonical row: the account stays deleted. Restoring access is a
   separate owner decision, made in Supabase Auth, and must not be done by
   clearing `deleted_at` alone.
5. Two profiles share a normalized email: one may keep it. The other must be
   detached (`email = NULL`) only after proof of ownership, because the email is
   a unique contact field and a possible login identifier.

### Step 2 - record and execute under approval

- Write the decision into the crosswalk record (legacy UID, Auth UID, evidence,
  reviewer, approval timestamp, batch ID).
- Take an encrypted backup and prove a restore first.
- Run the change in one transaction with a stable batch ID, after a rehearsal on
  a restored clone.
- Re-run `npm run audit:identity` and require zero identity blockers.
- Test sign-in as the affected account and confirm ownership, booking and
  notification visibility.

### Step 3 - apply the schema gate

After the data is clean, apply migration `0019_identity_mapping_uniqueness`. Its
preflight aborts on duplicate UID or email claims before creating the two unique
indexes. An abort means the data is still ambiguous; it is not a migration bug.

### Never do these things to clear a blocker

- Never delete or drop the unique indexes to make the migration pass.
- Never clear `deleted_at` to restore access.
- Never pick a winning profile with `ON CONFLICT DO UPDATE`.
- Never copy a UID into legacy rows with a bulk email join.
- Never reuse a UID from a deleted profile for a new account.
