# Backup and restore

**Status: no recovery point is proven.** This document is the procedure and the
exact gap, not evidence of a working backup.

## What exists today

| Item | State |
| --- | --- |
| Supabase plan | Free |
| Managed daily backups | Not included |
| Point-in-time recovery | Not included |
| Storage buckets / objects | 0 / 0 (nothing to back up in Supabase Storage) |
| Manual export verified | No |
| Restore tested | No |

The earlier local drill restored **schema only** from the committed migration
chain. That is not a data restore.

## Scope of a real backup

1. Schema: all 15 public tables, 5 enums, 18 foreign keys, 34 constraints,
   62 indexes, policies, functions, triggers.
2. Data: all public tables, including 122 blogs, 13 users, 9 notifications.
3. Auth: `auth.users` and related Auth tables. A public-schema dump alone is not
   enough to recover sign-in.
4. Migration history: `drizzle.__drizzle_migrations` and
   `supabase_migrations.schema_migrations`.
5. Extensions: `pgcrypto`, `pg_stat_statements`, `supabase_vault`, `uuid-ossp`,
   `plpgsql`.
6. Roles and grants.
7. Storage objects: none today. Media lives in Cloudinary and is **outside** any
   database backup; inventory it separately.
8. Environment configuration: names only, values handled by the owner.

## Procedure (owner-run; needs the database password)

1. `pg_dump --format=custom --no-owner --no-privileges --schema=public --schema=auth ...`
2. Dump the two migration ledgers separately.
3. Encrypt the artefact before it leaves the machine.
4. Record the SHA-256 checksum and the row counts from the same moment.
5. Store it off-site under access control. Never commit it.
6. Restore into a fresh PostgreSQL 17 instance:
   `pg_restore --clean --if-exists --no-owner`.
7. Compare: table counts, row counts, constraint/index counts, policy count,
   and the identity aggregates from `docs/audit/BASELINE.md`.
8. Record the result, including every difference.

## Known parity gaps to expect

The repository cannot rebuild production:
`docs/audit/CROSS_SYSTEM_SCHEMA_DIFF.md` lists 10 extra live columns, 6 type
differences, 4 nullability differences and 2 slug-index differences.

## Correction to the 20 December report

`BACKUP_RECOVERY_AUDIT_2026-12-20.md` says "5 policy predicates differ" in its
summary and lists **six** policies in its detail. Six is the correct reading of
that document. The historical file is left unchanged as an artefact.

Its claim that migration `0012` needs `pgcrypto` for `digest()` is not supported:
`db/migrations/0012_mcp_rate_limit_and_actions.sql` contains no `digest()` call.
The extension list is still worth reconciling; that specific dependency is not.

## Recovery objectives

No numeric RPO/RTO is stated, because no scheduled backup exists to support one.
On the Free plan the honest RPO is "since the last manual export", which is
currently undefined.
