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


# Production identity crosswalk — aggregate evidence update

**Status: BLOCKED — no automatic identity linking or UID backfill.**  
**Evidence date:** 11 November 2026.  
**Scope:** Read-only aggregate diagnostics against the connected Production Supabase project.

## Verified production profile cardinalities

The read-only snapshot returned:

| Metric | Observed |
| --- | ---: |
| Active `public.users` rows | 12 |
| Distinct profile primary keys | 12 |
| Distinct non-blank `supabase_uid` values | 1 |
| Duplicate `supabase_uid` groups | 1 |
| Profiles in duplicate `supabase_uid` groups | 12 |
| Maximum profiles per `supabase_uid` value | 12 |
| Profiles where `id = supabase_uid` | 1 |
| Profiles where `id <> supabase_uid` | 11 |
| Active profiles with a Firebase UID | 11 |
| Distinct non-blank Firebase UID values | 11 |
| Duplicate Firebase UID groups | 0 |
| Maximum profiles per Firebase UID value | 1 |
| Duplicate normalized profile-email groups | 0 |
| Supabase UID values mapping to multiple Firebase UID values | 1 |
| Firebase UID values mapping to multiple Supabase UID values | 0 |
| Profile rows marked `email_verified = true` | 0 |
| Supabase Auth users | 3 |
| Auth users with exactly one profile ID match | 1 |
| Auth users without an exact profile ID | 2 |
| Auth users with no profile matching their `supabase_uid` | 2 |
| Auth users whose subject matches multiple profile `supabase_uid` rows | 1 |
| Auth subjects with exactly one profile matched by `supabase_uid` | 0 |

The `users_supabase_uid_idx` index is non-unique. No valid single-column unique index on `users.supabase_uid` exists, so this ambiguity is not prevented by the database.

### Identity mapping collision details

The extended aggregate-only diagnostic was re-executed against Production on 11 November 2026 at 17:00 UTC. It confirmed:

- All 12 active profiles share one non-blank `supabase_uid` value. This is one duplicated group involving all 12 rows (maximum multiplicity 12).
- The 11 distinct Firebase UID values each occur on exactly one active profile, but the single Supabase UID value is associated with all 11 distinct Firebase UID values. This violates the intended one-Supabase-UID-to-one-Firebase-UID crosswalk invariant.
- There are no duplicate normalized profile-email groups and no Firebase UID values mapped to multiple distinct Supabase UIDs in the current snapshot.
- Of 3 Auth users, 1 has exactly one exact profile-ID match, 1 subject matches multiple profiles by `supabase_uid`, and 2 subjects match no profile by `supabase_uid`. No Auth subject has exactly one `supabase_uid` profile match.
- Both Auth email-confirmed users with one normalized email candidate remain candidate-only; neither has a one-to-one UID match that would authorize linking.

The expanded diagnostic normalizes whitespace for UID and email comparisons, counts duplicate groups and their affected profile rows, and continues to return only aggregate counts. The exact SQL ran successfully as a read-only Production query. The output contained no raw UID, email, name, phone, or profile values. This is evidence of ambiguity, not authorization to repair any mapping.


## Email evidence is candidate-only

All 3 Auth users had `email_confirmed_at` populated. Normalized email matching found exactly one profile candidate for 2 Auth users and no candidate for 1. Of the two one-candidate matches, one Auth subject currently points to multiple legacy profile rows by `supabase_uid`, while the other has no `supabase_uid` profile match.

These are diagnostic candidate counts only. A confirmed Auth email does not prove that a legacy Firebase profile belongs to the same person, and it must not be used to auto-link, overwrite, delete, or merge profiles. A human-reviewed crosswalk with independent account evidence and an immutable case reference remains mandatory.

## Dependent-reference inventory

The aggregate reference scan returned the following non-null references:

| Source | Reference rows | Distinct values | Profile ID matches | Supabase UID matches | Firebase UID matches | Unmatched all UID columns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `notifications.uid` | 1 | 1 | 1 | 0 | 1 | 0 |
| `venues.owner_uid` | 1 | 1 | 1 | 0 | 1 | 0 |
| `error_logs.user_id` | 5 | 1 | 0 | 0 | 0 | 5 |

The other inspected user-reference columns currently have no non-null values. The scan does not expose any raw identifier values.

`error_logs.user_id` is an operational historical snapshot, not a verified user relationship. Its unmatched references must not be repaired by email matching or converted into a user foreign key. Preserve them as historical records unless a separately approved retention/anonymization policy says otherwise.

The current booking and UTR-ledger tables have zero rows. This does not eliminate the need to preserve their schema and future identity rules.

## Application behavior and safeguards

The current `lib/supabase/mirror.ts` follows the correct forward-creation invariant: it searches by exact canonical `users.id = Auth UID`, never links by email/phone, and detaches colliding contact fields when creating a new canonical row. It does not repair legacy duplicate `supabase_uid` values.

The current identity migration runbook remains authoritative:
- one Supabase UID maps to at most one canonical profile;
- one Firebase UID maps to at most one Supabase UID;
- no merge by email, phone, display name, or user-editable metadata alone;
- dependents must be accounted for before any rewrite;
- rehearsal on a restored clone, independent review, bounded transaction, audit and rollback are required.

The server-side inquiry reader requires exactly one active canonical profile mapping, so its fail-closed behavior is expected while the current duplicate mapping exists. Do not weaken it to a first-row or email fallback.

## New aggregate-only diagnostic

`scripts/audit-supabase-identity-crosswalk.sql` adds a single read-only JSON diagnostic. It returns only counts by identity class and reference source. It does not return emails, UIDs, names, phone numbers, or row-level data. Email matches are explicitly labelled candidate-only.

## Execution gate

1. Preserve an encrypted Postgres backup and separate Storage backup; prove restore into an isolated project.
2. Obtain independent, account-specific ownership evidence for each proposed legacy-to-Auth mapping.
3. Create an access-restricted crosswalk with unique constraints on both sides, case/evidence references, reviewer, approval timestamp, and batch ID.
4. Rehearse the complete transaction—including all dependent references—against the restored clone.
5. Independently review the SQL and before/after aggregate report.
6. Execute only a bounded, reviewed batch with rollback evidence after explicit release approval.

No production profile, Auth identity, UID, email, phone, role, venue ownership, dependent reference, index, or constraint was changed during this audit.