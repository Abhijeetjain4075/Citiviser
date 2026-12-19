# Citiviser MCP and ChatGPT integration — Production runbook

**Last verified:** 19 December 2026 (IST)  
**Canonical Supabase project:** `Citiviser` — `ckdcdelruphylesnmwjv` — Seoul (`ap-northeast-2`)  
**Production MCP endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`  
**Repository:** https://github.com/AbhijeetJain4075/Citiviser  
**Current implementation PR:** https://github.com/AbhijeetJain4075/Citiviser/pull/132  
**Implementation branch:** `fix/mcp-env-bound-resource-2026-12-18`

## 1. Current source-of-truth state

- Production project `Citiviser` is `ACTIVE_HEALTHY`, PostgreSQL 17.6.
- Production migration history includes migration 0018, `mcp_project_bound_oauth_resource_audience`.
- The Drizzle migration ledger has 19 rows and 19 distinct hashes. Its latest journal timestamp is `1797591619052`.
- Production Edge Function `mcp` is `ACTIVE`, version 15, `verify_jwt=false`, import map enabled. The handler performs its own OAuth/resource validation. Deployment fingerprint: `5c4ff6c37b26c9bc6ae68fd3aea41e81f9d6612f3cba8912cbf414d79c47e593`.
- The deployed handler contains 21 MCP tools and imports project-specific endpoint resolution and OAuth UserInfo validation.
- The Custom Access Token Hook SQL function exists. It is `SECURITY INVOKER`, has an empty fixed search path, grants EXECUTE only to `supabase_auth_admin`, and denies EXECUTE to `anon`, `authenticated`, and `service_role`.
- The hook is **not confirmed enabled in Supabase Auth**. Treat it as disabled until the owner verifies Authentication → Hooks in the Production dashboard.
- The Production OAuth resource-client table currently has 0 rows and 0 enabled clients. Do not enable approvals or add a client until the exact ChatGPT OAuth client ID and callback URI are known and reviewed.
- The Edge secret values `MCP_ALLOWED_OAUTH_CLIENT_IDS` and `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` cannot be read through the connected Supabase tools. Verify them in the dashboard without copying their values into chat or GitHub.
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

Review tool annotations and side effects before enabling the connector. Production MCP v15 currently advertises `confirm_booking` with `destructiveHint=false`; PR #132 corrects the source to `true` and updates the read-only smoke contract. Do not treat that correction as live until a later deployment and post-deploy smoke verify it. `submit_utr`, `cancel_booking` and `reject_utr` are also consequential actions. Do not enable write tools until the OAuth client, identity crosswalk, approval policy and test plan are accepted.

## 4. GitHub and deployment evidence

- PR #132: https://github.com/AbhijeetJain4075/Citiviser/pull/132
- Main branch production baseline: `9ed410296f697d8681e8d9ed9501485a65ba5534`.
- PR #132 is a draft and remains unmerged. Do not merge it merely because Production currently runs selected files from its branch.
- Parent-revision full CI run 50498399638 passed all six jobs. The latest full CI run 50500001103 was cancelled before jobs completed during rapid branch updates; no complete current-head CI pass is available. After the branch is stable, use GitHub Actions → CI → Run workflow on this branch and wait for every job to pass.
- Latest MCP workflow run 50500001089 passed the exact Deno dependency, format, lint, type-check and unit-test gates. Its read-only Production smoke was skipped intentionally on PR source. The former Staging-dependent job has been removed.
- The old standalone OAuth Consent Edge Function workflow has been removed along with the duplicate HTML-serving Edge Function; the existing Next.js consent route is the supported implementation. The old failed run is historical evidence only.
- Production smoke is intentionally restricted to trusted `main`/scheduled source. A PR must not execute its own mutable script against Production.
- Vercel Production alias `https://citiviser.vercel.app` is READY on main commit `9ed410296f697d8681e8d9ed9501485a65ba5534`. The latest inspected PR Preview is READY for branch commit `0e1b115b2f8ba484e8e7fa9ce4d23aea3b77a502`. Preview SSO remains enabled; never disable it globally or expose a bypass token.

## 5. OAuth and ChatGPT compatibility

