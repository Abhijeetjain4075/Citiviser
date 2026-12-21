> **SUPERSEDED — historical snapshot (19 December 2026).** This file records the
> state before PR #132 merged and before a reviewed OAuth client was registered.
> For current state read `EXTERNAL_SUPABASE_LIVE_AUDIT_2026-12-21.md` and
> `docs/audit/MCP_OAUTH_VERIFICATION.md`. Do not use it to decide whether OAuth
> works.

# Citiviser MCP / ChatGPT audit — 19 December 2026

**Scope:** Citiviser MCP Edge Function, ChatGPT connection path, OAuth server, migrations, consent UI, live Production state.
**Mode:** Read-only. Live smoke, read-only SQL, Git and GitHub inspection, HTTP probes. No production change.
**Endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

## 1. Evidence collected in this audit

| Check | Method | Result |
|---|---|---|
| Protocol smoke | `python3 scripts/mcp_live_smoke.py` | 0 failures, 3 warnings |
| Tool contract | live `tools/list` | exactly 21 tools, names match `scripts/mcp_live_smoke.py` |
| Anonymous denial | live calls | 21/21 return `isError=true`, one `mcp/www_authenticate` challenge, no structured data |
| Transport rejection | live | GET 405, malformed JSON 400, invalid JSON-RPC 400, CORS 204 |
| Production consent UI | `curl https://citiviser.vercel.app/oauth/consent` | HTTP 200, 33.5 KB page |
| Production connections UI | `curl https://citiviser.vercel.app/settings/connections` | HTTP 200, 33.2 KB page |
| Production migration ledger | read-only SQL | 0013, 0014 (retry), 0015, 0016, 0017 applied; plus `reconcile_drizzle_ledger_0007_0017_retry` |
| Access-token hook | read-only SQL | `public.citiviser_mcp_access_token_hook(jsonb)` exists; allowlist table exists with 0 rows |
| OAuth clients / consents | read-only SQL | `auth.oauth_clients = 0`, `auth.oauth_consents = 0` |
| Inventory and workflows | read-only SQL | venues 0, leads 0, bookings 0 |
| Identity crosswalk | read-only SQL | 13 active profiles, 2 canonical (`id = supabase_uid`), 0 active hosts |
| Vercel approval flag | Vercel env listing | `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false` for production, preview, development |
| Merge state | GitHub API | PR #131 merged 2026-12-18T09:27Z into `main` by `AbhijeetJain3028` |
| Open MCP work | GitHub API | PR #132 open, draft, "Make MCP OAuth issuer and resource project-scoped", head `95be842` |

## 2. What is done

1. **Server:** Edge Function `mcp` is live with 21 tools, `verify_jwt=false`, top-level OAuth `securitySchemes`, per-tool OAuth challenge, 64 KiB body cap, bounded SSE.
2. **Authorization code:** exact MCP resource audience (`hasExactMcpResourceAudience`), fail-closed JSON allowlist of OAuth client IDs (`MCP_ALLOWED_OAUTH_CLIENT_IDS`), generic `aud=authenticated` fallback off by default, canonical `id = supabase_uid` profile resolution, verified-host gate on all six host tools.
3. **Rate limiting:** atomic `consume_citiviser_mcp_rate_limit` RPC, SHA-256 user and client buckets, Missing limiter state fails closed.
4. **Database:** migrations 0013–0017 applied on Production; all MCP RPCs are `SECURITY INVOKER`, empty search path, service-role-only execute; venue → lead → booking lock order; verified-listing gate on inquiry creation; request-only venue claim; idempotent verified-owner gate.
5. **OAuth audience hook:** `0017` hook deployed to Production with an empty client allowlist, so it changes no token until a reviewed client is enabled.
6. **App surfaces:** `/oauth/consent` and `/settings/connections` are now deployed on `https://citiviser.vercel.app` (HTTP 200). This closes the earlier 404 blocker.
7. **Consent safety:** approval stays off (`CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false`), `phone` scope policy rejects unnecessary phone sharing, client names are sanitized, revoked tokens are checked server side.
8. **CI and governance:** six required checks on `main`, branch protection with 1 review, Deno workflow, PostgreSQL 16/17 migration contracts, full schema replay, seeded end-to-end suite, gated Production read-only smoke.
9. **Newer work in PR #132 (draft):** project-bound issuer and resource URI derived from `SUPABASE_URL` plus migration `0018`, dedicated `/auth/v1/oauth/userinfo` identity resolution, staging-only validation.

