# Citiviser MCP and ChatGPT integration — Production runbook

**Last verified:** 20 December 2026 (IST)  
**Canonical Supabase project:** `Citiviser` — `ckdcdelruphylesnmwjv` — Seoul (`ap-northeast-2`)  
**Production MCP endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`  
**Repository:** https://github.com/AbhijeetJain4075/Citiviser  
**Current implementation PR:** https://github.com/AbhijeetJain4075/Citiviser/pull/132  
**Implementation branch:** `fix/mcp-env-bound-resource-2026-12-18`

## 1. Current source-of-truth state

- Production project `Citiviser` is `ACTIVE_HEALTHY`, PostgreSQL 17.6.
- Production migration history includes migration 0018, `mcp_project_bound_oauth_resource_audience`.
- The Drizzle migration ledger has 19 rows and 19 distinct hashes. Its latest journal timestamp is `1797591619052`.
- Production Edge Function `mcp` is `ACTIVE`, version 16, `verify_jwt=false`, import map enabled. The handler performs its own OAuth/resource validation. Deployment fingerprint: `5c4ff6c37b26c9bc6ae68fd3aea41e81f9d6612f3cba8912cbf414d79c47e593`.
- The deployed handler contains 21 MCP tools and imports project-specific endpoint resolution and OAuth UserInfo validation.
- The Custom Access Token Hook SQL function exists. It is `SECURITY INVOKER`, has an empty fixed search path, grants EXECUTE only to `supabase_auth_admin`, and denies EXECUTE to `anon`, `authenticated`, and `service_role`.
- The owner reports that the Custom Access Token Hook is enabled in Production Authentication → Hooks. The connected database tools cannot independently read the Auth dashboard toggle, so record this as owner-confirmed rather than independently verified. The function definition, `SECURITY INVOKER`, empty `search_path`, schema usage, table SELECT grant, RLS policy and function EXECUTE grants were independently checked.
- The exact Supabase OAuth client is registered and active as a manual confidential client, with `client_secret_basic`, authorization-code/refresh grants and the exact ChatGPT callback `https://chatgpt.com/connector/oauth/6jEESmnicvLs`. Its matching row exists in `public.citiviser_mcp_oauth_resource_clients` but is `enabled=false`; there are 0 enabled resource clients. Do not enable it until the remaining authorization, backup and identity gates pass.
- The owner reports adding the Edge Function secret `MCP_ALLOWED_OAUTH_CLIENT_IDS` for the registered client. Its presence/value cannot be independently inspected through the connected Supabase tools. The value of `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` is also not independently verified; keep that fallback unset or `false`. Never paste secret values into chat or GitHub.
- The Vercel Production environment variable `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` was independently read as `false`. Therefore the deployed Next.js consent UI is deliberately fail-closed and cannot approve OAuth requests yet.
- Fresh OAuth discovery returned authorization-code and refresh-token grants, `client_secret_basic`, `S256` and `plain` PKCE, and the `phone` scope. No DCR registration endpoint or CIMD support is advertised. This is compatible with the already registered manual client; clients must use `S256` and the consent policy must reject `phone`.
- The RFC 9728 protected-resource metadata endpoint `/functions/v1/mcp/oauth-protected-resource` returns HTTP 200 with the exact Production MCP resource and Supabase Auth issuer. The JWKS endpoint publishes an ES256 asymmetric signing key.
- Trusted Production smoke run 50583266490 passed CORS, protected-resource metadata, OAuth discovery baseline, MCP initialize, all 21 tool descriptors, anonymous denial for all 21 tools, GET rejection, malformed JSON and invalid JSON-RPC checks. It reported 3 warnings (no DCR, no CIMD, and `plain` also advertised); authenticated OAuth and booking writes were explicitly not tested.
- Production data inventory: 13 active application profiles, 5 Auth users, 2 canonical profiles where `id = supabase_uid`, 11 noncanonical profiles, 0 canonical verified host profiles, 0 venues, 0 leads, 0 bookings and 9 notifications.
- Security Advisor currently reports one warning: leaked-password protection is disabled. See https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection.
- No encrypted Production backup, Auth export, Storage export or successful restore rehearsal has been evidenced. Do not claim one exists.

