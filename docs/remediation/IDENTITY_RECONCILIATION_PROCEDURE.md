# Identity reconciliation procedure (operator only)

Goal: every active Auth user has exactly one canonical profile, every legacy
row has an explicit status, and no record is lost.

**Nothing in this procedure has been executed.** Production identity data was
not read at row level and was not changed.

## 1. Preconditions

1. A verified, encrypted database export exists and its restore has been tested.
2. `docs/operations/BACKUP_AND_RESTORE.md` steps 1–6 are complete.
3. The owner has agreed who may approve identity decisions.
4. You are connected as a migration-owner role, not a browser role.

If any precondition fails, stop.

## 2. Build the crosswalk outside the repository

Store it in an access-controlled location. Never commit it. Columns:

| Column | Meaning |
| --- | --- |
| `profile_id` | `public.users.id` |
| `supabase_uid` | stored UID (may be shared) |
| `has_auth_user` | UID exists in `auth.users` |
| `is_canonical` | `id = supabase_uid` |
| `firebase_uid` | legacy id, if any |
| `related_rows` | counts in venues, leads, bookings, blogs, notifications, audit_log |
| `is_admin` / `is_host` | privilege flags |
| `classification` | one of the six below |
| `evidence` | why |
| `decision` | reviewer action |
| `reviewer` / `date` | accountability |

Classifications:

1. Verified canonical
2. Verified legacy profile
3. Verified duplicate
4. Unresolved identity
5. Invalid / orphaned mapping
6. Requires human ownership confirmation

## 3. Evidence rules

Allowed evidence: an `auth.users` row with the same id; a Firebase UID plus a
previous import record; a dependent record that only one person could own.

**Not** evidence: equal email alone; equal phone alone; similar name; a guess
from a shared UID.

## 4. Per-row actions

| Classification | Action |
| --- | --- |
| Verified canonical | none |
| Verified legacy profile | keep `supabase_uid` as-is if it does not collide; otherwise null it and keep `firebase_uid` |
| Verified duplicate | keep the canonical row; move dependent rows only with written approval; set the duplicate's `supabase_uid` to null; never delete |
| Unresolved identity | `supabase_uid = null`, add a note, leave all data |
| Invalid / orphaned mapping | `supabase_uid = null`, keep the row |
| Needs confirmation | do nothing until the owner answers |

Never delete rows. Never merge two people. Never reuse a `firebase_uid`.

## 5. Expected effect on today's data

13 profiles, one 12-row group, 2 canonical, 3 Auth users without a profile.
After a correct pass: 13 rows still present, 0 duplicate UID claims, 2 canonical
(plus any approved adoption), and every Auth user either canonical or
explicitly listed as pending.

## 6. Verification before the migration

```sql
-- must return 0 rows
SELECT supabase_uid, count(*) FROM public.users
 WHERE supabase_uid IS NOT NULL AND btrim(supabase_uid) <> ''
 GROUP BY supabase_uid HAVING count(*) > 1;

-- must return 0 rows
SELECT id, supabase_uid FROM public.users
 WHERE supabase_uid IS NOT NULL AND btrim(supabase_uid) <> ''
   AND id <> btrim(supabase_uid);
```

Then apply `0019_identity_mapping_uniqueness.sql` (or its renumbered form) in a
reviewed window: `docs/remediation/PRODUCTION_MIGRATION_RUNBOOK.md`.

## 7. Rollback

The crosswalk is the recovery map. If a decision proves wrong, restore the
recorded prior values from it — not from memory. Take a fresh export before the
migration.

## 8. Audit trail

Record: who approved each row, the SQL executed, the row counts before and
after, and the exact timestamp. Keep it with the crosswalk, outside the public
repository.
