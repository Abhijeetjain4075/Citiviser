# Citiviser MCP — ChatGPT launch readiness and manual test (3 November 2026)

## Production endpoint

MCP endpoint:
`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Protected-resource metadata:
`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp/oauth-protected-resource`

Supabase OAuth discovery:
`https://ckdcdelruphylesnmwjv.supabase.co/.well-known/oauth-authorization-server/auth/v1`

## Live protocol test

The live Termux smoke test verified:
- MCP `initialize`: HTTP 200.
- MCP `tools/list`: HTTP 200.
- Four tools returned: `search_venues`, `get_venue_details`, `check_availability`, `get_my_inquiries`.
- All four tools are marked read-only and advertise OAuth `openid` + `offline_access`.
- Each protected tool returns an OAuth challenge when invoked without a user token.
- No write-capable booking, inquiry, payment, UTR, confirmation, cancellation or refund tool is deployed.

This proves protocol reachability and challenge behavior, not a completed ChatGPT OAuth connection.

## Current OAuth blockers

Live discovery advertises `S256` and `offline_access`, but does not advertise `registration_endpoint`, `client_id_metadata_document_supported`, or `authorization_response_iss_parameter_supported`. DCR is not enabled in Production.

OpenAI's MCP OAuth requirements state:
- ChatGPT sends a resource indicator during authorization and token exchange.
- The access-token audience must identify the protected MCP resource.
- `S256` must be advertised.
- ChatGPT uses CIMD where supported, otherwise DCR; without issuer identification it uses a callback-ID-specific redirect URI.

References:
- https://developers.openai.com/plugins/build/auth
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://supabase.com/docs/guides/auth/oauth-server/token-security

Supabase Auth currently emits `aud=authenticated`. The live database schema includes `auth.oauth_authorizations.resource`; the current upstream Supabase Auth PR #2894 states that the authorization endpoint already accepts, validates and stores the RFC 8707 `resource` parameter, but still issues the default audience. PR #103 reads that approved resource in the Custom Access Token Hook and adds the MCP URI to `aud`. PR #2894 remains open and additionally implements native session-level resource binding plus validation of resource in form-encoded token requests; its merge/release remains preferable before broad production rollout. Verify the deployed Auth behavior with a real DCR + PKCE flow rather than relying only on the catalog column. Upstream PR #2895 for CIMD is also open; DCR is the intended initial ChatGPT registration path, so do not depend on CIMD.

## PR #103 resource-audience binding (self-service client registration)

PR #103 replaces the previous operator-populated allowlist with an automatically created, private client-to-resource binding:
- `public.citiviser_mcp_oauth_resource_bindings` is created only after Supabase records a valid, explicit user-approved authorization for the exact Citiviser MCP resource. This removes the per-connection manual operator provisioning step.
- The first authorization-code exchange must match the actual Supabase Auth authorization row: exact resource URI, approved + unexpired status, approved_at set, response_type=code, S256 PKCE with a non-empty challenge, exact callback URI contained in the currently registered client's redirect-URI set, and only supported scopes contained in the user's active consent.
- Only public clients with token endpoint auth method `none` are accepted for the ChatGPT DCR path. Confidential clients are denied.
- The first valid user authorization automatically binds that DCR client ID to the one MCP resource and the exact redirect-URI set. A different resource or changed redirect-URI set fails closed rather than silently rebinding an existing client ID.
- Every refresh re-checks the active client record, unchanged redirect-URI snapshot, persistent resource binding, and the specific user's active non-revoked consent. Revoked consent prevents future MCP-audience tokens; already-issued access tokens expire normally and cannot be retroactively invalidated as JWTs.
- `public.citiviser_custom_access_token_hook(event jsonb)` is VOLATILE because it persists the binding during the Auth token-issuance transaction. It is SECURITY INVOKER with an empty search path; only `supabase_auth_admin` has SELECT/INSERT/UPDATE on the private binding table and EXECUTE on the hook. Browser roles and `service_role` cannot read or write the bindings; Auth cannot delete them.
- The original `authenticated` audience remains first for Supabase compatibility; the exact MCP resource URI is appended once. The MCP Edge Function independently requires this audience.
- PostgreSQL 17 tests cover two self-service DCR clients, two users sharing one DCR client with separate consent, invalid resource/status/expiry/callback/PKCE/scope, confidential/deleted clients, redirect changes, consent revocation, refresh, audience preservation, hook permissions, and actual `supabase_auth_admin` execution.

