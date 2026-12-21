# Production migration runbook

Applies to the identity uniqueness migration and any later schema change on
`ckdcdelruphylesnmwjv`.

**Status: not executed. Not authorized.**

## 0. Hard stops

Stop and escalate if any is true:

- No verified backup, or the restore has not been tested.
- The duplicate-UID preflight returns any row.
- The migration file on disk differs from the reviewed commit.
- The migration number is contested (the `0019` collision).
- Row counts differ from the approved proposal.
- Another migration is applied between approval and execution.

## 1. Pre-flight evidence (read-only)

```sql
SELECT version, count(*) FROM supabase_migrations.schema_migrations GROUP BY version ORDER BY version;
SELECT count(*) FROM drizzle.__drizzle_migrations;
SELECT count(*) FROM public.users;
SELECT count(*) FROM (SELECT supabase_uid FROM public.users
  WHERE supabase_uid IS NOT NULL AND btrim(supabase_uid) <> ''
  GROUP BY supabase_uid HAVING count(*) > 1) d;
```

Expected today: 24 / 19 / 13 / 1. The last value must become 0 before the
migration can succeed.

## 2. Change proposal (must be written before approval)

- Exact file and SHA.
- Effects: two partial unique indexes
  (`users_supabase_uid_unique_idx`, `users_email_normalized_unique_idx`).
- Expected rows affected: 0 (index build only).
- Lock: writes to `public.users` blocked for the build; 13 rows, so seconds.
- Rollback: `DROP INDEX CONCURRENTLY` is not available in a transaction; the
  forward recovery is to drop the index. Record the exact statements.
- Backup id and checksum.
- Approval name and time.

## 3. Execution

1. Take a fresh export; record its checksum.
2. Open a single reviewed session.
3. Run the preflight inside the migration. If it raises, **stop**; do not edit
   the guard.
4. Apply the migration once.
5. Confirm `drizzle.__drizzle_migrations` increased by one and the Supabase
   history recorded one new version.
6. Verify:

```sql
SELECT count(*) FROM pg_indexes
 WHERE schemaname='public' AND indexname IN
   ('users_supabase_uid_unique_idx','users_email_normalized_unique_idx');
SELECT count(*) FROM public.users;
```

7. Sign in with a synthetic account and confirm the mirror still writes.
8. Confirm the MCP path is unchanged (allowlist row state).

## 4. After

Update `docs/audit/BASELINE.md` with the new counts, and record the new ledger
entry in `docs/audit/MIGRATION_LINEAGE.md`. Do not edit the applied SQL.

## 5. If it fails

Follow `docs/remediation/ROLLBACK_AND_FORWARD_RECOVERY.md`. Do not retry blindly
and do not remove the preflight to "get past" the error.
