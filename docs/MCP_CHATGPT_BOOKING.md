# Citiviser MCP for ChatGPT — implementation RFC

**Status:** MCP v3 transport and four read-only tools are verified live in Production (3 November 2026). The OAuth consent UI is in PR #99 and is not yet merged/deployed. Booking/write tools remain blocked pending DCR/client registration, identity, backup/restore, verified inventory, Stay integrity and transactional notification prerequisites.
**Tracking:** [GitHub issue #92](https://github.com/Abhijeetjain4075/Citiviser/issues/92)  
**Target endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` (live version 3; read-only MCP transport is verified; ChatGPT OAuth registration is not yet configured)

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
| `get_my_inquiries` | OAuth required | Read only | Verified Auth subject, fixed server-side field allowlist, caller-filtered rows only |

Every tool needs explicit schemas, user-facing titles/descriptions, accurate `securitySchemes`, and truthful read-only/destructive/open-world annotations. The server must enforce authorization independently of the model. Supabase OAuth access tokens are regular `authenticated` user tokens, not MCP-only tokens; `client_id` is an additional JWT claim, not an automatic privilege boundary. Direct Data API object grants must be removed or restricted independently.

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
- The live JWKS endpoint publishes an ES256/P-256 verification key. This is not proof that the exact MCP access tokens have been issued and verified. Complete a real authorization-code flow, inspect the access-token header/claims, verify issuer/resource/audience/expiry/client_id, and test refresh rotation before accepting tokens. MCP v3 now enforces issuer, `aud=authenticated` and a bounded OAuth `client_id` claim before protected tool execution; this source is deployed and its metadata/auth challenge path has passed the live smoke test.
- Authorization Code + PKCE S256, no implicit flow, no password grant, exact redirect URI allowlist.
- Echo the requested `resource` through authorization and token exchange and ensure the access token is valid for this MCP resource.
- Refresh tokens must be issued, rotated and revoked correctly; verify discovery advertises the needed offline/refresh support.
- Host the RFC 9728 protected-resource metadata at the Edge Function and return the expected `WWW-Authenticate` challenge on unauthenticated requests.
- A consent screen must identify the OAuth client, show the scopes/data/actions being requested, permit denial, and provide a way to revoke grants.
- Dynamic client registration is a risk boundary. The live authorization-server metadata snapshot did not include a `registration_endpoint`, so DCR is not currently confirmed as advertised. Check the Supabase OAuth Server dashboard setting and metadata after configuration. PR #103's proposed Custom Access Token Hook has been removed from the consolidated candidate: Supabase's hook event does not include the resource parameter for the current token request, so a client-level binding cannot prove the resource on every refresh. Supabase Auth upstream RFC 8707 PR #2894 remains open and proposes native session-level resource binding. Do not advertise ChatGPT login until the deployed issuer binds the exact resource into the token audience on code exchange and refresh and rejects a mismatched resource.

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
- The Supabase management API reports an ACTIVE `mcp` Edge Function, version 3. The live smoke workflow confirmed CORS preflight, RFC 9728 protected-resource metadata, OAuth discovery, `initialize`, `tools/list` with top-level ChatGPT security schemes, and an anonymous tool challenge. This validates the read-only protocol path; it does not prove client registration or the complete ChatGPT OAuth round trip.
- No live access token was issued or inspected during this audit. A published ES256 JWKS key is evidence of a verifier key, not end-to-end proof of token issuer/audience behavior.

The current status is **“MCP v3 read-only transport is live and smoke-tested; DCR/client registration is not enabled; consent UI is not yet deployed; full ChatGPT authorization, token exchange, refresh and revocation remain untested.”** No OAuth settings, JWT signing keys or secrets were changed.

## Live Production state — verified 3 November 2026 (MCP v3)

Supabase reports the `mcp` Edge Function ACTIVE, version 3, with gateway `verify_jwt=false`. The endpoint returns successful CORS preflight and Streamable HTTP/SSE responses. The live tools list contains exactly four read-only tools; every descriptor contains top-level OAuth `securitySchemes` for `openid` and `offline_access`, and annotations state `readOnlyHint=true`, `destructiveHint=false`. Anonymous data-tool calls return `mcp/www_authenticate` and no data. The repeatable live smoke workflow [#41681035264](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/41681035264) passes.

OAuth discovery still has no `registration_endpoint` and advertises both `S256` and `plain`. DCR has not been enabled. No ChatGPT authorization-code round trip has been completed. The four live tools do not create booking requests, reservations or payments.

Fresh read-only Production aggregates: 90 venues; 89 published/non-deleted; zero published+verified+owned; zero active-host-eligible listings; zero non-deleted bookings; two non-deleted leads; 12 public profiles; one distinct non-null Supabase UID; 11 profile ID/UID mismatches.

## Current blockers — must be resolved first

1. **Identity crosswalk (#23):** live user profile mappings are ambiguous. Do not enable MCP writes until per-user mapping is unique, reviewed and tested.
2. **Production recovery (#87):** the Supabase Free project does not provide the claimed daily PITR capability. External encrypted DB + asset backups and a successful isolated restore are prerequisites to any schema change.
3. **Grants and migration history (#26):** Production is still at migration 0007; reconcile all source migrations and effective grants/RLS before adding an RPC or function.
4. **Stay date integrity (#86):** date-range overlap is not yet consistent across all app, AI, and database paths.
5. **Durable notifications (#28):** an inquiry must not appear complete to a guest while host delivery silently fails.
6. **Verified inventory (#42):** the public catalogue currently has no verified, host-owned bookable listings. The MCP must return an honest empty result until onboarding produces real, approved inventory.
7. **OAuth integration:** Production OAuth discovery, an ES256 JWKS key, protected-resource metadata and a reachable MCP endpoint are present. Discovery does not currently advertise DCR or CIMD; plain PKCE is also advertised alongside S256. PR #99 contains the consent and Connected Applications routes but is not yet merged/deployed. No ChatGPT authorization-code, token, refresh or revocation round-trip has been completed.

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


## MCP v3 live protocol evidence — 3 November 2026

- Deployed Supabase Edge Function: `mcp`, ACTIVE v3, `verify_jwt=false`.
- Exact URL: `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`.
- Read-only smoke workflow: [#41681035264](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/41681035264) — passed.
- Verified CORS preflight, protected-resource metadata, Supabase OAuth discovery, MCP initialize (protocol 2025-11-25), exact four-tool list, top-level ChatGPT OAuth schemes and required scopes, explicit read-only annotations, and anonymous denial via `mcp/www_authenticate`.
- The smoke intentionally uses no user token and performs no user-data read or write.
- Discovery still lacks DCR `registration_endpoint` and advertises `plain` as well as `S256`; DCR/client registration is a dashboard prerequisite.

## Repeatable live-smoke workflow

The production live smoke is implemented in `scripts/mcp_live_smoke.py`, invoked by `.github/workflows/mcp-live-smoke.yml`. It runs on main MCP changes, manual dispatch and every six hours. It tests protocol reachability and authorization fail-closed behavior only; it is not an authenticated booking E2E test.


## OAuth bearer data-plane isolation — critical release prerequisite (3 November 2026)

Supabase's current OAuth documentation states that OAuth access tokens have the same user-data access as regular session tokens, with the additional `client_id` claim. A verified MCP request is therefore not a boundary around the bearer: a client that holds the OAuth token can present it directly to other exposed Supabase APIs.

Read-only Production metadata checks found:
- `anon` and `authenticated` each have 84 direct privilege rows on 12 public tables (168 total).
- `bookings` and `leads` have authenticated party-SELECT policies but no column-level allowlist; row visibility includes full row columns.
- The `bookings` row schema includes guest/host email and phone, host UPI, UTR, amounts, special requests and guest ID-document URL. `leads` includes guest email/phone/message and host quote information.
- The web app's business-data path is server-mediated (Drizzle/API routes/actions); the browser Supabase client is Auth-only. Production has no Realtime-enable environment variable.
- The current Storage schema has RLS enabled on its tables but no policies were returned, and has zero buckets. Realtime messages has RLS enabled and no policies; the subscription table does not have RLS. Do not infer these platform schemas are a permanently safe future boundary.

PR #103 moves `get_my_inquiries` to a server-only admin query after verifying the user with Supabase Auth, filters by the exact verified user ID, and maps only an explicit fixed field allowlist. It adds migration 0010 to remove all direct grants from `PUBLIC`, `anon` and `authenticated` on public tables, columns, sequences and functions; add restrictive deny policies; and remove future postgres-owned grants. It tests table/column/view/sequence/function/default ACL revocation and verifies server-role privileges remain.

**PR #103 is source-only. Do not apply it to Production yet.** Production migration history ends at 0007, so 0008, 0009 and 0010 require ordered staging and a successful restore proof. Issue #87's external backups and isolated restore are mandatory before DDL. The Supabase Data API "Automatically expose new tables" setting must also be disabled/verified because platform-owned `supabase_admin` default ACLs are outside the migration's control. Any future Storage bucket or Realtime usage needs explicit OAuth `client_id` deny/allow policies and isolated tests before enablement.


## 4 November 2026 OAuth binding update

**4 November security correction:** the proposed project-level Custom Access Token Hook was removed. It cannot observe the resource value of the current form-encoded token request and therefore cannot safely enforce session-bound resource binding on refresh. Upstream Supabase Auth RFC 8707 PR #2894 remains open. Keep the MCP exact-resource audience verifier fail-closed; do not add a weaker client-ID hook to make login appear to work.


## Revocation semantics

Supabase grant revocation removes the grant's active sessions and refresh tokens. A previously issued signed JWT access token may continue working until its exp unless the resource server performs an explicit session/grant check. Citiviser MCP currently validates the JWT and exact resource audience but does not introspect the OAuth grant on every request; do not describe revocation as instantaneous for already-issued access tokens.
