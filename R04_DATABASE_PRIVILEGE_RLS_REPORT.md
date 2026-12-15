# R-04 — Supabase database privilege, RLS and client-access hardening

Date: 2026-12-15. Project: Citiviser, Supabase ref `ckdcdelruphylesnmwjv`.
Repository: `Abhijeetjain4075/Citiviser`.

**No production change was made.** Every production statement was a read-only
`SELECT` through `SUPABASE_RUN_READ_ONLY_QUERY`, executed as
`supabase_read_only_user`. No DDL, DML, policy change, grant change, role
change, migration, migration-history write, Auth/API setting change, deployment
or credential change was made. No production row data, credential, JWT or
database URL appears in this report.

Observation window (UTC): 2026-12-15 04:05Z to 04:47Z.
Read-only production queries ran at 04:06Z–04:22Z. Isolated tests ran after
those queries on a local PostgreSQL 17.12 cluster.

---

## 1. Repository and production baseline

| Item | Value |
|---|---|
| Repository | `Abhijeetjain4075/Citiviser`, local workspace `/workspace/chats/09ff0a730e71fab52c0318a2` |
| Current `main` commit | `7e570228fe055d58f73bd73af9d74b2574a3c9ba` — "Merge PR #130: sign-in returns to the canonical host only." |
| Working branch | `freebuff/09ff0a730e71fab52c0318a2` |
| Working branch HEAD | `cfc665447f2b4d02f09daa1ec60b5c4884aeae61` |
| Branch versus `main` | Branch HEAD is not a descendant of `main`. The 9 differing files are `lib/authRedirect.*`, `lib/site.ts` and tests only. `db/migrations` and `db/bootstrap` are identical between `main` and HEAD. |
| Working tree | Only untracked `R03_MIGRATION_INTEGRITY_REPORT.md` before this task; after this task also untracked `R04_DATABASE_PRIVILEGE_RLS_REPORT.md`. No tracked file was changed. |
| Migration journal | `db/migrations/meta/_journal.json`, 12 entries, idx 0–11 (`0000`–`0011`) |
| Migration privileges files | `0007_revoke_unsafe_client_grants.sql` SHA-256 `a8dc2e65…b914577`; `0010_revoke_unneeded_postgrest_privileges.sql` SHA-256 `282bdf9a…e1792830` — same hashes as R-03 |
| Supabase project | ref `ckdcdelruphylesnmwjv`, name `Citiviser`, status `ACTIVE_HEALTHY` |
| Region / engine | `ap-northeast-2`; PostgreSQL `17.6.1.155` (`PostgreSQL 17.6`) |
| Production query identity | `supabase_read_only_user` (read-only, `BYPASSRLS`), via `SUPABASE_RUN_READ_ONLY_QUERY` |
| Production migration history | 7 rows; newest `created_at` = `1791300000000` = `0006`; unchanged from R-03 |
| Applied / pending | `0000`–`0006` recorded. Effects of `0007` exist on `users`/`venues` without a history row. `0008`–`0011` pending. `0010` is **not** applied. |

Observation log for the significant facts in this report:

| Time (UTC) | Source | Observation |
|---|---|---|
| 04:06Z | `SUPABASE_GET_PROJECT` | Project ref `ckdcdelruphylesnmwjv`, region `ap-northeast-2`, engine 17.6.1.155, status ACTIVE_HEALTHY |
| 04:08Z | `SUPABASE_RUN_READ_ONLY_QUERY` | Role attributes, memberships, schema ACLs, public relation ACLs, RLS flags, column ACLs, 19 policies, `has_table_privilege` matrix, schema privileges |
| 04:08Z | same | `public.rls_auto_enable` function ACL/definition, event triggers, all functions grouped by schema |
| 04:09Z–04:14Z | same | Default privileges by role; `auth`, `storage`, `graphql_public` relations and functions; role settings; publications |
| 04:14Z | same | `MAINTAIN` and column-level `has_column_privilege` counts for all 14 public tables; `rls_auto_enable` source; `release` history count |
| 04:22Z | same | Production migration history: 7 rows, max `created_at` 1791300000000; no `PUBLIC` relation ACL entries in `public` |
| 04:47Z | local `git`, `sha256sum` | Baseline commit, branch state, migration hashes |

### Baseline facts that answer the audit premise

The audit target list is confirmed **current** in production, with one
exception:

- `anon` and `authenticated` hold **ALL** table privileges (SELECT, INSERT,
  UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN) on all 12 listed
  tables: `audit_log`, `blogs`, `bookings`, `error_logs`, `leads`,
  `moderation_logs`, `notifications`, `pipeline_runs`, `pipeline_saves`,
  `rate_limits`, `utr_ledger`, `venue_reviews`.
- `users` and `venues` do **not** have those grants. Their ACL is
  `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`. This matches
  the already-present effect of `0007`.

These grants exist in the **production database itself**. They are not only a
local or replay finding. They come from broad default privileges for the
`postgres` and `supabase_admin` roles in schema `public` (section 2).

---

## 2. Complete effective-privilege inventory

### 2.1 Roles and memberships (production, 04:08Z)

| Role | Login | Inherit | Bypass RLS | Superuser | Notes |
|---|---|---|---|---|---|
| `anon` | no | yes | no | no | PostgREST unauthenticated role. No granted role membership brings extra privileges. |
| `authenticated` | no | yes | no | no | PostgREST authenticated role. No granted role membership brings extra privileges. |
| `service_role` | no | yes | **yes** | no | Trusted server role. `authenticator` is a member with `SET` and no inherit. |
| `authenticator` | yes | no | no | no | PostgREST login role. Member of `anon`, `authenticated`, `service_role` (no inherit, `SET` true). |
| `postgres` | yes | yes | **yes** | no | Owner of all 14 public tables. Member of `anon`, `authenticated`, `service_role` (admin). |
| `supabase_admin` | yes | yes | **yes** | **yes** | Platform owner role; holds broad default ACLs in `public`. |
| `supabase_read_only_user` | yes | yes | yes | no | Audit query role. |
| `dashboard_user`, `supabase_auth_admin`, `supabase_etl_admin`, `supabase_storage_admin`, `supabase_realtime_admin`, `supabase_privileged_role`, `supabase_replication_admin`, `pgbouncer` | yes (except some NOLOGIN) | as catalog | as catalog | no | Platform roles. |

Memberships (`pg_auth_members`, 24 rows):

- `authenticator` → `anon`, `authenticated`, `service_role` (`admin_option false`,
  `inherit_option false`, `set_option true`). This is the normal PostgREST
  role-switch path.
- `postgres` → `anon`, `authenticated`, `service_role` (admin true, inherit
  true, set true), plus platform `pg_*` roles and `supabase_privileged_role`.
- No membership grants `anon` or `authenticated` any other role. They do not
  inherit `postgres`, `service_role` or a platform role.

### 2.2 Schema privileges (production, 04:08Z)

| Schema | Owner | `anon` | `authenticated` | `service_role` | `PUBLIC` |
|---|---|---|---|---|---|
| `public` | `pg_database_owner` | USAGE | USAGE | USAGE | USAGE |
| `auth` | `supabase_admin` | USAGE | USAGE | USAGE | none |
| `storage` | `supabase_admin` | USAGE | USAGE | USAGE | none |
| `graphql` | `supabase_admin` | USAGE | USAGE | USAGE | none |
| `graphql_public` | `supabase_admin` | USAGE | USAGE | USAGE | none |
| `extensions` | `postgres` | USAGE | USAGE | USAGE | none |
| `realtime` | `supabase_admin` | USAGE | USAGE | USAGE | none |
| `vault` | `supabase_admin` | none | none | USAGE | none |

`has_schema_privilege`: `anon` CREATE=false, `authenticated` CREATE=false on
`public`. USAGE on `public` is required for PostgREST to resolve objects and is
preserved by the proposal. No browser role can create objects in `public`.

### 2.3 Table ACL and effective-access matrix (production, 04:08Z–04:14Z)

All 14 public tables are owned by `postgres`, have RLS enabled, and have
`FORCE ROW LEVEL SECURITY` disabled. `postgres` and `service_role` have
`BYPASSRLS`. The table ACL string is from `pg_class.relacl`. Effective access
includes RLS filtering.