## 2. Staging is paused and is not part of the current workflow

The former `Citiviser-Free-Staging` project (`rbvwlvvnznndtrmlrxeb`, Mumbai) is `INACTIVE`. It is paused, not deleted. Do not resume it, deploy to it, query it, or make it a CI dependency unless the owner explicitly reverses that decision.

A paused project is not a backup. The old staging-specific instructions in earlier runbook revisions are historical records only and are superseded by this Production-only operating plan. Do not use a second Supabase project for routine testing. Use:
- isolated CI PostgreSQL containers for schema replay, migration contracts and deterministic tests;
- read-only Production protocol checks from trusted `main` only;
- a local, isolated PostgreSQL 17 restore target for a backup rehearsal, with no network exposure and no Production write path.

Never use live guest/host records as test fixtures. Production currently has no venues or bookings, so business acceptance requires owner-approved test identities and a deliberately approved test listing before any business mutation.

## 3. MCP tool inventory and authorization boundary

The deployed server exposes these 21 tools:

1. `search_venues`
2. `get_venue_details`
3. `get_venue_media`
4. `get_guest_payment_instructions`
5. `check_availability`
6. `get_my_inquiries`
7. `request_venue_claim`
8. `create_inquiry`
9. `get_my_bookings`
10. `submit_utr`
11. `cancel_booking`
12. `get_my_preferences`
13. `update_my_preferences`
14. `get_my_notifications`
15. `mark_notifications_read`
16. `get_host_inquiries`
17. `submit_quote`
18. `get_host_bookings`
19. `confirm_booking`
20. `reject_utr`
21. `get_host_listings`

The server derives the actor from the verified token and Supabase OAuth UserInfo response; callers cannot choose their own actor UID or role. It checks the exact allowlisted OAuth `client_id`, the exact project-bound MCP resource audience, canonical profile identity and host verification. Rate limits are enforced through an atomic database RPC and fail closed if unavailable.

Public catalogue projections must not disclose owner UID, phone, email, UPI or verification evidence. Guest payment instructions are available only to the guest owning a live, unexpired quoted inquiry. Host tools must be scoped to a canonical verified host and that host's own listings. The server does not process payments or refunds. Stay date-range availability is not implemented; event availability is a snapshot.

Review tool annotations and side effects before enabling the connector. Production MCP v16 still advertises `confirm_booking` with `destructiveHint=false`; PR #132 corrects the source to `true` and updates the read-only smoke contract. Do not treat that correction as live until a later deployment and post-deploy smoke verify it. `submit_utr`, `cancel_booking` and `reject_utr` are also consequential actions. Do not enable write tools until the OAuth client, identity crosswalk, approval policy and test plan are accepted.

## 4. GitHub and deployment evidence

- PR #132: https://github.com/AbhijeetJain4075/Citiviser/pull/132
- Main branch production baseline: `9ed410296f697d8681e8d9ed9501485a65ba5534`.
- PR #132 is a draft and remains unmerged. Do not merge it merely because Production currently runs selected files from its branch.
- Current PR-head CI run 50500218984 passed all six jobs: dependency audits, unit tests, lint, type-check, production build, PostgreSQL 16/17 migration contracts, full PostgreSQL 16 schema replay, MCP database invariants, and seeded browser end-to-end suite. The seeded E2E suite reported 119 passed and 1 skipped.
- Current PR-head MCP Edge workflow 50500218978 passed frozen Deno dependency verification, formatting, lint, type-check and unit tests. PRs still do not run mutable PR code against Production.
- The old standalone OAuth Consent Edge Function workflow has been removed along with the duplicate HTML-serving Edge Function; the existing Next.js consent route is the supported implementation. The old failed run is historical evidence only.
- Production smoke is intentionally restricted to trusted `main`/scheduled source. A PR must not execute its own mutable script against Production.
- The latest Vercel Production deployment is READY on main commit `9ed410296f697d8681e8d9ed9501485a65ba5534`. PR #132 remains a draft and unmerged, so its consent-validation and tool-annotation corrections are not yet live.