Supabase OAuth Server discovery was previously observed returning HTTP 200 for Production, with authorization-code and refresh grants, `offline_access`, S256 PKCE and public-client authentication. A fresh direct metadata fetch was not completed during the latest audit, so recheck it before registration.

Relevant official documentation:
- Supabase OAuth 2.1 Server: https://supabase.com/docs/guides/auth/oauth-server
- Supabase OAuth client registration: https://supabase.com/docs/guides/auth/oauth-server/getting-started
- Supabase Custom Access Token Hook: https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook
- Supabase MCP authentication: https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- OpenAI custom MCP connection guide: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

The current ChatGPT account is Free and the user is on Android. OpenAI's current documentation says custom remote MCP connections are available on Business and Enterprise/Edu workspaces on ChatGPT web, and not on mobile. Do not tell the user to connect this custom MCP from the current Free/Android surface. An eligible workspace and web session would be required.

Do not invent a client ID or redirect URI. The exact callback must come from the actual ChatGPT custom MCP setup flow in an eligible workspace. Supabase OAuth redirect URIs require exact full-URL matches; no wildcard or guessed callback is acceptable. Use a public client if the selected ChatGPT client requires public-client token exchange; never put a client secret in the repository or ChatGPT prompt.

## 6. Production activation sequence — owner actions

Do not activate OAuth or enable write tools until every preceding gate is complete.

1. **Back up Production.** On a trusted private machine, install the Supabase CLI and `age`. Take a database schema/data/roles backup and separately inventory Auth, Storage objects, Auth configuration, Edge Function configuration and secrets. Encrypt artifacts immediately, record SHA-256 hashes and sizes, and keep keys outside the repository and chat. Supabase CLI database dumps do not automatically include every managed Auth/Storage/control-plane asset.
2. **Restore locally.** Restore into a disposable local PostgreSQL 17 environment isolated from the network. Compare public table counts, schemas, indexes, constraints, policies, grants, functions, sequences and migration ledgers. Document excluded Auth/Storage/control-plane elements and how each is recovered. A dump without a successful restore is not accepted backup evidence.
3. **Resolve identity safely.** Do not rewrite the 11 noncanonical profile mappings by guessing. Produce an owner-reviewed crosswalk from the 13 application profiles to the 5 Auth users. Only the owner can identify which test accounts should be retained, relinked or retired. Do not promote any profile to host without explicit owner approval and verified ownership evidence.
4. **Create the OAuth client.** In Supabase Dashboard → Authentication → OAuth Apps, register the exact ChatGPT client name, exact callback URI and correct client type after obtaining the callback from the eligible ChatGPT web connector. Keep dynamic registration off unless a separately reviewed decision enables it.
5. **Configure the exact allowlist.** Insert only the approved client ID into `public.citiviser_mcp_oauth_resource_clients` with `enabled=true`, and set the matching JSON client ID list in the Production Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`. Do not send the secret value in chat. Keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false.
6. **Verify the token hook.** In Supabase Dashboard → Authentication → Hooks, confirm the Custom Access Token Hook points to `pg-functions://postgres/public/citiviser_mcp_access_token_hook`. Enable only after reviewing migration 0018, grants and rollback. Confirm non-MCP tokens remain unchanged and the exact allowlisted OAuth client receives only the exact Production MCP resource audience.
7. **Validate the existing Next.js consent surface.** Use `app/oauth/consent` on the Citiviser Vercel deployment as the browser UI and `app/settings/connections` for grant review/revocation. Do not create a duplicate HTML-serving Supabase Edge Function: Supabase Edge Functions rewrite HTML responses to `text/plain`. Keep `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false` until the exact client/callback, scope policy, redirect validation and end-to-end consent tests are accepted.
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
- Production Auth Hook enabled state and actual Edge secret values.
- Fresh post-v15 Production protocol smoke.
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

**Current blocker:** Do not create or publish a partial plugin package yet. The exact DCR/CIMD capability has not been freshly verified, Production has no allowlisted client, no authenticated OAuth flow has passed, no reviewer-ready host/venue/booking fixture exists, and the public-directory domain challenge has not been tested. The connected Plugin Creator can create a private plugin from a complete ZIP, but it does not replace OpenAI's public review and publication process.
