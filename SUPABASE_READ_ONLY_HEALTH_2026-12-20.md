# Supabase Production Read-Only Health Report — 2026-12-20

**Scope:** read-only inspection of the Citiviser production Supabase project.
**Change made:** none. No DDL, DML, migration, RPC, pause/resume, secret read, plan change or billing change.
**Cost:** ₹0.
**Performed:** 2026-12-20, 11:58–12:20 UTC. Account: connected Supabase integration, role `supabase_read_only_user`.

---

## 1. Project identity (derived from configuration, not from the display name)

| Source | Project reference | Evidence |
|---|---|---|
| Live production browser bundle | `ckdcdelruphylesnmwjv` | `https://citiviser.vercel.app` → 14 `/_next/static` chunks → the only `*.supabase.co` host referenced is `ckdcdelruphylesnmwjv.supabase.co` |
| MCP protected-resource metadata | `ckdcdelruphylesnmwjv` | `resource: https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`, `authorization_servers: …/auth/v1` |
| OAuth authorization-server metadata | `ckdcdelruphylesnmwjv` | `issuer: https://ckdcdelruphylesnmwjv.supabase.co/auth/v1` |
| Supabase management API | `ckdcdelruphylesnmwjv` | `SUPABASE_GET_PROJECT` returns `name: "Citiviser"`, `region: ap-northeast-2` |
| Production runtime | `ckdcdelruphylesnmwjv` | `GET /api/health` → `{"ok":true,"version":"02222d3","checks":{"postgres":{"ok":true,"latencyMs":4}}}` |

**Result: all five sources agree.** Identity is confirmed: `ckdcdelruphylesnmwjv` is the Citiviser production project.

Other projects in the same organisation were **not** selected by name. For the record, their current states are: `CFC-Workspace` (`dwnydqnolhsiaydqshjw`, ap-south-1) `INACTIVE`; `Indus` (`nxcogsybkpdzkubznlly`, ap-northeast-2) `INACTIVE`; `Citiviser-Free-Staging` (`rbvwlvvnznndtrmlrxeb`, ap-south-1) `INACTIVE`. The paused staging project is **not** the production target.

No service-role key, database password, JWT secret or OAuth secret was read, printed or used.

---

## 2. Current status

| Item | Value | Classification |
|---|---|---|
| Status | `ACTIVE_HEALTHY` | confirmed |
| Pause state | currently running (not paused) | confirmed |
| Resumed after a reported pause | not provable from available data | **unverified** — log retention covers roughly one day, and the November snapshot also recorded `ACTIVE_HEALTHY`; no pause/resume event is visible |
| Region | `ap-northeast-2` (Seoul) | confirmed |
| Postgres | 17.6.1.155 (`server_version` 17.6) | confirmed |
| Database | `postgres` | confirmed |
| Recovery state | `pg_is_in_recovery() = false` (primary) | confirmed |
| Database time zone / user | `supabase_read_only_user` session, IPv6 server address | confirmed |
| Compute size, plan, quota | not exposed by the connected tools | **unknown** |

### Availability probes (all unauthenticated, read-only)

| Endpoint | Result | Reading |
|---|---|---|
| `POST /functions/v1/mcp` `initialize` | 200, protocol `2025-11-25`, `serverInfo citiviser 0.1.0` | Edge Functions and downstream DB path are up |
| `GET /functions/v1/mcp` | 405 | expected method rejection, not an outage |
| `GET /auth/v1/.well-known/oauth-authorization-server` | 200, issuer correct, S256 + plain | Auth is up |
| `GET /auth/v1/.well-known/jwks.json` | 200, one ES256 key | Auth signing keys are published |
| `GET /auth/v1/health` | 401 `No API key found in request` | **gateway behaviour, not an outage** — this endpoint needs an `apikey` header |
| `GET /rest/v1/` | 401 | expected without `apikey` |
| `GET /storage/v1/status` | 200 | Storage is up |

The anonymous API key is not present in the public bundle (14 chunks, 0 matches), so an anonymous Data API read could **not** be executed without reading a secret. Not done by design.

### Connection mode

- The application connection string is an encrypted Vercel environment value and was not read. Exact mode used by the app: **unknown**.
- Pooler host `aws-0-ap-northeast-2.pooler.supabase.com` resolves (3 addresses) and TCP port **6543 is open**.
- Direct host `db.ckdcdelruphylesnmwjv.supabase.co` resolves to an IPv6 address only.
- The repository expects the transaction pooler (`postgresql://postgres.<ref>:…@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require`, `.env.example`).
- Pooler logs (`supavisor_logs`) recorded **270 events** in the 00:00–12:10 UTC window and **0 error/timeout events** in the last 24 h. The application's `/api/health` Postgres ping returned `ok` in 4 ms. This is consistent with a working pooled connection, but it does not prove which URL string is configured.

---

## 3. Schema and migration state

### Tables, RLS, policies, indexes

15 public base tables, **all with RLS enabled**, **0 with FORCE RLS**, **34 policies**, **62 indexes**, **0 invalid indexes**.