## 5. OAuth and ChatGPT compatibility

Fresh Production OAuth discovery returns authorization-code and refresh-token grants, `client_secret_basic`, `none`, and PKCE `S256` plus `plain`. `phone` is advertised by the issuer but is not an approved Citiviser MCP scope. No DCR registration endpoint or CIMD support is advertised; use the already registered manual OAuth client, not a fabricated dynamic-registration flow.

Relevant official documentation:
- Supabase OAuth 2.1 Server: https://supabase.com/docs/guides/auth/oauth-server
- Supabase OAuth client registration: https://supabase.com/docs/guides/auth/oauth-server/getting-started
- Supabase Custom Access Token Hook: https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook
- Supabase MCP authentication: https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- OpenAI custom MCP connection guide: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

The current ChatGPT account is Free and the user is on Android. OpenAI's current documentation says custom remote MCP connections are available on Business and Enterprise/Edu workspaces on ChatGPT web, and not on mobile. Do not tell the user to connect this custom MCP from the current Free/Android surface. An eligible workspace and web session would be required.

The manual Production OAuth client is already registered with the exact callback `https://chatgpt.com/connector/oauth/6jEESmnicvLs`, type `confidential`, and `client_secret_basic`. Do not re-register it or invent another callback. The OAuth secret must stay in the approved client configuration and must never be pasted into chat or committed to GitHub.

## 6. Production activation sequence — owner actions

Do not activate OAuth or enable write tools until every preceding gate is complete.

1. **Back up Production.** On a trusted private machine, install the Supabase CLI and `age`. Take a database schema/data/roles backup and separately inventory Auth, Storage objects, Auth configuration, Edge Function configuration and secrets. Encrypt artifacts immediately, record SHA-256 hashes and sizes, and keep keys outside the repository and chat. Supabase CLI database dumps do not automatically include every managed Auth/Storage/control-plane asset.
2. **Restore locally.** Restore into a disposable local PostgreSQL 17 environment isolated from the network. Compare public table counts, schemas, indexes, constraints, policies, grants, functions, sequences and migration ledgers. Document excluded Auth/Storage/control-plane elements and how each is recovered. A dump without a successful restore is not accepted backup evidence.
3. **Resolve identity safely.** Do not rewrite the 11 noncanonical profile mappings by guessing. Produce an owner-reviewed crosswalk from the 13 application profiles to the 5 Auth users. Only the owner can identify which test accounts should be retained, relinked or retired. Do not promote any profile to host without explicit owner approval and verified ownership evidence.
4. **OAuth client registration — completed.** The existing manual confidential client and exact callback are verified in `auth.oauth_clients`. Keep dynamic registration off; the issuer does not advertise DCR or CIMD.
5. **Complete the exact allowlist gate.** The resource-client row already exists but remains `enabled=false`. The owner reports the matching JSON-array Edge secret was added; its presence/value has not been independently verified. Keep the database row disabled until the OAuth consent, identity, backup and token-claim tests are accepted. Keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false.
6. **Verify token-hook behavior.** The owner reports the Custom Access Token Hook is enabled and configured for `pg-functions://postgres/public/citiviser_mcp_access_token_hook`. Its SQL definition and least-privilege grants were checked. The remaining proof is a controlled token-issuance test showing non-MCP tokens remain unchanged and only this enabled, exact OAuth client receives the Production MCP audience. Do not enable the database allowlist merely to test prematurely.
7. **Validate the existing Next.js consent surface.** Use `app/oauth/consent` as the browser UI and `app/settings/connections` for grant review/revocation. Do not create a duplicate HTML-serving Supabase Edge Function. The Production Vercel gate `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` is currently `false`; keep it off until the hardened PR #132 code is deployed and the exact callback, scope, consent and redirect tests pass.
8. **Run OAuth tests with owner-controlled test accounts.** Verify authorization-code + PKCE S256, state/nonce, exact redirect matching, token exchange, UserInfo subject matching, refresh rotation, revocation, expired/invalid token denial, consent approval, consent denial, unsupported scopes (especially `phone`), duplicate/malformed callback parameters, and cross-project token rejection.
9. **Prepare business fixtures only with explicit owner approval.** Create or nominate a dedicated test guest, dedicated verified host and one published verified host-owned test venue. Verify all identity mappings first. Then test inquiry → quote → guest payment instructions → UTR submission → host confirm/reject → cancellation. Verify ownership isolation and audit rows after every operation. Do not use real UTRs, real payments or customer accounts.
10. **Enable connector tools deliberately.** Start with read-only tools. Enable write tools only after review of tool annotations, scope, user confirmation behavior and auditability. Keep a rollback path to disable the OAuth client/approval flag and revert the Edge Function.