| Object | Owner | `anon` effective access | `authenticated` effective access | `service_role` effective access | `PUBLIC` | RLS state | Intended access |
|---|---|---|---|---|---|---|---|
| `audit_log` | postgres | ACL ALL; RLS: 0 rows (permissive false policy) | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Server-only append/read; admin UI through server |
| `blogs` | postgres | ACL ALL; RLS: **SELECT published rows**; other DML 0 | ACL ALL; RLS: **SELECT published rows**; other DML 0 | ALL + BYPASSRLS | none | on, force off | Public published posts via server; author/admin writes via server |
| `bookings` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: **SELECT own guest/owner rows** (all columns); other DML 0 | ALL + BYPASSRLS | none | on, force off | Server-only; guest/host/admin read and write through server actions |
| `error_logs` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Server-only (API route writes, admin reads, retention deletes) |
| `leads` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: **SELECT own guest/owner rows** (all columns); other DML 0 | ALL + BYPASSRLS | none | on, force off | Server-only; guest/host/admin via server, MCP verified guest read via service_role |
| `moderation_logs` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Server-only |
| `notifications` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: **SELECT own rows, UPDATE own rows**; INSERT/DELETE 0 | ALL + BYPASSRLS | none | on, force off | Server-side create; user reads/updates via server |
| `pipeline_runs` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Server/cron-only |
| `pipeline_saves` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Server/cron-only |
| `rate_limits` | postgres | ACL ALL; RLS: 0 rows; TRUNCATE allowed at SQL level | ACL ALL; RLS: 0 rows; TRUNCATE allowed at SQL level | ALL + BYPASSRLS | none | on, force off | Server-only limiter |
| `utr_ledger` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Server-only payment evidence |
| `venue_reviews` | postgres | ACL ALL; RLS: 0 rows | ACL ALL; RLS: 0 rows | ALL + BYPASSRLS | none | on, force off | Public reviews served by server; writes server-only |
| `users` | postgres | none (no table/column grant; RLS restrictive deny) | none | ALL + BYPASSRLS | none | on, force off | Server-only profile mirror/admin; MCP verified user lookup via service_role |
| `venues` | postgres | none (no table/column grant; RLS restrictive deny) | none | ALL + BYPASSRLS | none | on, force off | Public published projection via server; host/admin management via server; private/unpublished server-only |

Detail of the 12 broad ACLs: every one is
`{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}`.

`has_table_privilege` verified `true` for `anon` and `authenticated` for
SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER. On
PostgreSQL 17 the ACL also includes `m` (MAINTAIN); `has_table_privilege(…,
'MAINTAIN')` returned `true` for both roles on all 12 tables and `false` on
`users`/`venues`.

**TRUNCATE is not filtered by RLS.** PostgREST does not send TRUNCATE, so this
is not an HTTP Data API operation. It is a real SQL-level privilege for both
browser roles and is excessive. The isolated test proved it before remediation
(`anon; TRUNCATE public.rate_limits` succeeded inside a rolled-back transaction)
and denied it afterward.

### 2.4 Column-level privileges (production, 04:14Z)

- `pg_attribute.attacl` is non-null on **0** columns in the whole non-system
  database. There are no explicit column grants in production.
- `has_column_privilege` still reports `SELECT` for every column of the 12
  tables for `anon` and `authenticated`, because a table-level grant implies
  column privileges. Counts: `audit_log` 12/12, `blogs` 27/27, `bookings`
  39/39, `error_logs` 11/11, `leads` 23/23, `moderation_logs` 8/8,
  `notifications` 10/10, `pipeline_runs` 7/7, `pipeline_saves` 6/6,
  `rate_limits` 4/4, `utr_ledger` 7/7, `venue_reviews` 9/9. For `users`
  (20 columns) and `venues` (43 columns) the count is 0/0.
- Because table ACLs and column ACLs are independent, the proposal revokes
  both for each of the 12 tables.

### 2.5 Sequences, views and other relations (production, 04:08Z–04:14Z)

- `public` contains 14 ordinary tables and 48 indexes. It has **no** sequences,
  views, materialized views, partitioned tables, partitions or foreign tables.
  `pg_class.relkind` for `public` returned only `r` and `i`.
- `storage` has tables and sequences owned by `supabase_storage_admin`.
  `realtime` has `messages` and `subscription_id_seq` owned by
  `supabase_realtime_admin`. `graphql_public` has the `graphql` function and no
  tables. These are platform-owned and not modified by Citiviser migrations.
- No `PUBLIC` relation grant exists in `public` (query returned 0 rows).

### 2.6 Function privileges (production, 04:08Z–04:14Z)

| Schema | Functions | `SECURITY DEFINER` | Executable by `anon` | Executable by `authenticated` |
|---|---|---|---|---|
| `public` | 1 | 1 (`rls_auto_enable`) | 0 | 0 |
| `auth` | 4 | 0 | 4 | 4 |
| `graphql_public` | 1 | 0 | 1 | 1 |
| `storage` | 24 | 3 | 20 | 20 |
| `extensions` | 55 | 0 | 54 | 54 |
| `realtime` | 19 | 0 | 19 | 19 |
| `vault` | 5 | 2 | 0 | 0 |
| `pgbouncer` | 1 | 1 | 0 | 0 |

Details for the Citiviser-owned schema and exposure are in section 4.

### 2.7 Default privileges (production, 04:09Z)

`pg_default_acl` filtered to `anon`, `authenticated`, `service_role`, `PUBLIC`:

| For role | Schema | Object type | Grantees and privileges |
|---|---|---|---|
| `postgres` | `public` | tables (`r`) | `anon`, `authenticated`, `service_role`: DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| `postgres` | `public` | sequences (`S`) | `anon`, `authenticated`, `service_role`: SELECT, UPDATE, USAGE |
| `postgres` | `public` | functions (`f`) | `anon`, `authenticated`, `service_role`: EXECUTE |
| `supabase_admin` | `public` | tables (`r`) | `anon`, `authenticated`, `service_role`: same 8 privileges |
| `supabase_admin` | `public` | sequences (`S`) | `anon`, `authenticated`, `service_role`: SELECT, UPDATE, USAGE |
| `supabase_admin` | `public` | functions (`f`) | `anon`, `authenticated`, `service_role`: EXECUTE |
| `supabase_admin` | `graphql` / `graphql_public` | tables, sequences, functions | `anon`, `authenticated`, `service_role`: ALL / USAGE / EXECUTE |
| `postgres` | `storage` | tables, sequences, functions | `anon`, `authenticated`, `service_role`: ALL / USAGE / EXECUTE |

The `postgres` and `supabase_admin` defaults in `public` are the direct source
of the 12 broad table ACLs. `users` and `venues` only avoided the defaults
because `0007` revoked their ACLs after creation.

### 2.8 Ownership

- All 14 public tables, the 48 public indexes and `public.rls_auto_enable` are
  owned by `postgres`.
- `postgres` owns the database objects, has `BYPASSRLS` and is the migration
  connection role. The server application connects through `DATABASE_URL`
  (Postgres connection as `postgres` owner), so it bypasses RLS as designed.
- `FORCE ROW LEVEL SECURITY` is off on every public table. Owner privileges and
  `service_role` bypass are therefore full. This is intentional for the server
  path; the proposal does not force RLS or revoke owner/service_role access.
- `anon` and `authenticated` own nothing.

---

## 3. RLS policy inventory and analysis

Production has 19 policies in schema `public` (04:08Z). `pg_policies` output:

| Table | Policy | Permissive | Command | Roles | USING | WITH CHECK |
|---|---|---|---|---|---|---|
| `audit_log` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `blogs` | `blogs_select_published` | PERMISSIVE | SELECT | anon, authenticated | `status = 'published' AND deleted_at IS NULL` | null |
| `bookings` | `bookings_select_party` | PERMISSIVE | SELECT | authenticated | `auth.uid()::text = guest_uid OR auth.uid()::text = owner_uid` | null |
| `error_logs` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `leads` | `leads_select_party` | PERMISSIVE | SELECT | authenticated | `auth.uid()::text = guest_uid OR auth.uid()::text = owner_uid` | null |
| `moderation_logs` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `notifications` | `notifications_select_own` | PERMISSIVE | SELECT | authenticated | `auth.uid()::text = uid` | null |
| `notifications` | `notifications_update_own` | PERMISSIVE | UPDATE | authenticated | `auth.uid()::text = uid` | `auth.uid()::text = uid` |
| `pipeline_runs` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `pipeline_saves` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `rate_limits` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `users` | `users_delete_admin` | PERMISSIVE | DELETE | authenticated | `(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'` | null |
| `users` | `users_deny_direct_data_api` | **RESTRICTIVE** | ALL | anon, authenticated | `false` | `false` |
| `users` | `users_select_own_or_admin` | PERMISSIVE | SELECT | authenticated | `auth.uid() = id OR auth.uid() = supabase_uid OR app_metadata.role = 'admin'` | null |
| `users` | `users_update_own` | PERMISSIVE | UPDATE | authenticated | `auth.uid() = id OR auth.uid() = supabase_uid` | same |
| `utr_ledger` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `venue_reviews` | `deny_client_access` | PERMISSIVE | ALL | anon, authenticated | `false` | `false` |
| `venues` | `venues_deny_direct_data_api` | **RESTRICTIVE** | ALL | anon, authenticated | `false` | `false` |
| `venues` | `venues_select_public` | PERMISSIVE | SELECT | anon, authenticated | `deleted_at IS NULL AND (status = 'published' OR status = 'unclaimed')` | null |

