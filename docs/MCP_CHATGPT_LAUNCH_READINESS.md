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

OpenAI's custom MCP server guide documents a Plugins → + → Add custom MCP server flow on ChatGPT web, with OAuth among the supported authentication methods. Full MCP access is currently restricted to Business and Enterprise/Edu workspaces. OpenAI's MCP OAuth requirements state:
- ChatGPT sends a resource indicator during authorization and token exchange.
- The access-token audience must identify the protected MCP resource.
- `S256` must be advertised.
- ChatGPT uses CIMD where supported, otherwise DCR; without issuer identification it uses a callback-ID-specific redirect URI.

References:
- https://developers.openai.com/plugins/build/auth
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://supabase.com/docs/guides/auth/oauth-server/token-security

Supabase Auth currently stores the requested RFC 8707 `resource` on `auth.oauth_authorizations`, but the live token issuer still issues the default `aud=authenticated` rather than a session-bound MCP audience. Supabase Auth upstream [PR #2894](https://github.com/supabase/auth/pull/2894) is open and proposes the required session-level resource binding, audience insertion on code exchange and refresh, and form-encoded token-request validation. The database column alone is not proof that issued access tokens are resource-bound. Upstream [PR #2895](https://github.com/supabase/auth/pull/2895) for CIMD is also open; live discovery advertises neither DCR nor CIMD.

## OAuth resource-binding status — hard release gate (4 November 2026)

The former PR #103 migration 0011 attempted to bind a client ID to an approved resource using a Custom Access Token Hook. That is not equivalent to RFC 8707 session-level binding: the token-hook event does not contain the resource parameter from the current token request, so the hook cannot prove that every authorization-code exchange or refresh is for the same resource as the previously approved session. A client-level binding could therefore grant the MCP audience to another resource request from the same OAuth client. **That migration, its test and its fixtures have been removed from the consolidated PR #105. Do not deploy or configure that custom hook.**

The MCP handler continues to require the exact resource URI in the verified token audience. This is intentionally fail-closed; current Supabase-issued tokens do not yet satisfy it. Re-enable the authenticated path only after Supabase Auth's native session-level RFC 8707 implementation is merged, included in the deployed project, and proven with a real authorization-code + S256 + form-encoded token exchange + refresh + revocation round trip. Alternatively, adopt a separate OAuth authorization server that provides the same complete resource binding contract. Do not add a weaker project-level hook to bridge the gap.

The consolidated PR retains migration 0010 for PostgREST least-privilege hardening. It does not include an OAuth audience migration. Production currently has zero registered OAuth clients and no completed ChatGPT token flow.

### Supabase OAuth Server dashboard sequence (do only after release gates)

1. **Authentication → URL Configuration:** confirm the Site URL is the actual canonical production origin that serves Citiviser's consent page. The configured OAuth authorization path is combined with this Site URL.
2. **Authentication → OAuth Server:** enable the OAuth 2.1 server, then set Authorization Path to `/oauth/consent`. This makes Supabase redirect the user to Citiviser's reviewed consent UI.
3. Do not enable **Dynamic Client Registration** until the deployed Auth service supports native session-level RFC 8707 resource binding and the consent/revocation flow is deployed and tested. DCR allows clients to self-register, so explicit user approval, exact callback verification and client monitoring remain mandatory.
4. Re-fetch OAuth discovery. It must advertise a supported registration path (DCR, CIMD or a predefined ChatGPT client), continue to require/use S256 and provide refresh/revocation support. Discovery alone is not proof of resource-bound tokens.
5. Start a ChatGPT connection on an eligible workspace and use the exact callback URI displayed by ChatGPT. Do not guess a callback ID or use a broad wildcard as a substitute for the exact callback.
6. Complete a disposable/test-account PKCE flow. Inspect the issued access-token `aud`, prove resource mismatch rejection at both code exchange and refresh, exercise grant revocation and direct PostgREST denial, and verify the failure cases before any real users are allowed.

Supabase currently documents DCR as an optional OAuth Server setting under Authentication → OAuth Server. Do not enable it against Production ahead of the ordered database migrations and backup/restore proof.

## ChatGPT plan and connection steps

The current OpenAI Help Center documents full custom MCP support for ChatGPT Business and Enterprise/Edu workspaces on web; Pro can connect custom MCP servers with read/fetch permissions only. The documented connection flow is not available on the Free plan, which is the current account tier for this user.

After the consent/revocation UI is deployed, migration 0010 and backup/restore gates pass, the OAuth issuer advertises a supported registration mechanism, and native session-level RFC 8707 resource binding is deployed and verified:

1. Open ChatGPT on the web.
2. Open Plugins / Apps and choose **Add custom MCP server** (the menu wording can vary by workspace).
3. Enter the MCP endpoint URL above.
4. Configure OAuth and scan/discover tools.
5. Sign in to Citiviser. Check the client-provided application name (it is not independently verified), requested scopes and exact HTTPS callback before approving.
6. Confirm the four read-only tools are discovered.
7. Test venue search, listing details, and the event-date availability snapshot.
8. Verify that no booking, inquiry, payment, UTR, or reservation-confirmation action is available.

Do not enable DCR or offer OAuth linking to users until consent/revocation UI is deployed, migration 0010 removes direct browser-role Data API grants, the deployed authorization server has native session-level RFC 8707 resource binding, and end-to-end PKCE + code exchange + refresh + revoke tests pass. The removed client-level token hook is not an acceptable substitute.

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

The current mainline journal ends at `0009_restore_relational_integrity_constraints`. This PR assigns only `0010_revoke_unneeded_postgrest_privileges`. The proposed project-level OAuth hook migration 0011 has been removed because it cannot prove resource binding on every token exchange and refresh.

A separate, unfinished Stay date-range worktree already contains an untracked `0010_stay_range_booking_integrity.sql`. The remote `mavis` branch also has its own divergent sequence (`0010_stay_range_booking_integrity`, `0011_revoke_unneeded_postgrest_privileges`, `0012_restore_relational_integrity_constraints`, `0013_require_verified_venues_for_publication`, `0014_private_host_authority_evidence`). The Mavis branch is substantially diverged from main and must not be merged wholesale.

Canonical sequence proposed for a controlled mainline reconciliation:
- `0008_admin_lead_queue_index`
- `0009_restore_relational_integrity_constraints`
- `0010_revoke_unneeded_postgrest_privileges` (this PR)
- `0011_stay_range_booking_integrity` (only after the local Stay work is reviewed and rebased without discarding its uncommitted files)
- `0012_require_verified_venues_for_publication` (selectively reviewed from Mavis)
- `0013_private_host_authority_evidence` (selectively reviewed from Mavis, only after malware scanning and cleanup are implemented)
- OAuth resource binding is not a Citiviser project migration in this sequence; wait for native Supabase Auth session-level support or select a separately reviewed OAuth provider.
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
3. migrations 0008–0010 are reconciled, staged, backed up and applied in order; then separately reconcile the Stay migration sequence;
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

1. Use ChatGPT **in a desktop/mobile web browser**; custom MCP server connections are not supported in the ChatGPT Android/iOS app. OpenAI's current Help Center lists custom MCP connections and full MCP support for **Business and Enterprise/Edu** workspaces. Business connection creation/publication is restricted to workspace admins/owners; Enterprise/Edu admins can grant creation rights through RBAC. **Free accounts are not eligible**, so the current Free/mobile session cannot complete this connection test.
2. In an eligible workspace, open **Plugins**, select the **+** control, then choose **Add custom MCP server**. OpenAI's current custom-server guide says this Plugins flow does not require enabling Developer Mode first, although workspace policies and permissions still apply.
3. Name it **Citiviser**, and paste the endpoint above into **Server URL**. Choose **OAuth** when prompted. Do not select static API credentials and never paste Supabase publishable/anon, service-role, database, or JWT signing secrets into ChatGPT.
4. Review the trust warning and continue only when you understand the permissions. In the present release, only four read-only tools should appear. Create the plugin/app, install it in your workspace, then start a new chat and select the app for the message or @mention it.
5. Test `search_venues`, `get_venue_details`, `check_availability`, and `get_my_inquiries`. Confirm that unauthenticated data calls fail closed and that a signed-in user's inquiries are returned only when the exact Auth UID ↔ Citiviser profile crosswalk is canonical. Test two distinct users in a controlled environment before publishing to a workspace.
6. Do not describe any result as a reservation. The deployed MCP has no inquiry-create, reservation, payment, UTR, confirmation, cancellation, or refund action.

### Current blockers — do not attempt ChatGPT OAuth connection yet

As of the 4 November 2026 live check:
- Supabase Auth discovery does not publish `registration_endpoint` or `client_id_metadata_document_supported`. The registration route exists, but DCR is not yet advertised. Supabase's current MCP guide says DCR is enabled under **Authentication → OAuth Server**; do not enable it until the consent UI is deployed and the exact DCR + callback flow is validated.
- Production `/oauth/consent` and `/settings/connections` still return 404. Merge/deploy the reviewed OAuth UI and set the Supabase OAuth Server authorization URL path to `/oauth/consent` and Site URL to the production frontend origin.
- Migration 0010 from PR #103 is not applied to Production. The unsafe project-level migration 0011 and its custom access-token hook have been removed from the consolidated candidate. Do not configure a custom access-token hook for MCP resource binding.
- Native session-level RFC 8707 resource binding is not yet present in the deployed Auth service. Upstream PR #2894 remains open. A resource column in `auth.oauth_authorizations` is not sufficient; issued access tokens must bind the resource on authorization-code exchange and refresh.
- There are zero production eligible host-owned verified listings; an empty venue search result is correct.
- Current production account is Free and ChatGPT mobile is the active client, while custom MCP connections require an eligible Business or Enterprise/Edu workspace on ChatGPT web. The user can still run the terminal/MCP Inspector smoke tests below, but cannot complete the custom ChatGPT connection from the current Free/mobile session.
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

**4 November security correction:** the earlier PR #103 custom token-hook migration bound a client ID to a resource, but the Supabase Custom Access Token Hook does not receive the resource from the current token request. It therefore cannot enforce resource binding on each authorization-code exchange and refresh. That migration, its unit test and its disposable SQL fixtures have been removed from PR #105. Do not configure or deploy the custom hook.

The MCP Edge Function continues to require the exact Citiviser resource URI in the signed access-token audience. It will reject the current default `aud=authenticated` token until native session-level RFC 8707 resource binding is available in the deployed Supabase Auth service (upstream [PR #2894](https://github.com/supabase/auth/pull/2894) remains open) or a separately reviewed OAuth provider is adopted. The `auth.oauth_authorizations.resource` column alone is not proof of resource-bound session tokens.

The consolidated candidate retains migration 0010 only. Production still requires a full DCR/predefined-client + consent + S256 + code exchange + exact resource audience + refresh mismatch rejection + revocation round-trip before ChatGPT linking can be offered.


## Revocation semantics

Supabase grant revocation removes the grant's active sessions and refresh tokens. A previously issued signed JWT access token may continue working until its exp unless the resource server performs an explicit session/grant check. Citiviser MCP currently validates the JWT and exact resource audience but does not introspect the OAuth grant on every request; do not describe revocation as instantaneous for already-issued access tokens.


## Current ChatGPT plan and interface availability — rechecked 4 November 2026

- OpenAI Help Center: custom MCP server connections are web-only; Business and Enterprise/Edu workspaces support full MCP. Business workspace admins/owners create and publish; Enterprise/Edu can delegate creation with RBAC. The current Help Center does not list Free accounts as eligible for custom MCP connections.
- Current manual connection flow: ChatGPT web → Plugins → **+** → **Add custom MCP server** → name + Server URL → choose OAuth → review trust warning → create as plugin → install → select the app in a new chat or @mention it.
- No Developer Mode toggle is required for the current Plugins custom-server flow described in the latest Help Center article; workspace policy/permissions still apply.
- Current user context is Free + Android mobile; therefore no ChatGPT custom MCP connection can be completed in this account/session. The public endpoint can still be protocol-smoke-tested from Termux or MCP Inspector, but OAuth discovery and consent are currently not ready for ChatGPT in Production anyway.

OpenAI current references:
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://developers.openai.com/api/docs/guides/custom-mcp-server


## MCP distributed abuse controls — 4 November 2026

The combined MCP candidate now rate-limits every data tool through a service-only PostgreSQL RPC using the existing `public.rate_limits` table. Each tool call atomically updates a per-user/tool bucket and a shared per-OAuth-client/tool bucket. Initial fixed-window quotas per minute:
- `search_venues`: 20 per user, 300 per OAuth client
- `get_venue_details`: 40 per user, 600 per OAuth client
- `check_availability`: 20 per user, 300 per OAuth client
- `get_my_inquiries`: 10 per user, 150 per OAuth client

The Edge Function hashes the verified JWT subject and OAuth `client_id` with Web Crypto SHA-256 before calling the RPC. Raw Auth IDs and client IDs are never inserted into the counter table. The SQL function uses a SECURITY INVOKER fixed `search_path`, is executable only by `service_role`, and performs atomic upserts for both buckets. It saturates blocked counters at the first denied count to avoid unbounded integer growth. The Edge Function fails closed if the counter service is unavailable or returns malformed data.

CI now runs the new migration twice and verifies rate-limit behavior on disposable PostgreSQL 17, including shared client caps, independent user buckets, expiry reset, malformed-key rejection and actual execution as `service_role`. Deno tests verify the SHA-256 utility. This is source + CI evidence; migration 0011 has not been applied to Production.