### Important upstream compatibility blocker

Supabase Auth currently has an open upstream PR [#2894](https://github.com/supabase/auth/pull/2894) for RFC 8707 resource indicators (authorization/token `resource` parameter → access-token audience). The current production database has an `auth.oauth_authorizations.resource` column. The upstream PR #2894 author describes the currently existing authorization endpoint as already validating and persisting this field; the PR adds native audience/session binding and token endpoint resource validation. PR #103's hook deliberately requires the exact MCP resource to be present in the approved authorization row. Before advertising ChatGPT sign-in, verify this behavior in the deployed project with DCR, S256 PKCE, an approved authorization, token exchange, and refresh; the database column alone is not end-to-end proof.
 
Supabase Auth's upstream [#2895 CIMD support](https://github.com/supabase/auth/pull/2895) is still open. Citiviser should use DCR first; CIMD is optional and not required for this integration.
Production currently has zero registered OAuth clients. This single-resource binding is intentionally not a general multi-resource OAuth server.

The SQL migration does not select the Auth hook in the dashboard. After migrations 0010–0011 are reviewed, backed up, staged and deployed, manually configure:
**Supabase Dashboard → Authentication → Hooks → Custom Access Token → `public.citiviser_custom_access_token_hook`**.

Then verify with a real OAuth flow that:
1. The issued OAuth access token contains both `authenticated` and the exact MCP URI in `aud`, with `authenticated` first.
2. A normal browser Supabase session without `client_id` does not gain the MCP URI.
3. The MCP resource server accepts the OAuth token and rejects ordinary browser tokens.

### Supabase OAuth Server dashboard sequence (do only after release gates)

1. **Authentication → URL Configuration:** confirm the Site URL is the actual canonical production origin that serves Citiviser's consent page. The configured OAuth authorization path is combined with this Site URL.
2. **Authentication → OAuth Server:** enable the OAuth 2.1 server, then set Authorization Path to `/oauth/consent`. This makes Supabase redirect the user to Citiviser's reviewed consent UI.
3. Enable **Dynamic Client Registration** only after PR #99 is deployed and its consent/revocation flow is verified. Supabase documents that DCR permits any MCP client to register, so keep user approval mandatory and monitor/revoke unexpected clients.
4. **Authentication → Hooks → Custom Access Token:** select `public.citiviser_custom_access_token_hook`.
5. Re-fetch the OAuth discovery document. It must now advertise a `registration_endpoint` and continue to advertise `S256` and `offline_access`. If it does not, stop; do not ask ChatGPT to connect.
6. Start a ChatGPT connection on an eligible workspace and use the exact callback URI displayed by ChatGPT. The current discovery does not advertise issuer-response support, so OpenAI documents a callback-ID-specific redirect of the form `https://chatgpt.com/connector/oauth/{callback_id}`. Do not guess a callback ID or use a broad wildcard as a substitute for the exact callback.
7. Complete a disposable/test-account PKCE flow and prove the OAuth token audience, refresh rotation, access revocation and direct PostgREST denial before allowing real users.

Supabase currently documents DCR as an optional OAuth Server setting under Authentication → OAuth Server. Do not enable it against Production ahead of the ordered database migrations and backup/restore proof.

## ChatGPT plan and connection steps

The current OpenAI Help Center documents full custom MCP support for ChatGPT Business and Enterprise/Edu workspaces on web; Pro can connect custom MCP servers with read/fetch permissions only. The documented connection flow is not available on the Free plan, which is the current account tier for this user.

After PR #99 and PR #103 are merged/deployed, migrations and backup/restore gates pass, the Auth hook is activated, and DCR or a vetted pre-registered ChatGPT client is configured:

1. Open ChatGPT on the web.
2. Open Plugins / Apps and choose **Add custom MCP server** (the menu wording can vary by workspace).
3. Enter the MCP endpoint URL above.
4. Configure OAuth and scan/discover tools.
5. Sign in to Citiviser. Check the client-provided application name (it is not independently verified), requested scopes and exact HTTPS callback before approving.
6. Confirm the four read-only tools are discovered.
7. Test venue search, listing details, and the event-date availability snapshot.
8. Verify that no booking, inquiry, payment, UTR, or reservation-confirmation action is available.

Do not enable DCR or offer the OAuth integration to users until consent/revocation UI is deployed, migration 0010 removes direct browser-role Data API grants, migration 0011 and the Auth hook are verified, deployed Supabase Auth persists RFC 8707 resource indicators, and an end-to-end PKCE + refresh + revoke test passes.

## Manual protocol smoke test available now

Run from Termux; this tests only the public tool list and exposes no secret:

```sh
curl -sS -X POST \
  'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2025-03-26' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

A protected call without OAuth should return the MCP `mcp/www_authenticate` challenge. Never bypass it with a service-role key.


## Migration sequence reconciliation — release blocker

The current mainline journal ends at `0009_restore_relational_integrity_constraints`. This PR assigns `0010_revoke_unneeded_postgrest_privileges` and `0011_bind_mcp_oauth_resource_audience`.

A separate, unfinished Stay date-range worktree already contains an untracked `0010_stay_range_booking_integrity.sql`. The remote `mavis` branch also has its own divergent sequence (`0010_stay_range_booking_integrity`, `0011_revoke_unneeded_postgrest_privileges`, `0012_restore_relational_integrity_constraints`, `0013_require_verified_venues_for_publication`, `0014_private_host_authority_evidence`). The Mavis branch is substantially diverged from main and must not be merged wholesale.

Canonical sequence proposed for a controlled mainline reconciliation:
- `0008_admin_lead_queue_index`
- `0009_restore_relational_integrity_constraints`
- `0010_revoke_unneeded_postgrest_privileges` (this PR)
- `0011_bind_mcp_oauth_resource_audience` (this PR)
- `0012_stay_range_booking_integrity` (after the local Stay work is reviewed and rebased without discarding its uncommitted files)
- `0013_require_verified_venues_for_publication` (selectively reviewed from Mavis)
- `0014_private_host_authority_evidence` (selectively reviewed from Mavis, only after malware scanning and cleanup are implemented)
- Any separately approved content/editorial migrations receive later, conflict-free sequence numbers after reviewing their exact effects.

Mavis `0012_restore_relational_integrity_constraints` duplicates the mainline 0009 relationship repair and must not be applied a second time. Mavis `0011_revoke_unneeded_postgrest_privileges` overlaps this PR's migration 0010; do not import both. Mavis `0008_content_integrity_fixes` and `0009_financial_and_verification_copy` are content-mutating SQL and require a separate reversible editorial change review and production snapshot/approval before applying.

The local Termux Stay working tree was not reset, cleaned, checked out, or modified by this PR. Its existing modifications and untracked tests are user work and must be preserved during the later rebase.


## Live Production data-readiness snapshot — 3 November 2026

A metadata-only SQL verification was run against Production. No customer, venue or transaction rows were retrieved; only aggregate counts and catalog metadata were read.

| Area | Live aggregate | Release implication |
|---|---:|---|
| User profiles | 12 rows; all have a non-null Supabase UID | Not sufficient for identity mapping |
| Supabase UIDs | 1 distinct UID shared by all 12 profiles; one duplicate group of 12 | **P0 identity blocker**; 11 profile IDs differ from the mapped UID |
| Published listings | 89 | All 89 have no owner and `verified=false` |
| Pending listings | 1 | Not publicly searchable/bookable |
| Bookings | 0 | No booking lifecycle has been exercised in Production |
| Leads/inquiries | 2 | Insufficient end-to-end evidence |
| UTR ledger | 0 | No UTR/payment workflow evidence |
| Public tables | 14, all RLS-enabled | RLS is enabled, but not a substitute for constraints/grants |
| Foreign keys | 0 | Missing relational integrity |
| Check constraints | 0 | Missing database-enforced domain invariants |
| Unique constraints | 0 (primary keys are not counted here) | Missing declared uniqueness guarantees |
| Production migration ledger | Ends at 0007 | Mainline migrations 0008 onward are source-only |

Because MCP catalogue tools intentionally require `status='published'`, `verified=true`, a non-null owner and an active host profile, the current catalogue has **zero eligible listings**. The live MCP is protocol-reachable but cannot presently return a real verified, host-owned inventory result from Production.

Do not repair identity by assigning one shared UID to every profile, by email-only matching, or by guessing old Firebase identities. Use a reviewed immutable identity crosswalk based on verified Auth accounts, then resolve duplicate/mismatched mappings explicitly. Do not assign the ownerless listings to a user or mark them verified just to populate the MCP. Genuine host authority and evidence review must precede publication.

Do not enable booking writes until:
1. identity mapping is repaired and uniquely constrained;
2. eligible venue/stay inventory is genuinely owned and verified;
3. migrations 0008–0011 are reconciled, staged, backed up and applied in order;
4. database foreign keys, unique/check constraints and concurrency tests pass;
5. Stay check-in/check-out overlap semantics are enforced end-to-end;
6. direct PostgREST grants are removed and actual OAuth tokens are tested against REST/GraphQL/storage paths;
7. end-to-end inquiry → quote → direct payment disclosure → UTR → host verification → confirmation has repeatable tests and user-facing evidence.


## Operator runbook: manually test and connect Citiviser

### Live MCP endpoint

```text
https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp
```

The endpoint is public HTTPS and the production read-only MCP transport currently responds. Do not place an API key or service-role secret in ChatGPT; OAuth is the only intended user authentication method.

### Read-only manual smoke tests (no account required)

Use a terminal with Node.js 20+ or curl. These calls do not create records, require no bearer token, and must not return customer data.

**1. MCP initialize**

```bash
curl -i 'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"citiviser-manual-smoke","version":"1.0.0"}}}'
```

Expected: HTTP 200 and an SSE `event: message` containing server `citiviser`, version `0.1.0`.

**2. Discover tools**

```bash
curl -i 'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

Expected: HTTP 200 with exactly four read-only tools: `search_venues`, `get_venue_details`, `check_availability`, and `get_my_inquiries`. All must advertise OAuth `openid offline_access`, `readOnlyHint=true`, and `destructiveHint=false`.

**3. Prove the data boundary**

```bash
curl -i 'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_venues","arguments":{"city":"Delhi","limit":2}}}'
```

Expected without OAuth: an MCP `mcp/www_authenticate` challenge stating Citiviser sign-in is required, with no venue rows. A successful HTTP 200 containing an MCP tool error is expected by this implementation; inspect the JSON-RPC tool result and do not interpret HTTP 200 by itself as authorization success.

**4. Verify protocol rejects malformed and oversized requests**

- Malformed JSON should produce HTTP 400 / JSON-RPC `-32700`.
- Unknown JSON-RPC methods should produce `-32601`.
- Request bodies above 65,536 bytes should be rejected with HTTP 413.

These are transport and unauthenticated-boundary checks, not a real OAuth login test. Do not send write-capable calls; no write-capable tool is deployed.

### ChatGPT connection — only after OAuth launch gates pass

1. Use ChatGPT **on the web**, not the Android/iOS app. Current OpenAI documentation lists custom MCP connections and full MCP support for Business and Enterprise/Edu workspaces; Pro currently has read/fetch permission only. Free accounts are not listed as supporting custom MCP connections. Workspace admins/owners control connection creation and publication.
2. In the eligible workspace, open **Plugins** and choose **+ → Add custom MCP server** (the precise location/wording may vary with the workspace UI).
3. Give it the name **Citiviser** and paste the endpoint above as the remote MCP URL. Choose OAuth when prompted; do not choose API-key authentication and do not paste a Supabase anon, publishable, service-role, or database key.
4. Review the displayed server identity, requested permissions and actions. For the current release, only the four read-only tools should be available. Create/connect the app, complete the Citiviser sign-in and consent screen, install it, then open a new conversation and invoke the app by selecting it or using its @mention.
5. Test venue search, venue details, event-date availability and the signed-in user's own inquiry retrieval. Confirm that an unauthenticated request is denied, user A cannot see user B's inquiries, and revoking the grant prevents subsequent access/refresh.
6. Do not describe the result as a booking. The deployed MCP has no inquiry-create, reservation, payment, UTR, confirmation, cancellation, or refund tool.

### Current blockers — do not attempt ChatGPT OAuth connection yet

As of the 4 November 2026 live check:
- Supabase Auth discovery does not publish `registration_endpoint` or `client_id_metadata_document_supported`. The registration route exists, but DCR is not yet advertised. Supabase's current MCP guide says DCR is enabled under **Authentication → OAuth Server**; do not enable it until the consent UI is deployed and the exact DCR + callback flow is validated.
- Production `/oauth/consent` and `/settings/connections` still return 404. Merge/deploy the reviewed OAuth UI and set the Supabase OAuth Server authorization URL path to `/oauth/consent` and Site URL to the production frontend origin.
- Migration 0010 and 0011 from PR #103 are not applied to Production, and the Auth custom access-token hook is not selected in Supabase Dashboard → Authentication → Hooks. The resource-audience hook must not be enabled before the migrations are applied in a backed-up, staged, reviewed release.
- PR #103 now creates a private client→resource binding automatically after a real user-approved, exact-resource authorization. No operator needs to provision each client. The flow still cannot work until the deployed Supabase Auth records RFC 8707 `resource` on the authorization row; upstream PR #2894 remains open.
- There are zero production eligible host-owned verified listings; an empty venue search result is correct.
- There are no MCP booking/write actions, and ChatGPT booking is not available.

### Booking action acceptance criteria (future release)

Do not add a generic `create_booking` tool that turns an availability snapshot into a confirmed reservation. The first write-capable action should be an idempotent **request a quote / inquiry** operation that:
- verifies the caller identity from the bearer token (never trust a supplied user/owner ID);
- checks that the listing is currently published, admin-verified and owned by an active host;
- validates event or Stay dates using one canonical policy shared by website, database and MCP;
- creates the inquiry transactionally with a client idempotency key and durable audit/outbox event;
- returns `request_received` / `pending_host_quote`, not `confirmed`;
- tells the customer to pay the host directly only after a quote and slot confirmation, then has the host manually verify UTR against the bank statement before final confirmation;
- never receives bank credentials, never declares payment verified from an uploaded screenshot, and never performs irreversible cancellation/refund actions without an explicit authorized workflow.

Each future tool must have schema validation, caller/resource authorization, rate limits, replay protection, transactional tests, confirmation UX, audit trail and negative cross-user tests before ChatGPT write permission is enabled.


## 4 November 2026 — self-service OAuth binding revision

The previous PR #103 client allowlist model depended on manual operator approval for each dynamic client. That was incompatible with a self-service “anyone can connect” goal. The branch now replaces that allowlist with `public.citiviser_mcp_oauth_resource_bindings`, auto-created by the Custom Access Token Hook only after an exact-resource, approved, unexpired, S256 authorization-code grant and matching active user consent. The new table is private to `supabase_auth_admin`; it binds one client ID to the fixed Citiviser MCP resource and an immutable snapshot of its redirect URI set.

**Important:** this is a source-level self-service design, not a live working ChatGPT OAuth connection. Supabase Auth upstream RFC 8707 support remains the hard compatibility gate. PR #2894 is open, so a schema column named `resource` is not proof that deployed Auth actually accepts and stores ChatGPT's resource parameter. The hook rejects OAuth token issuance for MCP if the exact resource is not in the authorization row. Do not weaken this to trust an arbitrary `client_id` or a consent screen alone.

The updated PostgreSQL 17 tests intentionally cover more than a green static suite: two independent DCR clients self-bind without operator provisioning; a shared client may be used by two different users only after each user has their own active grant; wrong/missing resource, pending/denied/expired authorization, callback mismatch, plain PKCE, unsupported scopes, insufficient consent, confidential client, deleted client, redirect-set mutation and revoked consent all fail closed. The test invokes the hook as `supabase_auth_admin`, not only as the postgres test owner.