Note: expressions in `pg_policies` use `(select auth.uid())` caching; the table
above abbreviates the repeated `SELECT` form.

### 3.1 RLS evaluation

- **All 14 tables have RLS enabled.** No table has FORCE RLS.
- **No role has a BYPASSRLS path into a client request** except `service_role`
  (intended). `authenticator` does not have BYPASSRLS. It can switch to `anon`,
  `authenticated` or `service_role` according to the verified JWT role claim.
  An `authenticated` JWT reaches only the `authenticated` role.
- **`deny_client_access` is not restrictive.** It is a `PERMISSIVE` `FOR ALL`
  policy with `USING (false)` and `WITH CHECK (false)`. PostgreSQL combines
  permissive policies with OR. On the 8 tables where it is the only policy,
  `false` still denies today. On the other 4 tables with broad ACLs it does not
  exist at all:
  - `blogs`: the only applicable policy is `blogs_select_published`
    (permissive). Therefore the broad SELECT grant actually returns published
    rows to `anon` and `authenticated`.
  - `bookings`: `bookings_select_party` (permissive) allows an authenticated
    guest or venue owner to SELECT their own booking rows, including UTR,
    ID-document URL, host UPI and contact fields.
  - `leads`: `leads_select_party` allows an authenticated guest or owner to
    SELECT their own lead rows, including contact PII.
  - `notifications`: allows an authenticated user to SELECT and UPDATE their
    own notifications.
- **Command coverage:** Policies cover SELECT for public/party tables and
  UPDATE for `notifications` and `users`. There is no client INSERT policy
  anywhere. DELETE is allowed only for `users` to an admin JWT, but `users`
  has no client table grant and has a restrictive deny policy, so it remains
  denied. `blogs`, `bookings`, `leads`, `notifications` have no client INSERT,
  UPDATE (except notifications own), or DELETE policy; RLS blocks those even
  though the table ACL allows them.
- **Restrictive deny on `users` and `venues`:** the restrictive false policy
  is ANDed with all permissive policies. Even the permissive
  `venues_select_public`, `users_select_own_or_admin`, `users_update_own` and
  `users_delete_admin` policies cannot grant access. `0007` and the separate
  ACL revoke both hold.
- **Policies never target PUBLIC:** every policy role list is
  `{anon, authenticated}` or `{authenticated}`. PUBLIC has no applicable policy
  and no table privileges.
- **No `deny_client_access` policy on `bookings`, `leads`, `notifications`,
  `blogs`:** their only protection on those four tables is the allow policy
  itself. Because the table ACL is broad, those policies are currently the
  active access path through PostgREST.
- **Views/functions cannot bypass the table restrictions:** `public` has no
  views, no materialized views and no foreign tables. It has one function,
  `rls_auto_enable`, not executable by `anon`/`authenticated`/`PUBLIC`.

The policy named `deny_client_access` is therefore **not proof of denial by
itself** on the allow-policy tables. The expressions, commands, roles and
policy combination were checked directly.

---

## 4. Function, RPC, view and privileged-execution audit

### 4.1 Citiviser schema (`public`)

| Function | Owner | Args | SECURITY | search_path | Execute ACL | Caller authorization | Verdict |
|---|---|---|---|---|---|---|---|
| `public.rls_auto_enable()` | `postgres` | none | DEFINER | `search_path=pg_catalog` (pinned) | `postgres`, `service_role` only | Event trigger only; no client execute; event trigger owned by `postgres` | Safe. It only enables RLS on newly created `public` tables. `EXECUTE` denied to `anon`, `authenticated` and `PUBLIC` in production. |

`public` has no other function or procedure, no view, no materialized view and
no sequence. The application uses no Supabase `.rpc()` calls anywhere in
`app/`, `lib/`, `components/`, `db/`, `supabase/functions/mcp/` or `scripts/`.
The only `.from()` calls against Supabase in application code are in the MCP
Edge Function (`supabase/functions/mcp/index.ts`), which uses the server-side
service-role client after OAuth verification. No Citiviser RPC endpoint exists
to call.

### 4.2 Platform functions that are executable by browser roles

| Object | Schema | Owner | SECURITY | search_path | Execute | Assessment |
|---|---|---|---|---|---|---|
| `auth.uid()`, `auth.jwt()`, `auth.role()`, `auth.email()` | `auth` | `supabase_auth_admin` | INVOKER | not set | PUBLIC | Needed by RLS policies and PostgREST. They read only `request.jwt.claims`/`request.jwt.claim` GUCs. No table access. No privilege escalation found. |
| `graphql_public.graphql(operationName, query, variables, extensions)` | `graphql_public` | `supabase_admin` | INVOKER | not set | PUBLIC, anon, authenticated, service_role | Platform GraphQL entry point. Runs as caller, so it inherits caller table ACLs and RLS. Callers have no privileges on the 12 tables after remediation, so it cannot read Citiviser tables. Before remediation it could only reach what caller ACL+RLS already allowed. Residual platform surface; disable GraphQL API if unused (Auth/API setting, not changed). |
| 20 `storage.*` helper functions | `storage` | `supabase_storage_admin` | INVOKER | mostly unset | PUBLIC | Platform storage API helpers; no Citiviser tables. |
| 3 `storage` SECURITY DEFINER functions: `protect_active_lifecycle_states`, `reconcile_lifecycle_state`, `wake_lifecycle_state` | `storage` | `supabase_storage_admin` | DEFINER | `search_path=pg_catalog` (pinned) | `supabase_storage_admin`; `reconcile_lifecycle_state` also `service_role` | Not executable by `anon`/`authenticated`/`PUBLIC`. Touch only `storage` lifecycle tables. Not Citiviser-owned. |
| 54 `extensions.*` functions | `extensions` | `postgres` / `supabase_admin` | INVOKER | mostly unset | PUBLIC | Cryptographic, UUID, `pg_stat_statements` and platform event-trigger helpers. No customer tables. `extensions` schema is not a Citiviser application schema. |
| 19 `realtime.*` functions | `realtime` | platform | INVOKER | unset | PUBLIC | Platform realtime helpers. Not Citiviser-owned. |

`vault` and `pgbouncer` SECURITY DEFINER functions are not executable by
`anon`/`authenticated`.

### 4.3 Other platform surfaces (observed, not Citiviser-owned)

- `storage.objects` and `storage.buckets` have table grants to `anon` and
  `authenticated` (SELECT/INSERT/UPDATE/DELETE on `objects`; RLS enabled on
  all storage tables). `pg_policies` returned **0** policies for schemas other
  than `public`, so RLS denies all client rows on storage tables today. This is
  a platform-managed area; if storage RLS policies are added in the future,
  review them separately. Citiviser uploads use unsigned Cloudinary, not
  Supabase Storage.
- `auth.users` and other `auth` tables have no grant to `anon`/`authenticated`.
  ACL entries list only `supabase_auth_admin`, `postgres`, `dashboard_user`.
- `graphql` / `graphql_public` default privileges are platform-managed and
  grant `anon`/`authenticated` ALL on objects created there. There are no
  application tables in those schemas.
- The `supabase_realtime` publication has `puballtables = false` and no tables
  listed. No public table is currently published for Realtime.
- `supabase_read_only_user` has no `pg_db_role_setting` entry exposing
  PostgREST `db_schemas`; the API "Exposed schemas" setting is managed outside
  the database and was not readable with read-only SQL. The default Supabase
  exposure includes `public`; all statements above assume `public` is exposed
  to PostgREST, which the live grants and RLS policies confirm is the design.

---

## 5. Application-to-database access map

### 5.1 Clients and routes

