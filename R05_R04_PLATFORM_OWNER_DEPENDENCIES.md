# R-05 Workstream D — R-04 Platform-Owner Privilege Dependencies

**Verdict: STAGED — PRODUCTION ACTIONS STILL PENDING**

Branch: `freebuff/09ff0a730e71fab52c0318a2`
Preserved R-04 report: `R04_DATABASE_PRIVILEGE_RLS_REPORT.md` (unchanged; staged 187-check proposal remains exact).

## Independent current production recheck (read-only)

- Supabase project `ckdcdelruphylesnmwjv`, PostgreSQL 17.x.
- Public tables: 14; RLS enabled on 14; FORCE RLS off 0 (as reported in R-04).
- `has_table_privilege` check: `anon` has any of SELECT/INSERT/UPDATE/DELETE on **12** tables; `authenticated` has any on **12** tables; `service_role` has SELECT on **14** tables. Broad client grants remain.
- Migration history: 7 rows, newest `1791300000000` (through `0006`). Pending migration effects and hidden 0010-only hardening are not production state.
- `information_schema.role_table_grants` showed zero rows through the read-only role, so the privilege check used `has_table_privilege()`, which returned the real broad-grant state. Do not use the empty `information_schema` view as proof of hardening.
- No production grants, RLS, policies, schema, migration history or Supabase API settings were changed.

## Remaining platform-owner actions

1. **Supabase-managed default ACL residual (`supabase_admin`)**
   - `postgres` cannot alter `supabase_admin` default privileges. The platform owner/Supabase support must apply or confirm removal of default client grants for objects created by `supabase_admin` in `public` and global default ACLs.
   - Required permission: Supabase organization owner plus Supabase Support/platform-owner intervention; ordinary `postgres` SQL is insufficient.
   - Review target (must be confirmed by platform owner before execution):
     - `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;`
     - same for sequences and functions; remove PUBLIC function EXECUTE if platform policy allows.
   - Do not run broad privilege changes without an approved window and verified backup/restore.

2. **Supabase API exposure settings**
   - In Dashboard → Project Settings → Data API / API: confirm/disable **“Automatically expose new tables”** and review exposed schemas. Keep only `public` if required for current design; remove unused exposed schemas if safe.
   - Required permission: Supabase project owner or organization administrator. This is a dashboard/platform setting and cannot be fully fixed by `postgres` SQL alone.
   - Record before/after values in an approved change ticket; do not toggle settings without approval.

3. **Future separately approved production migration**
   - Use the exact staged SQL in `R04_DATABASE_PRIVILEGE_RLS_REPORT.md`; do not alter it silently.
   - Preconditions: approved encrypted backup, restore-evidence record, migration preflight pass, R-03A data-bearing rehearsal pass, application compatibility check, and explicit production approval.
   - Rollback prerequisite: restore pre-change backup / revert approved deployment; 0007/0010 broad-grant reversal is not a safe SQL inverse.

## Execution checklist (later, separately approved)

- [ ] Confirm project identity `ckdcdelruphylesnmwjv` and PostgreSQL 17 backup/restore evidence.
- [ ] Record current `has_table_privilege` matrix and API settings.
- [ ] Capture approved encrypted backup and checksum.
- [ ] Apply platform-owner default ACL change with Supabase support/owner; verify `pg_default_acl`.
- [ ] Disable automatic table exposure and verify API behavior.
- [ ] In the approved window, apply staged migrations with `ON_ERROR_STOP`; verify 12 client-grant tables become zero, 14 service_role SELECT remain, RLS policies remain.
- [ ] Smoke-test `/api/health`, login, guest read paths, admin access and server actions.
- [ ] Record results and rollback decision point.

No claim is made that production is least-privilege hardened. R-04 remains staged until these platform-owner actions and a separate production change are complete.
