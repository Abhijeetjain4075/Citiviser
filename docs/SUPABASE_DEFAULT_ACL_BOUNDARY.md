# Supabase default ACL and `supabase_admin` boundary

**Status:** Operational security runbook  
**Last reviewed:** 11 November 2026  
**Scope:** Supabase PostgreSQL Data API grants, default privileges, and extension ownership in the `public` schema.

## Executive rule

Do not attempt to modify `supabase_admin` default privileges from an application migration running as `postgres`. Supabase reserves `supabase_admin` as an internal platform role. The project `postgres` role is not a member and cannot assume it. The SQL statement below is expected to fail with insufficient privilege:

```sql
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
```

Do not try to work around this with `GRANT supabase_admin TO postgres`, `SET ROLE supabase_admin`, `DROP OWNED BY supabase_admin`, or blanket revokes on extension-owned objects. Supabase reserves these memberships; attempts to revoke grants not made by the acting role may produce warnings without changing effective ACLs.

Supabase's current Knowledge Base explains that the `supabase_admin` defaults apply only to objects that role creates (primarily extension objects); project-owned objects created by `postgres` use the `postgres` defaults. See [Can't change the default privileges of supabase_admin](https://supabase.com/kb/troubleshooting/cant-change-the-default-privileges-of-supabase_admin-in-the-public-schema-448af9).

## Production evidence checked on 11 November 2026

Read-only queries against the connected Citiviser project observed:

- `postgres`: `rolsuper = false`.
- `supabase_admin`: `rolsuper = true`.
- `pg_has_role('postgres', 'supabase_admin', 'MEMBER') = false`.
- `pg_has_role('postgres', 'supabase_admin', 'USAGE') = false`.
- All 14 public base tables were owned by `postgres`.
- No `supabase_admin`-owned relation or routine was found in `public`.
- Installed extensions were `pg_stat_statements`, `pgcrypto`, and `uuid-ossp` in `extensions` (owned by `postgres`); `plpgsql` in `pg_catalog` and `supabase_vault` in `vault` (owned by `supabase_admin`). None of the listed extensions was installed in `public`.

The live project does have `supabase_admin` default ACL entries for tables, sequences, and functions in `public`, including grants to `anon`, `authenticated`, and `service_role`. These are platform-managed defaults. The absence of current `supabase_admin`-owned public relations/routines means they were not observed affecting Citiviser's current public application objects in this snapshot. Re-check after any extension install, upgrade, restore, or platform maintenance.

## Keep migration 0010 correctly scoped

Migration `0010_revoke_unneeded_postgrest_privileges.sql` should manage only privileges that its executing role can control:

- Existing public relation, column, sequence, and routine grants that the migration role can revoke.
- Default privileges for objects created by `postgres`.
- Global default `PUBLIC EXECUTE` for functions created by `postgres`.
- Browser-role RLS deny policies for the existing application-owned public tables.

Do not add `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin` to migration 0010. Do not make the migration fail merely because the standard, platform-reserved `supabase_admin` default ACL rows exist. Instead, keep an ownership inventory and treat any unexpected `supabase_admin`-owned application relation or routine in `public` as a review item.

The Supabase Data API setting **Automatically expose new tables** changes defaults for objects created by `postgres`; it does not remove or modify `supabase_admin` defaults. The setting also changes some default grants for `service_role`, so do not toggle it without checking server-side Data API consumers and planned explicit grants. It is not a substitute for the migration's exact privilege contract. See [Supabase: Securing your API](https://supabase.com/docs/guides/api/securing-your-api) and the [PostgreSQL ALTER DEFAULT PRIVILEGES reference](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html).

## Extension placement policy

When installing extensions:

1. Prefer a dedicated non-exposed schema such as `extensions` when the extension supports that schema.
2. Name the target schema explicitly, for example:
   ```sql
   CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
   ```
3. Check `pg_extension.extrelocatable` and the extension's own documentation before changing an existing installation. Do not drop, recreate, relocate, or cascade-delete an extension merely to change its schema.
4. Re-run the read-only ownership/default-ACL audit after every extension change and after a Supabase restore or upgrade.
5. Review any new `supabase_admin`-owned object in `public` for its extension dependency and effective `anon` / `authenticated` privileges. Do not assume that a successful `REVOKE` changed an ACL when the current role did not grant it.

## Read-only diagnostic

Run [`scripts/audit-supabase-admin-public-objects.sql`](../scripts/audit-supabase-admin-public-objects.sql) in the Supabase SQL Editor or with `psql`. It reports (without changing anything):

- `supabase_admin`-owned relations and routines in `public`, plus extension membership and effective browser read/execute privileges;
- installed extension schemas and owners;
- current default ACL entries for `postgres` and `supabase_admin` in `public`;
- whether the current `postgres` role can assume `supabase_admin`.

## Security boundary

The direct Data API release gate remains separate: verify actual table/view/column/sequence/function grants, RLS and policies, default ACLs for `postgres`, service-role behavior, and authenticated API behavior. A clean `supabase_admin` ownership inventory does not prove that existing grants are safe, and this runbook does not apply migration 0010 or change any Production configuration.