| Path | Technology | Credential | Database surface used |
|---|---|---|---|
| Browser sign-in/session UI (`components/AuthProvider.tsx`, `AuthExpiredHandler.tsx`, `app/auth/complete/page.tsx`, `app/auth/callback/route.ts`) | `createBrowserClient` / SSR client | public anon/publishable key | **Auth only**: `auth.getSession`, `auth.getUser`, `signInWithOAuth`, `signInWithOtp`, `signOut`, `exchangeCodeForSession`. No `.from()`, no `.rpc()`. |
| Server session/claims (`lib/supabase/server.ts` `getServerClaims`/`getServerSession`) | `@supabase/ssr` server client | publishable key | Auth claims/session only. `getClaims()` verifies JWT through Supabase Auth. |
| Server service-role client (`getSupabaseServer`) | `@supabase/supabase-js` | `SUPABASE_SERVICE_ROLE_KEY` | Used only for `auth.admin`: `listUsers`, `getUserById`, `updateUserById` in `app/actions/admin.ts` and `lib/hostRole.ts`. No `.from()` table query in Next.js code. Runs as `service_role`. |
| MCP Edge Function (`supabase/functions/mcp/index.ts`) | Deno + `@supabase/supabase-js` | service-role key | `.from("venues")` (public field projection), `.from("users")` (host verification / caller profile lookup), `.from("leads")` (own inquiries, caller-filtered), `.from("bookings")` (`head:true` count only for venue availability). Every tool calls `requireUser()` and the OAuth middleware before the service-role query. Needs `service_role` SELECT on those four tables. |
| Server application data layer (`db/pool.ts`, `db/client.ts`, `db/repo/*`, `app/actions/*`, `app/api/*`, `lib/retention.ts`, `lib/audit.ts`, `instrumentation`) | `postgres` driver + Drizzle | `DATABASE_URL` (Postgres owner `postgres`) | All business table reads/writes as owner, bypassing RLS. `db/repo/rateLimit.ts` uses raw `getSql()` on `rate_limits`. `app/api/cron/*` is protected by `CRON_SECRET`; cron runs as the same owner connection. |
| Auth profile mirror (`lib/supabase/mirror.ts`) | Drizzle via server DB | owner | `users` SELECT/INSERT/UPDATE on every verified request to keep the canonical profile. |

No server route uses the browser anon key for table queries. No code uses
`SUPABASE_SERVICE_ROLE_KEY` in client bundles (only `lib/supabase/server.ts`,
which imports `server-only`).

### 5.2 Intended access model per object

| Object group | Tables | Public anon | Authenticated user | Host / owner | Guest | Admin | Intended route |
|---|---|---|---|---|---|---|---|
| Public venue data | `venues` | Published/unclaimed public fields only, via server and public APIs | Same as anon | Own listing management via server; host contact and UPI stay server-side | Read-only via public pages | Full via server actions | Server SSR/API (`db/repo/venues.ts`, `/`, `/venues`, `/venues/[slug]`, `/api/venues`, sitemap/feeds). `PUBLIC_DIRECTORY_COLUMNS` excludes owner email/phone/UPI/UID. Direct Data API not needed. |
| Public content | `blogs` | Published, non-deleted posts via server | Same | Author/admin writes via server | Read-only | Full via server | Server repo `db/repo/blogs.ts`, blog pages/feeds. Direct anon Data API read is not needed; it is public data but an unintended surface. |
| Private venue/booking data | `bookings` | None | Own booking only via server; UTR/payment evidence server-gated | Own venue bookings via server | Own booking via server | Full via server | `app/actions/booking.ts`, `db/repo/bookings.ts`, host/guest/admin pages, `/api/bookings`. Direct authenticated SELECT exposes all columns of own booking, including `utr`, `guest_id_document_url`, `host_upi_id`, `owner_email`, `host_phone`. Should be server-only. |
| Inquiries / leads | `leads` | None | Own leads via server; MCP own inquiries via verified service-role query | Own venue leads via server | Own inquiry via server | Full via server | `app/actions/leads.ts`, `db/repo/bookings.ts`, admin lead queue, MCP `get_my_inquiries`. Direct authenticated SELECT exposes guest contact PII and host quote fields. Should be server-only. |
| UTR / payment evidence | `utr_ledger` | None | None | Booking verification through server only | None direct | Server only | `app/actions/booking.ts`, `db/repo/bookings.ts`. No `.from("utr_ledger")` anywhere. Server-only. |
| Notifications | `notifications` | None | Own notifications via server route/action | Own venue notifications via server | Own via server | Server only | `db/repo/notifications.ts`, `app/actions/notifications.ts`, `/api/notifications`. Direct client SELECT/UPDATE not required. |
| Host profiles / identity | `users` | None | Own profile through server mirror only | Same | Same | Admin role actions via service-role Auth admin + owner DB | `lib/supabase/mirror.ts`, `app/actions/admin.ts`, MCP verified user lookup. No direct client table access. |
| Reviews | `venue_reviews` | None (public reviews rendered by server) | None direct | None direct | None direct | Server only | `db/repo/venues.ts`, venue page. Server-only |
| Internal logs and operations | `audit_log`, `error_logs`, `moderation_logs`, `pipeline_runs`, `pipeline_saves`, `rate_limits` | None | None | None direct | None direct | Admin via server UI | Server actions, `/api/log-error`, `/api/cron/*`, `lib/retention.ts`, `lib/audit.ts`, `db/repo/rateLimit.ts`. Server-only. |

**No legitimate browser table query exists.** Revoking direct `anon` and
`authenticated` table privileges does not remove any application feature.
The only two client-visible data paths that exist today—public blog reads and
party reads/writes on bookings/leads/notifications—are unintended Data API
paths created by the broad ACLs and permissive policies. The application
already serves all of those through server routes with owner credentials.

---

## 6. Reconciliation of R-03's migration-related privilege claim

### 6.1 What the migrations actually do

| Migration | Privilege change | Roles covered | Objects covered | Future objects |
|---|---|---|---|---|
| `0007_revoke_unsafe_client_grants` | `REVOKE ALL (columns)` and `REVOKE ALL PRIVILEGES` on `users`, `venues`; enables RLS; adds restrictive `users_deny_direct_data_api` and `venues_deny_direct_data_api`; verifies with `has_table_privilege`/`has_column_privilege` | `PUBLIC`, `anon`, `authenticated` | Only `users` and `venues` | No. Does not touch defaults, sequences, functions or other tables. |
| `0008_admin_lead_queue_index` | Index only | — | — | No privilege change. |
| `0009_restore_relational_integrity_constraints` | FKs/indexes only | — | — | No privilege change. |
| `0010_revoke_unneeded_postgrest_privileges` | Enables RLS on every `public` table; adds restrictive `citiviser_deny_direct_data_api`; revokes column and table ACLs per relation (`r`/`p`/`v`/`m`/`f`); revokes sequences (`ALL SEQUENCES`) and functions (`ALL FUNCTIONS`); plus `REVOKE ALL ON ALL TABLES/SEQUENCES/FUNCTIONS IN SCHEMA public`; `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public` for tables/sequences/functions; global `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`; verifies client table/column/sequence/function privileges, RLS, deny policy, `service_role` grants and `postgres` defaults | `PUBLIC`, `anon`, `authenticated` | All existing `public` relations, sequences, functions at execution time | Only for objects created by `postgres`. **Does not** alter `supabase_admin` defaults or any other creator role. Does not drop the old `deny_client_access` permissive policies. |
| `0011_public_directory_index` | Index only | — | — | No privilege change. |

Every `REVOKE`/`GRANT` statement in `0007`–`0011` was inspected. Only `0007`
and `0010` change privileges. `0010` covers `PUBLIC`, `anon` and
`authenticated` for existing objects and functions, and the `postgres` default
privileges. It does not cover `supabase_admin` defaults (its own comment says
so and requires the dashboard "Automatically expose new tables" setting to be
disabled).

### 6.2 Why production differs from the R-03 replay result

1. **Production is at `0006` in history.** Rows are 7; newest `created_at` is
   `1791300000000` (`0006`). `0007`–`0011` are pending. The production history
   query was repeated in this task at 04:22Z and returned the same result.
2. **`0007` ran outside the runner.** Its effects exist on `users`/`venues`
   (ACL has no `anon`/`authenticated`; both restrictive deny policies exist),
   but there is no history row for `0007`. This matches the R-03 anomaly.
3. **`0010` has not run on production.** Evidence: no
   `citiviser_deny_direct_data_api` policy exists in `pg_policies`; the 12
   tables still have anon/authenticated ALL table ACLs; `postgres` and
   `supabase_admin` default ACLs still grant anon/authenticated ALL. `0010` is
   the only migration that removes those grants.
4. **R-03 built a production-state replica and then applied pending
   migrations `0007`–`0011`.** That includes `0010`. R-03's "zero client table
   or column grants" result is the **expected post-0010 state on the replica**,
   not the current production state. Both observations are correct for their
   respective states. R-03 did not inspect live production ACLs after the
   replay, so its statement was about the replica.
5. **A migration can leave an excessive privilege intact.** `0007` leaves 12
   tables untouched by design. `0010` leaves `supabase_admin` default ACLs
   intact, and therefore any future object created by `supabase_admin` will
   again inherit anon/authenticated grants. The isolated test confirmed this
   residual in the post-remediation database (section 10). It also leaves the
   old permissive `deny_client_access` policies in place; the new restrictive
   policy makes them harmless for denial, but the naming remains misleading.

Expected post-migration state vs actual production state:

