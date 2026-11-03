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
