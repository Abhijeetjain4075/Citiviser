# Rollback and forward recovery

## Principles

- Forward recovery is preferred: a new migration repairs state.
- Applied migrations are immutable. Never edit one to "fix" history.
- Every destructive step needs a backup that predates it.
- Restore from export only when forward recovery is impossible.

## By change type

| Change | Rollback |
| --- | --- |
| New index | `DROP INDEX IF EXISTS public.<name>;` |
| New constraint | `ALTER TABLE ... DROP CONSTRAINT ...;` |
| Nullability tightening | `ALTER TABLE ... ALTER COLUMN ... DROP NOT NULL;` then re-check rows |
| Column addition | keep it; dropping loses data |
| Identity `supabase_uid` rewrite | restore the prior value from the crosswalk, row by row |
| Profile soft delete | clear `deleted_at` only with an approved decision |
| Edge Function deploy | redeploy the previous version number |
| Application deploy | Vercel rollback to the prior READY deployment |

## Identity-specific recovery

The crosswalk is the source of truth for prior values. It records
`profile_id`, the previous `supabase_uid`, and the reviewer. Recovery is:
`UPDATE public.users SET supabase_uid = <previous> WHERE id = <profile_id>;`
for each wrong row, then re-run the duplicate preflight.

Never "fix" identity by deleting a row or by merging contacts.

## Database restore

Use `docs/operations/BACKUP_AND_RESTORE.md`. A restore replaces the whole
database: it is the last resort, and it discards any change made after the
export.

## What has been proven

| Path | Evidence |
| --- | --- |
| Migration preflight aborts on duplicates | `db/migrations/0019_identity_mapping_uniqueness.test.ts` |
| Recovery after the abort succeeds | same test, second phase |
| Repeat replay applies nothing | `npm run db:migrate` twice, CI schema-replay job |
| Concurrent profile creation is safe | `lib/supabase/identity.integration.test.ts` |

## What has not been proven

- A real production restore. No export exists in this environment.
- Rollback of an applied identity migration on production.
- Edge Function rollback. No previous version was deployed by this programme.