| Check | Actual production (04:08Z) | After R-03 replay (0007–0011) | After R-04 proposal (isolated) |
|---|---|---|---|
| anon/auth table privileges on 12 tables | ALL (incl. MAINTAIN) | 0 | 0 |
| anon/auth table and column privileges on users/venues | 0 | 0 | 0 |
| anon/auth column privileges on 12 tables | implied on every column | 0 | 0 |
| anon/auth sequence/function privileges in public | none exist / no execute | 0 | 0 (no sequences; function not executable) |
| `postgres` public defaults for anon/auth | broad | revoked | revoked |
| `supabase_admin` public defaults for anon/auth | broad | broad | broad (platform residual) |
| restrictive deny policy on every public table | only users, venues | every table (`citiviser_deny_direct_data_api`) | every table (12 `citiviser_deny_direct_data_api` + existing 2) |
| permissive `deny_client_access` policies | 8 tables | remain | replaced by restrictive on those 8 tables |

---

## 7. Confirmed security findings, severity and evidence

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| F-01 | **HIGH** | **12 public tables grant ALL table privileges to `anon` and `authenticated`.** This includes SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER and PG17 MAINTAIN. RLS currently limits rows, but the grants are a live excessive privilege and create direct Data API exposure on 4 tables. | Production `pg_class.relacl` shows `anon=arwdDxtm` and `authenticated=arwdDxtm` on 12 tables. `has_table_privilege` true for all 8 privileges. 04:08Z–04:14Z. Isolated pre-test: anon SELECT on `blogs` returned the published row; authenticated guest SELECT on `bookings`/`leads` returned own rows; own notification UPDATE changed 1 row; anon `TRUNCATE public.rate_limits` succeeded (rolled back). |
| F-02 | **HIGH** | **Default privileges for `postgres` and `supabase_admin` in `public` grant ALL on new tables, sequences and functions to `anon`, `authenticated` and `service_role`.** This is the cause of F-01 and will recreate it on every new object created by either role. | Production `pg_default_acl` 04:09Z. Isolated post-remediation probe: `supabase_admin` created a table and `anon`/`authenticated` inherited SELECT (recorded residual; requires platform setting). `postgres`-created probe had no client grants after the fix. |
| F-03 | **MEDIUM** | **The `deny_client_access` policies on 8 tables are PERMISSIVE, not RESTRICTIVE.** They deny today only because each is `false` and no other permissive policy exists on those 8 tables. On `blogs`, `bookings`, `leads`, `notifications` no deny policy exists at all, so their allow policies are active through the broad ACL. Permissive policies combine with OR; a later permissive policy would open access despite a policy named "deny". `users`/`venues` correctly use RESTRICTIVE denies. | Production `pg_policies` 04:08Z (section 3). Isolated pre-test: party reads/own notification update succeeded through those policies. |
| F-04 | **LOW / platform residual** | **Platform-owned surfaces remain outside Citiviser's migration control:** `supabase_admin` default ACLs, `graphql_public.graphql` with PUBLIC execute, storage schema table grants to anon/auth (RLS enabled with 0 policies), extensions schema USAGE/PUBLIC execute. None exposes Citiviser data now: no storage policies exist; GraphQL runs as invoker and callers have no Citiviser table privileges; extensions functions are not application data. | Production catalog 04:09Z–04:14Z: default ACLs, `pg_policies` outside public = 0 rows, `auth`/`storage` ACLs, function ACLs. |
| F-05 | **MEDIUM (exposure, not config)** | **Current Data API path exposes party-sensitive rows that should be server-only.** Authenticated guests/owners can read their own `bookings` (including `utr`, `guest_id_document_url`, `host_upi_id`, `owner_email`, `host_phone`), own `leads` (contact PII), own `notifications`, and can update own notifications directly; anon and authenticated can read published `blogs` directly. Cross-user and admin reads are denied by RLS/ACL (verified). | Production ACL + policy analysis. Isolated tests before remediation: guest1 bookings rows=1 own, unrelated user=0; guest1 leads=1; other notification update=0, own=1; admin users SELECT=42501; anon/authenticated error_logs/audit_log=0 rows. |
| F-06 | **INFO / limitation** | R-03 limitations remain: production schema drift (10 extra columns, 20 type/default diffs, index differences, non-unique `venues_slug_idx`), no row-level backup, no platform PITR, `error_logs` orphan FK intentionally excluded, `0000`/`0001` timestamp backfill, `0007` effects without history row. | R-03 report; re-confirmed migration history 7 rows / max `1791300000000` at 04:22Z. |

No finding showed an unauthenticated or cross-user read of bookings, leads,
UTR ledger, users, error logs or admin data in production. The immediate risk
is the excessive ACL/default layer plus the party/public Data API policies
that become reachable through it.

---

## 8. Object-specific proposed remediation SQL (not executed on production)

This SQL was executed and tested only on the isolated local databases
(section 9). It is **not** written to `db/migrations/`.

Design:

- Per object on all 12 affected tables: revoke table privileges and all
  current column privileges from `PUBLIC`, `anon`, `authenticated`; replace the
  permissive `deny_client_access` (where present) with a `RESTRICTIVE` deny
  policy named `citiviser_deny_direct_data_api` for `ALL` commands to
  `anon, authenticated`.
- `users` and `venues` need no change; their ACLs are already clean and their
  restrictive deny policies already exist.
- Revoke `postgres` default privileges in `public` for tables, sequences and
  functions from `PUBLIC`, `anon`, `authenticated`; revoke the global
  `PUBLIC` function default for `postgres`.
- Preserve: schema `USAGE` on `public` and `auth`, `auth.uid()`/`auth.jwt()`
  helpers, `service_role` grants and defaults, `postgres` owner access, all
  existing legitimate policies on `users`/`venues`.
- Platform prerequisite (cannot be run by `postgres`): in Supabase, disable
  Data API **"Automatically expose new tables"** and have the platform owner
  revoke `supabase_admin`'s default ACLs in `public` for `anon` and
  `authenticated` (or open a Supabase support request/use the dashboard SQL
  editor as the platform admin role). Without this, future objects created by
  `supabase_admin` can still inherit broad grants. The isolated test records
  this residual.

```sql
-- R-04 proposed least-privilege remediation (UNEXECUTED ON PRODUCTION).
-- Run as the postgres owner over the session connection (port 5432), in one
-- transaction, with lock_timeout set. Keeps schema USAGE, auth helpers,
-- service_role and postgres owner access.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- public.audit_log
REVOKE ALL PRIVILEGES ON TABLE public.audit_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "actor_uid", "actor_email", "action", "target_type", "target_id", "ip", "user_agent", "metadata", "created_at", "entity_type", "entity_id") ON TABLE public.audit_log FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.audit_log;
CREATE POLICY citiviser_deny_direct_data_api ON public.audit_log AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.blogs
REVOKE ALL PRIVILEGES ON TABLE public.blogs FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "slug", "title", "subtitle", "body", "cover_image", "excerpt", "status", "category", "seo_title", "seo_description", "ai_generated", "ai_prompt", "ai_model", "verified_by", "verified_at", "author_uid", "author_name", "view_count", "read_time_min", "published_at", "metadata", "created_at", "updated_at", "deleted_at", "schema_version", "seo_keywords") ON TABLE public.blogs FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.blogs;
CREATE POLICY citiviser_deny_direct_data_api ON public.blogs AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.bookings
REVOKE ALL PRIVILEGES ON TABLE public.bookings FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "venue_id", "venue_slug", "venue_name", "venue_city", "venue_image", "lead_id", "owner_uid", "owner_email", "host_name", "host_phone", "host_upi_id", "guest_uid", "guest_name", "guest_email", "guest_phone", "event_date", "time_slot", "guest_count", "event_type", "special_requests", "total_amount", "advance_percentage", "advance_amount", "balance_amount", "platform_fee", "utr", "utr_submitted_at", "utr_verified", "utr_verified_at", "status", "metadata", "created_at", "updated_at", "deleted_at", "schema_version", "checkout_date", "guest_id_document_url", "utr_rejected_reason") ON TABLE public.bookings FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.bookings;
CREATE POLICY citiviser_deny_direct_data_api ON public.bookings AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.error_logs
REVOKE ALL PRIVILEGES ON TABLE public.error_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "message", "stack", "digest", "url", "category", "user_agent", "ip", "user_id", "extra", "created_at") ON TABLE public.error_logs FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.error_logs;
CREATE POLICY citiviser_deny_direct_data_api ON public.error_logs AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.leads
REVOKE ALL PRIVILEGES ON TABLE public.leads FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "venue_id", "owner_uid", "guest_uid", "guest_name", "guest_email", "guest_phone", "event_date", "guest_count", "event_type", "message", "time_slot", "host_quote", "host_quote_amount", "host_viewed_at", "read_by_host", "status", "expires_at", "metadata", "created_at", "updated_at", "deleted_at", "schema_version") ON TABLE public.leads FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.leads;
CREATE POLICY citiviser_deny_direct_data_api ON public.leads AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.moderation_logs
REVOKE ALL PRIVILEGES ON TABLE public.moderation_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "type", "doc_id", "author_uid", "decision", "reason", "scores", "created_at") ON TABLE public.moderation_logs FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.moderation_logs;
CREATE POLICY citiviser_deny_direct_data_api ON public.moderation_logs AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.notifications
REVOKE ALL PRIVILEGES ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "uid", "type", "title", "message", "link", "venue_id", "booking_id", "read", "created_at") ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.notifications;
CREATE POLICY citiviser_deny_direct_data_api ON public.notifications AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.pipeline_runs
REVOKE ALL PRIVILEGES ON TABLE public.pipeline_runs FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "started_at", "finished_at", "leads_found", "leads_saved", "errors", "notes") ON TABLE public.pipeline_runs FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.pipeline_runs;
CREATE POLICY citiviser_deny_direct_data_api ON public.pipeline_runs AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.pipeline_saves
REVOKE ALL PRIVILEGES ON TABLE public.pipeline_saves FROM PUBLIC, anon, authenticated;
REVOKE ALL ("key", "name", "city", "phone", "saved_at", "expires_at") ON TABLE public.pipeline_saves FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.pipeline_saves;
CREATE POLICY citiviser_deny_direct_data_api ON public.pipeline_saves AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.rate_limits
REVOKE ALL PRIVILEGES ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;
REVOKE ALL ("key", "count", "reset_at", "updated_at") ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.rate_limits;
CREATE POLICY citiviser_deny_direct_data_api ON public.rate_limits AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.utr_ledger
REVOKE ALL PRIVILEGES ON TABLE public.utr_ledger FROM PUBLIC, anon, authenticated;
REVOKE ALL ("utr", "booking_id", "lead_id", "guest_uid", "submitted_at", "status", "updated_at") ON TABLE public.utr_ledger FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.utr_ledger;
CREATE POLICY citiviser_deny_direct_data_api ON public.utr_ledger AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- public.venue_reviews
REVOKE ALL PRIVILEGES ON TABLE public.venue_reviews FROM PUBLIC, anon, authenticated;
REVOKE ALL ("id", "venue_id", "author_uid", "author_name", "rating", "text", "created_at", "updated_at", "deleted_at") ON TABLE public.venue_reviews FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS deny_client_access ON public.venue_reviews;
CREATE POLICY citiviser_deny_direct_data_api ON public.venue_reviews AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Default privileges for objects later created by the migration role postgres.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

COMMIT;
```