## 7. Production verification and monitoring

- Run the read-only Production MCP smoke only from trusted `main`/scheduled CI. It must verify CORS, protected-resource metadata, OAuth discovery, MCP initialize, tool list (21 expected), anonymous denials, malformed JSON-RPC and unsupported methods.
- Do not run a PR-controlled script against Production.
- Inspect the Supabase Edge, Auth, Postgres and API logs after each controlled test. Redact bearer tokens, cookies, UTRs, email addresses and phone numbers from artifacts.
- Re-run Supabase Security/Performance/Health issues after every DDL change. Current known warning: leaked-password protection disabled.
- Keep a versioned deployment receipt with commit SHA, function version, migration history, CI run IDs, test result, rollback target and operator approval. Never store secret values in the receipt.

## 8. Rollback and stop conditions

Stop immediately if the token hook changes non-MCP token claims, a token has a generic/multi-resource audience, the client ID is not allowlisted, UserInfo `sub` differs from JWT `sub`, profile mapping is ambiguous, rate limiting fails open, a host can access another host's data, or a write tool can mutate another user's booking.

Rollback order: disable the specific OAuth client/approval flag; disable the Auth hook if token issuance is affected; restore the last known-good MCP Edge Function version; preserve logs and migration state; do not drop database objects or reverse a forward migration without a separately reviewed recovery plan.

## 9. What is not yet proven

- Real ChatGPT connector creation/installation on an eligible Business or Enterprise/Edu web workspace.
- Real OAuth authorization, token exchange, refresh, revocation and consent approve/deny.
- Independent dashboard verification of the owner-reported Auth Hook toggle and Edge secret presence/value; real token-claim behavior is not yet tested.
- Authenticated OAuth authorization-code/PKCE, token exchange, UserInfo, refresh, revocation and consent approve/deny remain untested despite the passing anonymous protocol smoke.
- Authenticated guest/host tool flows and cross-account isolation.
- A verified encrypted backup and successful local restore.
- Publicly accessible consent callback behavior with SSO protections intact.
- Human security review, independent penetration test, load/soak test and incident-recovery exercise.

**Release status:** Production MCP infrastructure is deployed, but the ChatGPT integration is not yet accepted as production-ready. Do not claim OAuth activation or authenticated booking workflows are complete until the evidence above exists.


## 10. ChatGPT distribution: custom MCP connection vs public plugin

**Current plugin state:** The Production MCP server exists, but no installable Citiviser plugin package is present in the repository. Root `plugin.json`, `mcp.json` and `.mcp.json` were not found. The owned personal-plugin inventory contains no Citiviser plugin, and a public plugin-directory search for “Citiviser” returned no result. The dated `MCP_CHATGPT_PACKAGE_MANIFEST_2026-12-17.md` is a source/deployment manifest, not an installable plugin ZIP.

### Path A — private custom MCP connection in ChatGPT