## 3. What is still missing

### P0 — blocks any ChatGPT connection

1. **No reviewed OAuth client.** `auth.oauth_clients = 0`. Discovery advertises no DCR and no CIMD, so a client must be pre-registered by hand.
2. **No client allowlist.** `MCP_ALLOWED_OAUTH_CLIENT_IDS` (Edge secret) is not set and `citiviser_mcp_oauth_resource_clients` has 0 rows. Every protected tool therefore fails closed by design.
3. **Custom Access Token Hook not enabled** in Dashboard → Authentication → Hooks (Beta), so even an allowlisted OAuth token would carry `aud=authenticated` and be rejected.
4. **Approval flag off** (`false`). Consent approval cannot complete.

### P1 — blocks useful authenticated use

5. **Identity crosswalk:** 11 of 13 profiles are non-canonical, 0 active hosts. Guest and host tools would fail closed for most accounts.
6. **No inventory:** 0 venues, 0 leads, 0 bookings. `search_venues` must return an honest empty list.
7. **No authenticated acceptance test** was ever run: no code exchange, token claim inspection, refresh, consent approve/deny, revocation, or booking write through ChatGPT.
8. **Hook enablement risk is unproven in Production.** Migration 0017 is applied but the hook must be proven on staging first (initial token, refresh token, unlisted client, password session).

### P2 — hardening and product limits

9. Stays are not bookable through MCP; `check_availability` covers event venues only.
10. No durable notification outbox for inquiry creation (issue #28).
11. HIBP leaked-password protection is blocked by the Free plan (`entitlement_required`).
12. PR #132 is draft: no merge, no staging OAuth server enabled yet.

## 4. Owner steps, in order

1. **Staging first.** In the staging project `rbvwlvvnznndtrmlrxeb` (Supabase Dashboard → Authentication → OAuth Server), enable the OAuth server and keep dynamic registration off.
2. **Review and merge PR #132** after CI, then enable the staging hook and stage migration 0018.
3. **Register one reviewed OAuth client** with the exact redirect URI that ChatGPT shows. Do not guess it.
4. **Insert the exact client ID** into `public.citiviser_mcp_oauth_resource_clients` (`enabled = true`) and into the Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS` as a JSON array `["<client-id>"]`.
5. **Enable the hook** `pg-functions://postgres/public/citiviser_mcp_access_token_hook` in staging only.
6. **Prove tokens:** authorization code + PKCE S256, then inspect `iss`, `aud`, `client_id`, `sub`, `exp`, `role`; then refresh; then an unlisted client, a disabled client and a normal password session must keep `aud=authenticated` and be rejected by MCP.
7. **Test consent:** approve, deny, invalid redirect, client-name spoofing, revocation at `/settings/connections`.
8. **Reconcile identity:** create one canonical `id = supabase_uid` row per test account and one verified host, with approved evidence.
9. **Create real inventory:** at least one published, verified, active-host-owned listing.
10. **Run authenticated acceptance:** inquiry → quote → UTR → confirm, plus wrong-user and replay denials, plus rate-limit and prompt-injection checks.
11. **Only then** set `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=true` on Production Vercel, apply migration 0018 to Production, deploy the rebuilt Edge Function, and connect ChatGPT.
12. **Backup gate:** encrypted off-site backup and an isolated restore rehearsal before any further Production migration.

## 5. Rollback

- Remove the client ID from `MCP_ALLOWED_OAUTH_CLIENT_IDS` or unset it: every protected tool stops at once.
- Disable the Auth hook: tokens return to `aud=authenticated`.
- Redeploy the previous Edge Function version and previous Vercel build.
- Revoke grants in Supabase Auth and `/settings/connections`.
- Re-run `scripts/mcp_live_smoke.py` and confirm anonymous denial and 21 honest descriptors.