SQL note: the column lists above come from the live production catalog
(queried 2026-12-15 04:52Z) and include the R-03 production-drift columns
(`audit_log.entity_type`/`entity_id`, `blogs.metadata`, `bookings.metadata`,
`leads.metadata`). The isolated replica used the same per-object statements
with its local column lists (drift columns absent) and proved the table-level
and column-level revokes. The table-level `REVOKE ALL PRIVILEGES` is the
effective change; the explicit column revokes are defensive. Before execution,
regenerate the column lists from the live catalog to cover any last-minute
drift.

State of `users` and `venues`: already clean from `0007`; no change is proposed.
State of `public.rls_auto_enable`: already has no `anon`/`authenticated`/`PUBLIC`
execute; no change is proposed.
State of sequences/functions in `public`: no sequence exists; no client-executable
function exists; only default privileges are excessive for future objects.

### 8.1 Dependency on pending migrations and R-03 findings

- Pending migration `0010` would perform a broader version of the same
  cleanup. This proposal is compatible with it: `0010` drops and recreates
  `citiviser_deny_direct_data_api` on every table and repeats the revokes. If
  `0010` is later applied, it will also cover `users`/`venues` and any objects
  created in the meantime. Do not mark `0010` as applied, and do not edit any
  applied migration file.
- Because production schema is not the exact `0000`–`0006` product and the
  R-03 path does not converge, choose one of these before production:
  1. execute these object-specific statements as a separately approved
     operational change (history stays at `0006`; an out-of-band change record
     must be kept), or
  2. schedule pending `0010` (plus `0007`/`0011`) through the migration runner
     after resolving schema drift and backup prerequisites.
  Do not do both blindly; `0010` is idempotent, but operational history must be
  accurate.
- The migration-number collision and drift must be reconciled before adding
  any new numbered migration. This proposal is not in `db/migrations/`.

---

## 9. Isolated database setup and test methodology

### 9.1 Environment

| Item | Value |
|---|---|
| PostgreSQL | 17.12 (`@embedded-postgres/linux-x64@17.12.0-beta.19`), loopback `127.0.0.1:55437`, trust auth, data dir `/tmp/r04/pgdata` |
| Reason for major | Production is PostgreSQL 17.6; 17.12 is the same major. |
| Databases | `r04_run1`, `r04_run2`, `r04_run3` — each dropped, recreated and rebuilt from scratch per run |
| Cost | 0 (local only) |
| Production connection from tests | None. Test scripts connect only to `127.0.0.1:55437`. |
| Synthetic identities | `u-host` (venue owner/host), `u-guest1` (ordinary user and booking/lead guest), `u-guest2` (other ordinary user and other booking guest), `u-other` (unrelated ordinary user), `u-admin` (admin claim), plus `anon` and `service_role` |
| Synthetic data | 5 users, 3 venues (published claimed, pending, unclaimed), 2 leads, 2 bookings, 1 UTR, 2 notifications, 2 blogs (published + draft), 1 audit log, 1 moderation log, 1 error log, 1 pipeline run, 1 pipeline save, 1 rate-limit row, 1 review. All rows synthetic. No production row copied. |

### 9.2 Replica construction (before state)

Because the R-03 encrypted snapshot lived in `/tmp/r03` and this sandbox was
recreated, that artifact was not available. The replica was rebuilt from the
best available repository sources plus the live catalog facts:

1. Create `supabase_admin` (NOLOGIN, SUPERUSER locally to mirror production's
   `rolsuper=true`) and run `db/bootstrap/supabase-surface.sql` (roles `anon`,
   `authenticated`, `service_role`, `authenticator`, schema `auth`, `auth.uid`,
   `auth.jwt`, USAGE grants, `postgres` default privileges for `public`).
2. Add `supabase_admin` default privileges in `public` matching production
   (`GRANT ALL ON TABLES/SEQUENCES/FUNCTIONS TO anon, authenticated, service_role`).
3. Create the Supabase platform surface present in production:
   `public.rls_auto_enable()` (SECURITY DEFINER, `search_path=pg_catalog`,
   execute only `postgres`/`service_role`) and event trigger `ensure_rls`.
   This is what enables RLS on `venue_reviews` in production; the local
   cluster does not ship it.
4. Apply migrations `0000`–`0007` from the working tree in journal order.
   This produces the production effect set: 14 tables, 19 policies, RLS on all
   14, broad ACLs on 12 tables, revoked ACLs on `users`/`venues`, broad
   `postgres` defaults, modeled `supabase_admin` defaults.
5. Insert the synthetic data set (section 9.1) as owner.
6. Run a pre-test inventory assertion: 14 tables, 19 policies, 12 broad ACLs,
   2 restrictive deny policies, 8 permissive `deny_client_access`, broad
   defaults, `rls_auto_enable` not executable by clients.

### 9.3 Identity and request-path simulation

Each statement ran in a fresh transaction:

```sql
BEGIN;
SET LOCAL ROLE <anon | authenticated | service_role>;
SELECT set_config('request.jwt.claims', '<JSON claims>', true);
<test statement>;
ROLLBACK;
```

- `anon`: claims `{"role":"anon"}`.
- Ordinary/guest/host/admin: claims include the Supabase-shaped `sub`, `role:
  "authenticated"`, `email`, `email_verified`, `app_metadata` (`role: "host"`
  for host, `role: "admin"` for admin, `{}` for ordinary users). This is the
  same contract PostgREST uses: switch to the JWT role and set
  `request.jwt.claims` for `auth.uid()`/`auth.jwt()`.
- `service_role`: `SET LOCAL ROLE service_role` with no JWT claims; it has
  `BYPASSRLS`, matching its trusted server use.
- `postgres`: owner server connection path.
- `auth.uid()` was asserted to return the claim `sub` (`u-guest1`) inside a
  request transaction before and after remediation.

Limitations recorded:

- No PostgREST HTTP server binary was available locally. The tests exercise the
  same PostgreSQL session contract PostgREST uses (role switch + JWT claims
  GUC + RLS + ACL), not the HTTP/JSON serialization layer. The HTTP layer adds
  no privilege beyond the database role it sets.
- No production rows are present. The tests prove catalog ACL, default-ACL
  and RLS-policy behavior on synthetic identities and data. They do not prove
  production row counts, production PostgREST configuration, or actual
  Supabase runtime behavior.