OpenAI currently supports custom remote MCP connections on ChatGPT web for Business and Enterprise/Edu workspaces; mobile connection setup is not supported. The current Free/Android account cannot create this custom connection. Do not upgrade solely to bypass this gate unless the owner separately chooses that route.

For an eligible workspace, an admin/owner or authorized developer should:

1. Open ChatGPT on the web and go to **Plugins → + → Add custom MCP server**.
2. Set the server name to **Citiviser** and endpoint to `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`.
3. Configure OAuth using the exact Production Supabase authorization server metadata. Do not invent a client ID, callback, registration endpoint or client secret.
4. Review the risk warning and create the plugin.
5. Scan the 21 discovered tools. Start with read-only tools; keep all write tools disabled until their scopes, annotations and confirmation behavior have been reviewed.
6. Test only after the Auth hook, exact client allowlist, consent page and recovery gates have been approved.

Official instructions: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

### Path B — public Plugin Directory submission

OpenAI's Plugin Directory accepts ZIP packages that include an MCP configuration and can publish approved plugins for ChatGPT and Codex. This is a separate developer publication workflow; it is not the same as creating a private custom MCP connection. Availability to end users still depends on their plan, region and app policies.

1. Prepare the plugin root with `plugin.json`, `mcp.json`, icon assets, privacy/terms links, accurate tool descriptions and reviewer test cases. The current repository does not yet contain these package files.
2. Complete developer identity/organization verification in the OpenAI Plugins portal. The organization owner must submit; required workspace roles and review details must be satisfied.
3. Configure one remote MCP server in `mcp.json` using `type: "streamable-http"`, the exact Production MCP URL and `auth.type: "oauth"`.
4. Use DCR only after Production Supabase OAuth metadata advertises a real `registration_endpoint`. Supabase supports DCR when enabled in **Authentication → OAuth Server**; the documented registration route is under `/auth/v1/oauth/clients/register`, but the package must use the exact live discovery value. Enabling DCR allows compatible clients to register, so review and monitor registered clients. The MCP allowlist still rejects every unapproved `client_id`.
5. Minimize scopes. Supabase advertises the standard OIDC scopes including `phone`; Citiviser intentionally rejects `phone` because it is not required for venue/stay booking. OpenAI's package format supports `oidcScopesSupported`, `baseScopes` and `defaultScopes`. Test a manifest that advertises only `openid`, `email` and (if needed) `profile`, explicitly requests `offline_access` for refresh, and does not request `phone`. Confirm the actual authorization request before enabling consent; never silently broaden the consent policy.
6. Upload the ZIP, connect the MCP server, complete the exact domain-verification challenge shown by the portal, scan tools, resolve automated findings, provide five positive reviewer cases plus dedicated test credentials and a walkthrough, and submit for review. Publish only after approval.
7. Confirm whether the portal's challenge URL can be served on the Supabase project hostname or an eligible parent domain. Do not assume that a Vercel URL is sufficient for a Supabase-hosted MCP hostname. If a custom domain/reverse proxy is required, treat it as a separate architecture change because the RFC 8707 resource audience must match the MCP resource exactly.

Official references:
- Package format and OAuth fields: https://developers.openai.com/plugins/build/plugins
- Authentication and MCP OAuth: https://developers.openai.com/plugins/build/auth
- Upload, connect, domain verification and review: https://developers.openai.com/plugins/deploy/submission
- Supabase OAuth 2.1 server: https://supabase.com/docs/guides/auth/oauth-server
- Supabase MCP authentication: https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication

**Current blocker:** Do not create or publish a partial plugin package yet. The issuer has no DCR/CIMD metadata; the registered client exists but its resource allowlist row is disabled, consent approvals are off, no authenticated OAuth flow has passed, no reviewer-ready host/venue/booking fixture exists, and the public-directory domain challenge has not been tested. The connected Plugin Creator can create a private plugin from a complete ZIP, but it does not replace OpenAI's public review and publication process.
