# Citiviser MCP for ChatGPT — implementation RFC

**Status:** Read-only MCP transport is reachable in Production (3 November 2026); the hardened source and OAuth consent app are still review-branch work. Booking/write tools remain blocked pending identity, backup/restore, verified inventory, Stay integrity and transactional notification prerequisites.
**Tracking:** [GitHub issue #92](https://github.com/Abhijeetjain4075/Citiviser/issues/92)  
**Target endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` (live version 2; not yet a release-ready ChatGPT connection)

## Product contract

Citiviser MCP lets a user connect Citiviser to an MCP-compatible assistant, discover host-owned public event venues and stays, inspect listing details, check a database availability snapshot, submit a booking/quote request, and track that request.

A successful `create_booking_request` is **not a reservation or payment**. The existing business workflow remains:

1. Guest sends a date-and-requirements inquiry.
2. Host reviews the request and sends a quote.
3. Guest reviews the amount, inclusions, expiry and terms.
4. Guest pays the host directly using UPI.
5. Guest submits the UTR on Citiviser.
6. Host verifies the transfer against the host's bank statement and confirms the booking.

The first MCP release must not accept UTRs, initiate or claim to verify a payment, confirm/cancel/refund a booking, or imply that availability is guaranteed by the host. The deployed Production version currently exposes only four read-only tools and has no booking-request action.

## Runtime architecture

Use the official Supabase Edge Function MCP deployment pattern:

- Supabase Edge Function, stateless request handling, Streamable HTTP transport.
- Official MCP TypeScript Server SDK v2, currently documented at `@modelcontextprotocol/server`.
- Supabase Auth OAuth 2.1 as authorization server.
- `@supabase/middleware` and `@supabase/server` for protected-resource discovery and verified, user-scoped Supabase access.
- Next.js consent route hosted by Citiviser; explicit consent and revocation.
- Postgres transaction/RPC for any booking-request mutation. No in-memory locks or idempotency.
- No service-role key in ChatGPT, tool arguments, or returned content.

This is preferable to creating a new independently hosted service. The official Supabase guide documents the same deployment pattern for ChatGPT and other MCP clients:
https://supabase.com/docs/guides/ai-tools/byo-mcp

## Initial tool contract

| Tool | Auth | Side effect | Contract |
|---|---|---|---|
| `search_venues` | OAuth-linked user | Read only | Return only currently published, owned, non-deleted listings and explicit public fields |
| `get_venue_details` | OAuth-linked user | Read only | No owner phone/email, UPI ID, owner UID, private metadata, or unverified evidence |
| `check_availability` | OAuth-linked user | Read only | Aggregate result only; database snapshot, not host guarantee |
| `create_booking_request` | OAuth required | Creates inquiry | Identity from token + unique reviewed profile mapping; transactional, idempotent, rate-limited; returns request ID/status and an absolute Citiviser URL |
| `get_my_booking_requests` | OAuth required | Read only | Only requests belonging to the authenticated user; minimum fields |

Every tool needs explicit schemas, user-facing titles/descriptions, accurate `securitySchemes`, and truthful read-only/destructive/open-world annotations. The server must enforce authorization independently of the model.

## Booking mutation contract

The request-creation RPC must:

- Read authenticated identity from `auth.uid()`; do not accept a guest UID from the tool.
- Resolve exactly one reviewed row in `public.users` via the authoritative Supabase UID crosswalk. Reject zero or multiple matches.
- Lock the venue first, then validate that it is published, non-deleted, owned, and currently accepts inquiries.
- Validate event date in India local time, capacity, listing type, and required booking fields.
- Enforce account and network rate limits in shared storage; fail closed on limiter failure.
- Accept a client-generated idempotency key and return the same request for a replay.
- Insert the lead and the minimal audit/notification intent atomically.
- Use a fixed search path, schema-qualified identifiers, a narrowly granted execute privilege, and a function body that always checks `auth.uid()`.
- Never modify venue ownership, verification, pricing, UPI details, or booking status.
- Preserve the app's parent-venue-first row lock order.
- Return only request ID, current request status and a URL; no private host or guest information.

## Availability contract

For event venues, availability semantics must agree with the app's event date/slot model.

For stays, dates are a half-open interval `[check_in, check_out)`. Two ranges overlap exactly when:

`existing_check_in < requested_check_out AND existing_check_out > requested_check_in`

Adjacent stays (where one checkout equals the next check-in) do not overlap. A missing checkout date must be handled under an explicitly reviewed legacy rule, not silently interpreted as an arbitrary duration.

The MCP server must call one canonical database function used by the website and AI assistant. It must not create a second availability implementation that can drift.

## OAuth and ChatGPT connection

Production requirements:

- Supabase OAuth 2.1 authorization-server discovery is already live at `https://ckdcdelruphylesnmwjv.supabase.co/.well-known/oauth-authorization-server/auth/v1` (read-only check, 2026-11-03). It advertises Authorization Code + refresh-token grants and the `offline_access` scope.
- The live JWKS endpoint publishes an ES256/P-256 verification key. This is not proof that the exact MCP access tokens have been issued and verified. Complete a real authorization-code flow, inspect the access-token header/claims, verify issuer/resource/audience/expiry/client_id, and test refresh rotation before accepting tokens. PR #101 adds explicit issuer, audience and OAuth client_id checks in source; the deployed version 2 has not yet received this change.
- Authorization Code + PKCE S256, no implicit flow, no password grant, exact redirect URI allowlist.
- Echo the requested `resource` through authorization and token exchange and ensure the access token is valid for this MCP resource.
- Refresh tokens must be issued, rotated and revoked correctly; verify discovery advertises the needed offline/refresh support.
- Host the RFC 9728 protected-resource metadata at the Edge Function and return the expected `WWW-Authenticate` challenge on unauthenticated requests.
- A consent screen must identify the OAuth client, show the scopes/data/actions being requested, permit denial, and provide a way to revoke grants.
- Dynamic client registration is a risk boundary. The live authorization-server metadata snapshot did not include a `registration_endpoint`, so DCR is not currently confirmed as advertised. Check the Supabase OAuth Server dashboard setting and metadata after configuration; alternatively evaluate pre-registered client support. Do not enable unrestricted DCR until client redirect validation, consent and grant revocation are tested. Monitor and revoke suspicious clients.

Official implementation guidance:
- https://supabase.com/docs/guides/ai-tools/byo-mcp
- https://supabase.com/docs/guides/auth/oauth-server
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/plugins/build/mcp-server


## Live OAuth discovery evidence (2026-11-03)

Read-only checks against the current Supabase Production project found:

- Authorization-server metadata responds at `/.well-known/oauth-authorization-server/auth/v1`.
- Metadata advertises `authorization_code` and `refresh_token` grants, `offline_access`, and a JWKS URI.
- The JWKS document currently publishes one public ES256 P-256 verification key (key ID observed in the read-only response; no private key material is exposed).
- `code_challenge_methods_supported` advertises both `S256` and `plain`; the MCP integration must use PKCE S256 and reject weaker client configurations where the authorization server permits enforcement.
- The metadata response did **not** advertise a `registration_endpoint`. Dynamic client registration must therefore be treated as unavailable/unverified until enabled and observed in discovery.
- The Supabase management API currently reports an ACTIVE mcp Edge Function, version 2. Read-only POST requests to initialize and tools/list returned HTTP 200 on 3 November 2026. This proves transport reachability only, not ChatGPT OAuth compatibility or release readiness.
- No live access token was issued or inspected during this audit. A published ES256 JWKS key is evidence of a verifier key, not end-to-end proof of token issuer/audience behavior.

The current status is **“OAuth discovery present and MCP transport reachable; client registration, consent deployment, ChatGPT authorization, refresh and revocation remain incomplete and unverified.”** No OAuth settings, JWT signing keys or secrets were changed.

## Live Production state — verified 3 November 2026

The Supabase management API reports mcp ACTIVE, version 2, with gateway verify_jwt=false. The public endpoint accepts MCP initialize and tools/list requests (HTTP 200, SSE). It lists four read-only tools and no booking action.

A live tools/list check found securitySchemes only in _meta, not at the top level on any tool. A live OPTIONS preflight returned HTTP 405 without CORS headers. Anonymous tool invocation correctly returned the MCP mcp/www_authenticate challenge. The currently deployed version 2 source predates PR #101's strict OAuth client_id verification, CORS preflight and protocol size/streaming fixes. Treat the deployed endpoint as reachable but not ready for ChatGPT release.

Fresh read-only Production aggregates: 90 venues; 89 published/non-deleted; zero published+verified+owned; zero active-host-eligible listings; zero non-deleted bookings; two non-deleted leads; 12 public profiles; one distinct non-null Supabase UID; 11 profile ID/UID mismatches.

## Current blockers — must be resolved first

1. **Identity crosswalk (#23):** live user profile mappings are ambiguous. Do not enable MCP writes until per-user mapping is unique, reviewed and tested.
2. **Production recovery (#87):** the Supabase Free project does not provide the claimed daily PITR capability. External encrypted DB + asset backups and a successful isolated restore are prerequisites to any schema change.
3. **Grants and migration history (#26):** Production is still at migration 0007; reconcile all source migrations and effective grants/RLS before adding an RPC or function.
4. **Stay date integrity (#86):** date-range overlap is not yet consistent across all app, AI, and database paths.
5. **Durable notifications (#28):** an inquiry must not appear complete to a guest while host delivery silently fails.
6. **Verified inventory (#42):** the public catalogue currently has no verified, host-owned bookable listings. The MCP must return an honest empty result until onboarding produces real, approved inventory.
7. **OAuth integration:** Production OAuth discovery, an ES256 JWKS key, protected-resource metadata and a reachable MCP endpoint are present. Discovery does not currently advertise DCR or CIMD; plain PKCE is also advertised alongside S256. PR #99 adds consent and connected-app routes but they are not deployed on Production main. No ChatGPT authorization-code, token, refresh or revocation round-trip has been completed.

## Verification before release

- MCP Inspector: initialize, tool list, schemas, every tool, malformed/oversized input, unsupported methods, concurrent stateless requests.
- OAuth: discovery, client registration/CIMD, consent approve/deny, PKCE mismatch, redirect mismatch, wrong issuer/resource/audience, expired/not-yet-valid/revoked token, refresh rotation and grant revocation.
- Authorization: anonymous cannot mutate/read private data; user A cannot read user B; caller-supplied IDs/roles are ignored; 0 or >1 profile matches fail closed.
- Booking: same idempotency key returns same inquiry; concurrency and rate-limit tests; deleted/unpublished/ownerless venue rejection; capacity/date validation; lead is never called a confirmed booking.
- Availability: event conflict, Stay one-night, same-day turnover, overlap/adjacent intervals, legacy null checkout handling, cancellation/deletion, concurrent requests.
- Operations: no secrets/PII in logs, bounded request body and tool output, timeouts, rate limits, metrics, alert delivery, incident/runbook, rollback and feature flag.
- ChatGPT: scan tools, complete OAuth, test natural-language direct and indirect requests, and publish only after human review.

## ChatGPT availability caveat

ChatGPT's custom MCP write-action support is plan/workspace dependent. Current OpenAI Help guidance says full MCP write/modify support is rolling out for Business, Enterprise and Edu; Pro is limited to read/fetch custom server permissions, and Free should not be assumed to support custom write-enabled apps. This is a platform restriction, not something Citiviser can override:
https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

Citiviser can still expose one standards-compliant endpoint for other MCP clients and eligible ChatGPT workspaces. Do not claim "any ChatGPT user can book" until OpenAI enables the required write-capable connection for that user's plan.

## Release policy

No production OAuth settings, JWT signing keys, database migrations/RPCs, RLS/grants, secrets, Edge Function deployments, Storage settings, customer records or Vercel configuration may be changed as part of this architecture-only change. Build and test in isolation, complete the prerequisites above, then use a feature-flagged staged rollout with explicit release approval.


## ChatGPT tool-level authentication implementation note — 3 November 2026

The SDK version pinned for this branch is `@modelcontextprotocol/server@2.4.0`. Its `registerTool` type accepts arbitrary `_meta` but currently does not accept a root `securitySchemes` property as a typed config field. OpenAI's current plugin authentication contract requires per-tool `securitySchemes` in the tool descriptor and a runtime `_meta["mcp/www_authenticate"]` result for the linking UI. The implementation therefore:

- declares `_meta.securitySchemes` per tool (SDK-supported compatibility metadata);
- transforms only `tools/list` JSON/SSE responses to expose the same schemes at the required top-level descriptor field;
- uses createSupabaseContext after protected-resource middleware so discovery/tool listing can occur before linking; the PR #101 release candidate validates the exact Auth issuer, aud=authenticated and bounded OAuth client_id claim before any data tool runs, then emits the per-tool mcp/www_authenticate challenge when authentication is absent or not an OAuth grant;
- retains the HTTP RFC 9728 metadata document and `WWW-Authenticate` behavior from `withOAuthProtectedResource()`.

The transformer has dedicated tests for JSON and SSE payloads, malformed frames, and leaving unrelated tool-call responses unchanged. These tests do not substitute for MCP Inspector or a live ChatGPT linking test.


## Current release candidate evidence — 3 November 2026

- PR #101 MCP transport hardening: GitHub application CI and the dedicated Deno Edge Function workflow both passed on commit cf712541461c17eda47ce57fed573ecebe4a54d0. It includes bounded request inspection, tee-stream cancellation, streamed SSE line limits, Unicode-safe pass-through, CORS OPTIONS, exposed protocol headers, top-level securitySchemes, and a strict OAuth client claim gate. It is still an open draft PR and is not deployed.
- PR #99 OAuth consent and connected-applications UI: GitHub application CI, disposable PostgreSQL migration-contract tests, the dedicated Deno workflow, unit tests, lint, TypeScript, production build, Playwright browser smoke tests, and dependency audit gates passed on commit b68a478bff1a8c678197f6aae8e03efc242b749d. It remains open and is not deployed.
- PR #99 uses the pinned @supabase/auth-js 2.118.0 contract (oauth.listGrants() and oauth.revokeGrant({ clientId })) and normalizes nested client/granted_at data. Approve/Deny pass skipBrowserRedirect=true, then validate the returned redirect before navigating. Consent and grant confirmation state are bound to the authenticated user.
- The current Supabase discovery response has no registration_endpoint and no client_id_metadata_document_supported; code_challenge_methods_supported includes both S256 and plain. DCR remains a dashboard prerequisite if ChatGPT's selected auth mechanism requires it. Do not enable unrestricted registration without the consent, redirect and grant-revocation path being deployed and verified.
- No production Edge Function deployment, OAuth dashboard change, database migration, RLS/grant change, secret change, Storage change or Vercel deployment was made during this source-hardening pass.


## Current MCP and ChatGPT connection state — 10 November 2026 (supersedes earlier deployment/version notes)

### Current main/deployed baseline

- Current main commit: `0eed39fd81d03503d4731411405658fd11057626` (PR #115 merged).
- Production Supabase `mcp` Edge Function: ACTIVE version 11, `verify_jwt=false` at the Edge gateway; application middleware authenticates data tools. Current deployed function files `index.ts`, `protocol.ts`, `domain.ts`, `deno.json` are byte-for-byte identical to current main.
- The live MCP endpoint is `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` and its RFC 9728 protected-resource URL is `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp/oauth-protected-resource`.
- Live read-only protocol inspection: initialize and tools/list return HTTP 200, and exactly four OAuth-protected read tools are exposed: `search_venues`, `get_venue_details`, `check_availability`, `get_my_inquiries`. No inquiry creation, quote, booking, payment, UTR, cancellation, refund or admin tools exist.
- `get_my_inquiries` is a guest-submitted inquiry list only, not a host inbox. It requires exactly one canonical profile mapping and returns a strict safe projection.

### Current OAuth discovery and token requirements

Read-only Production discovery returned:
- Issuer `https://ckdcdelruphylesnmwjv.supabase.co/auth/v1`.
- Authorization Code + refresh-token grant types and `offline_access`.
- PKCE methods S256 and `plain`; the integration must use S256.
- No `registration_endpoint` and no `client_id_metadata_document_supported` advertised.
- Protected-resource metadata correctly identifies `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` as the resource and the Supabase Auth issuer as authorization server.
- Auth database aggregate counts: 0 OAuth clients, 0 authorizations, 0 consents.

The current Production Edge Function source still calls `createSupabaseContext` with audience `authenticated` and checks only for a non-empty `client_id` claim. This is not the final MCP resource-token boundary. The new isolated branch `fix/mcp-resource-audience-client-allowlist-2026-11-10` changes the expected audience to the exact MCP resource URL and requires the exact `client_id` to be in a JSON-array Edge Function secret named `MCP_ALLOWED_OAUTH_CLIENT_IDS`. An absent, malformed or empty allowlist denies every data tool. The branch is not yet merged or deployed; its Deno CI/PR result must be recorded before any release action.

Upstream Supabase Auth PR [#2894](https://github.com/supabase/auth/pull/2894) (RFC 8707 resource binding at authorization, code exchange and refresh) and [#2895](https://github.com/supabase/auth/pull/2895) (Client ID Metadata Documents) were both still OPEN/unmerged when rechecked on 10 November. Supabase's published OAuth Server docs now document OAuth 2.1, DCR, predefined public clients and Custom Access Token Hooks; however the live Production discovery does not advertise DCR/CIMD and the live resource-audience flow remains unproven. Do not substitute an audience hook that cannot bind the exact requested resource on every code exchange/refresh.

### Data-plane security block

PR #115 merged source migration `db/migrations/0010_revoke_unneeded_postgrest_privileges.sql` and matching PostgreSQL 17 tests. Production migration history still ends at `20261029174604` / migration 0007. A fresh production aggregate query shows 12 public tables still grant all seven privilege types (SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER) to both `anon` and `authenticated`. Thus source contains the hardening but Production does not yet enforce it. Issue #87 (external encrypted database/asset backup and isolated restore proof) remains open; no ACL migration is authorized until that backup/restore and Data API setting review are complete. Do not onboard/register an OAuth client while this grant gap remains.

### Production business-data constraints

Fresh read-only production aggregates:
- 12 non-deleted user profiles; one canonical `users.id = users.supabase_uid` profile and 11 mismatched mappings.
- 90 non-deleted venue rows; zero currently published+verified+host-owned eligible venues.
- 2 non-deleted leads; 0 bookings.
- MCP venue search therefore returns an empty eligible catalogue. Never weaken the eligibility predicate to inflate results.

### ChatGPT manual connection — exact current limitation

Current OpenAI guidance states custom MCP full support (including write tools) is Business and Enterprise/Edu on web; Pro custom MCP is read/fetch only; mobile custom MCP setup is unsupported. The public Plugin Directory is a separate distribution route and requires verified publishing identity, Apps Management write permission, stable public HTTPS MCP URL, the exact portal-issued domain challenge token, test credentials, five positive and three negative test cases, review and explicit publication. Current Citiviser OAuth and ACL gates prevent either direct linking or public submission from being tested honestly today.

Once the issuer, database and client allowlist are ready, manual test on an eligible ChatGPT web workspace:
1. Open ChatGPT web, navigate to Plugins, add a custom MCP server, and enter `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`.
2. Select OAuth and complete the Citiviser sign-in/consent flow; verify the client identity, exact MCP resource and requested tools before approval.
3. Confirm the connection discovers the four read-only tools and that anonymous/expired/wrong-audience/unapproved-client calls are denied.
4. Test venue search and details (expected honest empty results until verified inventory exists), then test availability for a synthetic non-customer fixture in a safe environment. Do not use a real booking or payment as a test.
5. Revoke consent and verify refresh/reuse of an existing token is denied according to the implemented revocation contract.

These are future test steps, not a claim that the user's current ChatGPT account can perform them. The current recorded context is Free/mobile; the new OpenAI requirements do not provide direct custom MCP setup for Free or mobile. A public-directory route would require its separate verification/review prerequisites.

### Current implementation branch

Branch `fix/mcp-resource-audience-client-allowlist-2026-11-10` is an isolated source hardening step. It adds the canonical resource URI, strict resource audience verification and an explicit JSON allowlist for OAuth client IDs, with Deno tests for malformed/empty allowlists, exact equality and URL client IDs. It deliberately disables data tools until an OAuth client is explicitly allowlisted. It does not add booking writes, deploy secrets, register a client, change the database, or claim ChatGPT connectivity. See the branch/PR status after the CI run for its actual validation result.

### Release sequence (non-skippable)

1. Prove issue #87 encrypted external backup and full isolated restore of database and assets.
2. Verify Data API auto-exposure configuration, then schedule migration 0010; validate all table, column, sequence, routine, materialized-view and default ACLs after apply.
3. Resolve Supabase issuer resource audience through an upstream supported feature or a formally engineered, independently tested resource-bound AS. Verify authorization resource is carried through every token exchange and refresh; S256 only.
4. Implement and test explicit OAuth consent/deny/revoke, client registration strategy and grant lifecycle; only then populate `MCP_ALLOWED_OAUTH_CLIENT_IDS` with one reviewed public client identifier.
5. Complete canonical identity reconciliation and legitimate host-owned inventory onboarding.
6. Add a narrowly-scoped, idempotent pending inquiry action with transactional rate limiting, venue-first locks, immutable audit and transactional outbox; no confirmation/payment/UTR/settlement/admin actions.
7. Run full OAuth and tool tests in MCP Inspector and a dedicated eligible ChatGPT web workspace; publish no public Plugin Directory draft until all publisher/domain/reviewer prerequisites are met.

No production migration, OAuth registration/consent, client allowlist secret, booking/write, customer-data mutation or Edge Function deployment was performed as part of this audit note.