- The replica uses the repository schema (`0000`–`0007`) and does not
  reproduce the R-03 schema drift (10 production-only columns, 20 type/default
  differences, index differences, 14 FKs from `0000` vs 0 in production
  before `0009`). None of those differences change the ACL, default-ACL,
  function or policy definitions under test. The proposal's column lists are
  taken from the live production inventory (section 2.4) where they differ.
- The R-03 row-level backup gap remains: no restorable row-level backup exists.
- The `auth`, `storage`, `graphql_public` and `extensions` platform objects
  were inventoried in production but were not reproduced fully in the local
  cluster; they are not touched by the proposal.

---

## 10. Positive and negative test results

Three independent clean runs were executed: each dropped and recreated its
database, rebuilt the production-state replica, ran the pre-test privileged
access suite, applied the proposal, and repeated the full inventory and
functional/negative suite. Each run executed **186 assertions plus 1 run
summary** (187 check entries) with **0 failures**.

Timing (local PG17, synthetic data): pre-test suite 73–78 ms; remediation SQL
10–13 ms; post test suite 141–190 ms.

### 10.1 Before remediation (production-state replica)

| Test (identity) | Expected | Result |
|---|---|---|
| Inventory: 12 tables have anon/auth ALL incl. MAINTAIN/TRUNCATE/REFERENCES/TRIGGER | pass | PASS |
| Inventory: `users`/`venues` have no anon/auth table privilege | pass | PASS |
| Inventory: RLS on all 14, FORCE off | pass | PASS |
| Inventory: 8 permissive `deny_client_access`; restrictive only users/venues; postgres + supabase_admin defaults broad | pass | PASS |
| anon SELECT `blogs` | published only | PASS — 1 row (published); draft hidden |
| anon SELECT `bookings` / `utr_ledger` / `audit_log` | 0 rows | PASS — 0 |
| anon SELECT `venues` / `users` | denied | PASS — 42501 |
| anon INSERT `notifications` | denied by RLS | PASS — 42501 |
| anon TRUNCATE `rate_limits` | excessive privilege present | PASS — succeeded, rolled back |
| auth.uid() under guest1 claims | `u-guest1` | PASS |
| guest1 SELECT `bookings` | own only | PASS — 1 row `b-1`; `b-2` filtered |
| unrelated user SELECT `bookings` | 0 | PASS — 0 |
| guest1 SELECT `leads` | own only | PASS — 1 row |
| guest1 SELECT `utr_ledger` | 0 rows (false policy) | PASS — 0 |
| guest1 SELECT `notifications` | own only | PASS — 1 row |
| guest1 UPDATE other notification | 0 rows | PASS — 0 |
| guest1 UPDATE own notification | allowed by current Data API policy | PASS — 1 row, rolled back |
| guest1 SELECT `error_logs` / `audit_log` | 0 rows | PASS — 0 |
| guest1 DELETE `moderation_logs` | 0 rows | PASS — 0 |
| guest1 SELECT `blogs` | published only | PASS — 1 row |
| guest1 UPDATE `users` | denied | PASS — 42501 |
| admin JWT SELECT `users` | denied (0007 restrictive deny) | PASS — 42501 |
| admin JWT SELECT `error_logs` | 0 rows | PASS — 0 |
| guest1 EXECUTE `rls_auto_enable()` | denied | PASS — 42501 |
| `service_role` SELECT users/venues/bookings/leads | allowed | PASS — 5 / 3 / 2 / 2 rows |
| `service_role` UPDATE venue | allowed | PASS — 1 row, rolled back |
| owner `postgres` public directory query | allowed | PASS — 1 row |

### 10.2 After remediation

| Test | Result |
|---|---|
| 14 tables: anon/auth zero table privileges (all 8) and zero column privileges | PASS (all 14) |
| 14 tables: RLS enabled, FORCE off, service_role SELECT preserved | PASS (all 14) |
| 14 tables have a RESTRICTIVE deny policy for anon/auth | PASS — 12 `citiviser_deny_direct_data_api` + 2 existing |
| `postgres` public defaults for tables/sequences/functions: no anon/auth/PUBLIC; service_role kept | PASS |
| `postgres` global function default for PUBLIC revoked | PASS |
| `supabase_admin` public defaults for anon/auth still present | PASS — recorded residual (6 anon/auth entries, 9 total incl. service_role) |
| `public.rls_auto_enable` not executable by anon/auth/PUBLIC | PASS |
| Schema `USAGE` kept for anon/auth, CREATE false | PASS |
| No public sequences | PASS |
| anon and authenticated SELECT count on each of 14 tables | PASS — 42501 for all 28 cases |
| anon and authenticated TRUNCATE on each of 14 tables | PASS — 42501 for all 28 cases |
| anon/authenticated INSERT notifications | PASS — 42501 |
| authenticated UPDATE bookings by guest | PASS — 42501 |
| authenticated DELETE leads by guest | PASS — 42501 |
| authenticated UPDATE users (is_admin) | PASS — 42501 |
| anon and authenticated EXECUTE `rls_auto_enable()` | PASS — 42501 |
| auth.uid() still returns JWT claim for authenticated | PASS |
| service_role reads users/venues/bookings/leads | PASS — 5 / 3 / 2 / 2 |
| service_role UPDATE venue | PASS — 1 row, rolled back |
| owner public directory / public blog / guest booking / admin leads SELECT | PASS — 1 / 1 / 1 / 2 rows |
| owner UPDATE booking state | PASS — 1 row, rolled back |
| Accidental re-grant `GRANT SELECT ON bookings TO authenticated` in a rolled-back transaction | PASS — 0 rows (restrictive deny still blocks) |
| New table/sequence/function created by `postgres` | PASS — anon/auth have no privileges; service_role keeps SELECT/USAGE/EXECUTE |
| New table created by `supabase_admin` | PASS — anon/auth inherit SELECT (platform residual proven) |

All DML tests used synthetic rows inside transactions that were rolled back.
No test modified production.

---

## 11. Before-and-after privilege matrices (isolated environment)

### 11.1 Table privileges and policies

| Object | Before: anon/auth table privileges | Before: effective client access | After: anon/auth table + column privileges | After: policies | After: service_role |
|---|---|---|---|---|---|
| `audit_log` | ALL 8 | 0 rows | none | `citiviser_deny_direct_data_api` RESTRICTIVE + old permissive removed | preserved |
| `blogs` | ALL 8 | published SELECT | none | `blogs_select_published` (kept) + `citiviser_deny_direct_data_api` RESTRICTIVE | preserved |
| `bookings` | ALL 8 | own party SELECT | none | `bookings_select_party` (kept) + `citiviser_deny_direct_data_api` RESTRICTIVE | preserved |
| `error_logs` | ALL 8 | 0 rows | none | restrictive deny | preserved |
| `leads` | ALL 8 | own party SELECT | none | `leads_select_party` (kept) + restrictive deny | preserved |
| `moderation_logs` | ALL 8 | 0 rows | none | restrictive deny | preserved |
| `notifications` | ALL 8 | own SELECT + own UPDATE | none | own select/update policies kept + restrictive deny | preserved |
| `pipeline_runs` | ALL 8 | 0 rows | none | restrictive deny | preserved |
| `pipeline_saves` | ALL 8 | 0 rows | none | restrictive deny | preserved |
| `rate_limits` | ALL 8 | 0 rows; TRUNCATE allowed | none | restrictive deny | preserved |
| `utr_ledger` | ALL 8 | 0 rows | none | restrictive deny | preserved |
| `venue_reviews` | ALL 8 | 0 rows | none | restrictive deny | preserved |
| `users` | none | 0 / denied | none (no change) | `users_deny_direct_data_api` RESTRICTIVE + existing policies | preserved |
| `venues` | none | denied | none (no change) | `venues_deny_direct_data_api` RESTRICTIVE + existing public select policy | preserved |

Summary: 14 tables before with 19 policies (8 permissive deny, 2 restrictive
deny, 9 permissive allow); after with 23 policies (12 new restrictive
`citiviser_deny_direct_data_api` + 2 existing restrictive + 9 permissive
allow). 8 permissive `deny_client_access` policies were replaced. All 14
tables have RLS on and FORCE off before and after.

### 11.2 Default privileges

| For role | Schema / object | Before | After |
|---|---|---|---|
| `postgres` | `public` tables | ALL → anon, auth, service_role | ALL → service_role only |
| `postgres` | `public` sequences | ALL → anon, auth, service_role | SELECT/UPDATE/USAGE → service_role only |
| `postgres` | `public` functions | EXECUTE → anon, auth, service_role | EXECUTE → service_role only (+ owner) |
| `postgres` | global functions | PUBLIC EXECUTE default | PUBLIC revoked; only owner default entry |
| `supabase_admin` | `public` tables/sequences/functions | ALL/USAGE/EXECUTE → anon, auth, service_role | **unchanged** (platform residual; 6 anon/auth rows) |