| Table | RLS | Policies | Indexes | Exact rows |
|---|---|---|---|---|
| audit_log | on | 2 | 6 | 4 |
| blogs | on | 2 | 7 | 122 |
| bookings | on | 2 | 7 | 0 |
| citiviser_mcp_oauth_resource_clients | on | 1 | 1 | 1 |
| error_logs | on | 2 | 3 | 2 |
| leads | on | 2 | 6 | 0 |
| moderation_logs | on | 2 | 1 | 0 |
| notifications | on | 3 | 5 | 9 |
| pipeline_runs | on | 2 | 1 | 0 |
| pipeline_saves | on | 2 | 2 | 0 |
| rate_limits | on | 2 | 2 | 11 |
| users | on | 5 | 7 | 13 |
| utr_ledger | on | 2 | 5 | 0 |
| venue_reviews | on | 2 | 3 | 0 |
| venues | on | 3 | 6 | 0 |

### Grants

| Role | Public table privileges (count of ACL entries) |
|---|---|
| `service_role` | 112 |
| `anon` | **0** |
| `authenticated` | **0** |

Public functions: 12. Executable by `anon`: **0**. Executable by `authenticated`: **0**.
The 11 MCP functions are `SECURITY INVOKER`, all with `search_path=""`, and none executable by `anon` or `authenticated` (for example `citiviser_mcp_access_token_hook`, `consume_citiviser_mcp_rate_limit`, `mcp_submit_utr`).

### Extensions

`plpgsql 1.0`, `pg_stat_statements 1.11`, `pgcrypto 1.3`, `supabase_vault 0.3.1`, `uuid-ossp 1.1`. No repository migration issues `CREATE EXTENSION`, so no migration depends on a missing extension.

### Migration reconciliation

| Layer | Count | State |
|---|---|---|
| Repository SQL files (`db/migrations/*.sql` on `main`) | 19 (0000–0018) | present |
| Drizzle journal (`db/migrations/meta/_journal.json`) | 19 entries, last tag `0018_mcp_project_bound_oauth_resource_audience` | aligned |
| Live Drizzle ledger `drizzle.__drizzle_migrations` | **19 rows / 19 distinct hashes** | aligned |
| Supabase migration history | **24 entries**, 0018 `mcp_project_bound_oauth_resource_audience` present | aligned on the newest entry, **drifted in the middle** |

Drift detail (historical, not a missing migration): history contains `citiviser_mcp_rate_limit_and_actions_0012` plus `0012b`–`0012f` (six applications of the same migration), `0014_mcp_venue_claim_requests_retry`, and `reconcile_drizzle_ledger_0007_0017_retry`. A fresh replay from the repository cannot reproduce those names. The current schema is complete; the record of how it was reached is not.

### OAuth client and callback

| Item | Value |
|---|---|
| Clients | 1 |
| Type / registration / auth method | `confidential` / `manual` / `client_secret_basic` |
| Grant types | `authorization_code,refresh_token` |
| Redirect URI | `https://chatgpt.com/connector/oauth/6jEESmnicvLs` |
| Created | 2026-12-20 05:00:01 UTC, not deleted |
| Consents | 0 |
| MCP resource allowlist | 1 row, **0 enabled** |

The redirect URI matches the documented ChatGPT callback. The client is configured correctly but effectively inert because its allowlist row is disabled.

---

## 4. Aggregate inventory truth (no personal data selected)

| Metric | Value |
|---|---|
| Venues total | 0 |
| Published / pending / rejected | 0 / 0 / 0 |
| Soft-deleted (`deleted_at`) | 0 |
| With `owner_uid` | 0 |
| `verified = true` | 0 |
| `listing_type = 'venue'` / `'stay'` | 0 / 0 |
| Positive numeric `price` | 0 |
| Distinct cities with venues | 0 (no rows) |
| Leads / bookings / UTR ledger / venue reviews | 0 / 0 / 0 / 0 |
| Blogs | 122 |
| Notifications | 9 |
| Audit log / moderation log | 4 / 0 |
| Rate-limit rows | 11 |
| Profiles (`public.users`) | 13 — customer 11, admin 2, deleted 0 |
| Canonical profiles (`id = supabase_uid`) | 2 |
| Profiles with no matching `auth.users` row | **11** |
| `auth.users` | 5 |
| Auth users with no canonical profile | **3** |

**Conclusion:** production has no bookable inventory. Any venue search returns an empty result by data, not by error. The identity crosswalk is still the blocker: 11 of 13 profiles are unreachable for account-scoped work, and 3 real Auth users have no usable profile row.

---

## 5. Errors, timeouts and misconfiguration check