### 11.3 Functions, schema, sequences

| Object | Before | After |
|---|---|---|
| `public.rls_auto_enable()` | EXECUTE: postgres, service_role; not anon/auth/PUBLIC | unchanged; not anon/auth/PUBLIC |
| `public` schema | anon/auth USAGE, no CREATE | unchanged |
| `public` sequences | none | none |
| `public` views/matviews/FKs? | none | none |
| `public` table ACLs for all 14 | 12 broad, 2 clean | 0 anon/auth table or column privileges on all 14 |
| 14 tables RLS | all on | all on |
| Restrictive deny policies | 2 | 14 |

---

## 12. Rollback and production rollout prerequisites

### 12.1 Rollback SQL (restores the pre-change state, including the insecure grants)

The proposal changes no data, only ACLs, policies and defaults. If a functional
regression is found, roll back in one transaction as `postgres`:

```sql
BEGIN;
-- Remove the restrictive denies added by the proposal on the 12 tables.
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.audit_log;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.blogs;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.bookings;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.error_logs;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.leads;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.moderation_logs;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.notifications;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.pipeline_runs;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.pipeline_saves;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.rate_limits;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.utr_ledger;
DROP POLICY IF EXISTS citiviser_deny_direct_data_api ON public.venue_reviews;

-- Restore the 8 original permissive deny policies.
CREATE POLICY deny_client_access ON public.audit_log FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.error_logs FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.moderation_logs FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.pipeline_runs FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.pipeline_saves FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.rate_limits FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.utr_ledger FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_client_access ON public.venue_reviews FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Restore the 12 broad table grants (production had no explicit column ACLs).
GRANT ALL PRIVILEGES ON TABLE public.audit_log, public.blogs, public.bookings,
  public.error_logs, public.leads, public.moderation_logs, public.notifications,
  public.pipeline_runs, public.pipeline_saves, public.rate_limits,
  public.utr_ledger, public.venue_reviews TO anon, authenticated;

-- Restore default privileges for the migration role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
COMMIT;
```

After rollback, `service_role`, `postgres` and all data remain unchanged.
The rollback restores the security risk of F-01/F-02/F-03; use it only for an
urgent compatibility failure, then fix forward. A row-level backup/restore is
still required before any production change because rollback SQL cannot
recover data if a human error occurs.

### 12.2 Production rollout prerequisites and approvals

1. **Written approval from the project owner and security owner** for
   production DDL. This report is a staged PASS and does not authorize
   production execution.
2. **Restorable backup first.** R-03 proved that the free plan has no
   platform backup and no PITR; create a restorable backup (paid PITR or a
   key-holder `pg_dump`) before running any production change. Keep the key
   and dump out of Git and chat.
3. **Platform data-API setting.** In Supabase project
   `ckdcdelruphylesnmwjv`: disable **"Automatically expose new
   tables"** for the Data API. This is an API/Auth setting and was not changed
   in this task. Also have the platform owner revoke `supabase_admin`'s
   `public` default ACLs for `anon`/`authenticated`, or accept the documented
   residual and re-check on every schema change.
4. **Migration reconciliation.** Decide between this object-specific
   operational change and pending migration `0010` (see section 8.1). Resolve
   the R-03 schema drift and the `0007` history gap before scheduling
   `0007`–`0011`. Do not edit applied migrations, do not mark migrations
   applied, and do not create a colliding migration number.
5. **Execution conditions.** Run as `postgres` owner over the session
   connection (port 5432, not the transaction pooler), in one transaction with
   `lock_timeout`; `REVOKE`/policy changes take brief `ACCESS EXCLUSIVE` locks
   on 14 small tables (272 rows in production). No data change is expected.
6. **Verification after execution.** Re-run the inventory queries:
   - `has_table_privilege` for anon/auth on all 8 privileges = false on all 14;
   - `has_any_column_privilege` anon/auth = false;
   - `pg_policies` shows restrictive deny on every public table;
   - `pg_default_acl` for `postgres` in `public` has no anon/auth/PUBLIC;
   - `service_role` still has SELECT/INSERT/UPDATE on the four MCP tables and
     all expected defaults;
   - migration histories unchanged (if operational change) or new row only for
     the approved migration.
7. **Application smoke tests.** Public pages `/`, `/venues`, a venue page,
   `/blog`, `/blog/[slug]`; sign-in and callback; lead submit, host quote,
   booking UTR submission; host listing edit; admin lead queue and admin team
   actions; MCP verified venue search/own inquiries. The app code needs no
   change because it uses owner/server connections and Auth-only browser
   clients. No deployment is needed for the SQL, but smoke tests need the
   running production app.
8. **Monitoring.** Watch `error_logs`, booking/lead failures, and denied
   requests from server routes after the change. Roll back only on a verified
   functional regression.

---

## 13. R-03 dependencies, unresolved schema drift and backup limitations

These items are inherited from R-03 and remain open. They do not change the
isolated privilege proof, but they are production-execution dependencies:

1. **Schema drift:** production differs from a `0000`–`0006` replay in 10
   production-only columns, 20 type/default differences, 13 vs 13 index sets
   and 9 differing index definitions; `venues_slug_idx` is non-unique with 2
   duplicate slug groups; production has 0 FKs and 0 CHECKs where the
   repository expects 19 FKs (18 after `0009`) until pending migrations run.
   The R-04 replica uses the repository schema for ACL/RLS tests and records
   this limitation.
2. **Migration history anomalies:** `0000`/`0001` have back-filled
   `created_at` values out of order; `0007` effects exist without a history
   row; `0007`–`0011` remain pending. History was re-read at 04:22Z: 7 rows,
   newest `1791300000000` (`0006`), unchanged.
3. **No restorable row-level backup:** `SUPABASE_LIST_BACKUPS` is empty and
   PITR is disabled (R-03); no production `DATABASE_URL`, no `pg_dump`, and
   password rotation is forbidden. Row export through SQL would expose PII.
   R-03's encrypted schema/security snapshot is not a row backup and is not in
   this sandbox (`/tmp/r03` is ephemeral).
4. **No production row tests:** all RLS and functional tests use synthetic
   rows. The isolated result does not prove production row contents, query
   volume, concurrent traffic or PostgREST runtime behavior.
5. **Platform surfaces:** `supabase_admin` defaults, storage/graphql/
   extensions schemas are platform-managed. The `supabase_admin` default ACL
   issue requires a Supabase API setting or platform owner action; a
   `postgres` migration cannot remove it.
6. **Error-log FK:** `error_logs.user_id` has 2 orphan values; `0009`
   deliberately leaves that FK out. No data repair was done.

---

## 14. Final verdict

**PASS — STAGED LEAST-PRIVILEGE PROVEN**

This verdict is bounded by the following exact evidence:

- The actual production privilege boundary was inventoried with read-only
  queries against project `ckdcdelruphylesnmwjv` (PostgreSQL 17.6): roles and
  memberships, schema ACLs, all 14 public table ACLs and RLS flags, all 19
  policies, column ACLs, sequences, functions, ownership, default privileges
  and platform exposure. `PUBLIC`, inherited roles, column privileges and
  default privileges are accounted for.
- The intended application boundary is established: the browser client is
  Auth-only; the Next.js server uses the owner connection; `service_role` is
  used only for verified MCP reads and Auth admin operations. No legitimate
  browser table query exists, so direct Data API privileges can be removed
  without breaking a feature.
- The production versus R-03 discrepancy is resolved: production is at
  `0006` history with `0007` effects applied out-of-band; `0010` is pending
  and is the migration that removes the 12 broad grants and `postgres`
  defaults. R-03's zero-grant result was the post-replay replica state, not
  the current production state.
- An object-specific, least-privilege, reversible proposal is written for
  every confirmed excessive object and default privilege. It preserves
  `service_role`, the owner server path, Auth helpers and schema USAGE.
- Three clean isolated PostgreSQL 17.12 runs passed all **187 checks** each
  with 0 failures. Positive tests prove server owner and `service_role`
  access and public-data queries still work. Negative tests prove denial for
  anon, ordinary users, venue owner, guest, unrelated user and admin on all
  protected paths, including direct table access, UTR/booking PII, unpublished
  venue data, logs, moderation, audit, pipeline/rate-limit data, restricted
  functions, cross-user reads and accidental re-grant defense. The residual
  `supabase_admin` default-ACL behavior was reproduced and is listed as a
  platform prerequisite.
- No production privilege, policy, schema, data, migration history, Auth
  setting or deployment was changed.

This staged PASS does **not** authorize production execution. Before any
production change, obtain the approvals in section 12.2, create a restorable
backup, disable automatic Data API exposure for new tables, resolve the
platform `supabase_admin` defaults, and reconcile pending migrations and
schema drift.