| Check | Result |
|---|---|
| Pooler errors/timeouts (24 h) | **0** (`supavisor_logs`: 0 matching `error`/`timeout`) |
| Postgres error events (24 h) | One real entry: `syntax error at or near ")"` at 2026-12-20T07:27:01Z. No statement text, no adjacent failures; nearest logs are management-API calls returning 200. Classified **single unattributed query error, no service impact**. Other matching lines are migration text echoes from the 0018 apply on 2026-12-19. |
| Application error log | 2 rows total, dated 2026-11-29 and 2026-12-01. None recent. |
| Missing extensions | none |
| Migration drift | present but historical (see §3) |
| Auth callback misconfiguration | none found: client redirect URI matches the documented callback; 0 consents; discovery issuer is project-scoped |
| Expired OAuth credentials | not applicable yet — no consent or token has ever been issued (`auth.oauth_consents` = 0) |
| Auth availability | up (metadata + JWKS 200) |
| Provider log retrieval | partially unreliable: one query returned max timestamp 2026-12-19T23:15 while another returned rows at 2026-12-20T07:27 within the same window. Treat log windows as best-effort. |

Log volume, 2026-12-20 00:00–12:10 UTC (aggregated): `supavisor_logs` 270, `function_edge_logs` 129, `edge_logs` 70, `auth_logs` 50, `function_logs` 34, `postgres_logs` 33, `pgbouncer_logs` 32, `workflow_run_logs` 20, `realtime_logs` 4, `storage_logs` 3, `auth_audit_logs` 2.

---

## 6. Historical comparison (old values are historical, not current)

| Metric | 31 October 2026 snapshot (PR #22 body) | 20 December 2026 (this report) |
|---|---|---|
| Public tables | 14 | 15 |
| Migrations applied | through 0007 | through 0018 (ledger 19/19) |
| Venues | 90 (89 published without `owner_uid`) | **0** |
| Leads / bookings | 2 / 0 | 0 / 0 |
| Profiles with legacy Firebase UID | 11 | still 11 non-canonical (`firebase_uid` column retained) |
| RLS | 14/14 enabled | 15/15 enabled, 34 policies |
| FK / CHECK constraints | 0 / 0 | restored by migrations 0009–0010 (not re-counted in this pass) |
| Project status | `ACTIVE_HEALTHY` | `ACTIVE_HEALTHY` |
| Leaked-password protection | disabled (Free plan) | unchanged — not re-checked here |

The catalogue shrank from 90 venues to 0. That is a deliberate data change outside this read-only scope; it is recorded, not investigated. Any older document quoting 90 venues is stale.

---

## 7. Unknowns (do not read these as healthy)

1. **Pause/resume history** — not visible in the retained logs. Current state is running; the reported pause cannot be dated or confirmed.
2. **Compute size, plan, quotas, spend** — not exposed by the connector.
3. **Auth dashboard settings** — Custom Access Token Hook toggle, signup providers, redirect allowlist, JWT expiry, leaked-password protection.
4. **Edge secrets** — `MCP_ALLOWED_OAUTH_CLIENT_IDS`, `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE`.
5. **Vercel `DATABASE_URL` value** — connection mode (pooler vs direct, session vs transaction) unproven.
6. **Backups and restore** — no artefact, no checksum, no restore log.
7. **Anonymous Data API behaviour** — not testable without the anon key; catalog grants already show 0 privileges for `anon`/`authenticated`.
8. **RLS policy behaviour at runtime** — policies were counted, not executed as any role.

---

## 8. Least-privilege manual steps (only if the unknowns above matter)

These are dashboard reads. No setting needs to change for the health conclusion.

1. Project status and plan: `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/settings/general`
2. Database connection mode and pooler details: `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/settings/database` (read the connection string section; do not copy the password)
3. Compute and disk: `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/settings/compute-and-disk`
4. Auth hook state: `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/auth/hooks`
5. Auth providers, redirect allowlist, leaked-password protection: `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/auth/providers` and `.../auth/url-configuration`
6. Logs explorer (last 24 h, filter `severity = error`): `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/logs/explorer`
7. Backups/restore: `https://supabase.com/dashboard/project/ckdcdelruphylesnmwjv/database/backups`

Read-only SQL to repeat any figure above (safe, no PII):

```sql
-- row inventory
SELECT relname, reltuples::bigint AS row_estimate, relrowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY relname;

-- grants held by browser roles
SELECT r.rolname, count(*)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(c.relacl) a JOIN pg_roles r ON r.oid = a.grantee
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND r.rolname IN ('anon','authenticated','service_role') GROUP BY r.rolname;

-- migration parity
SELECT count(*), count(DISTINCT hash) FROM drizzle.__drizzle_migrations;
```

---

## 9. Signed-off conclusion

The correct project is **`ckdcdelruphylesnmwjv`** and it is **running now** (`ACTIVE_HEALTHY`, Postgres 17.6.1, Seoul, primary). Database, pooler, Auth, Storage and the MCP Edge Function all answered read-only probes. The schema is complete at 19 migrations with RLS on every public table, no browser-role table or function privileges, and no invalid indexes. There are no connection errors, no pooler timeouts, no missing extensions and no recent application errors.

The two material problems are data, not infrastructure: **zero venues, leads and bookings**, and **an unresolved identity crosswalk** (11 of 13 profiles have no Auth user; 3 Auth users have no canonical profile). The OAuth client is correctly configured but disabled by its allowlist row, and the history of how the schema was reached contains manual reconciliation entries.

No production change was made. Nothing above is a recommendation to change settings on the live project.
