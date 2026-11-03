# Citiviser MCP for ChatGPT — implementation RFC

**Status:** Architecture approved for engineering work; not deployed; booking tools are blocked pending identity, data-recovery and transaction prerequisites.  
**Tracking:** [GitHub issue #92](https://github.com/Abhijeetjain4075/Citiviser/issues/92)  
**Target endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` (reserved design only; does not exist yet)

## Product contract

Citiviser MCP lets a user connect Citiviser to an MCP-compatible assistant, discover host-owned public event venues and stays, inspect listing details, check a database availability snapshot, submit a booking/quote request, and track that request.

A successful `create_booking_request` is **not a reservation or payment**. The existing business workflow remains:

1. Guest sends a date-and-requirements inquiry.
2. Host reviews the request and sends a quote.
3. Guest reviews the amount, inclusions, expiry and terms.
4. Guest pays the host directly using UPI.
5. Guest submits the UTR on Citiviser.
6. Host verifies the transfer against the host's bank statement and confirms the booking.

The first MCP release must not accept UTRs, initiate or claim to verify a payment, confirm/cancel/refund a booking, or imply that availability is guaranteed by the host.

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
- The live JWKS endpoint currently publishes an ES256/P-256 verification key. This is encouraging but is not yet proof that the exact access tokens issued to MCP clients use that key. Complete a real authorization-code flow, inspect the access-token header/claims, verify issuer/resource/audience/expiry/scope, and test rotation before accepting tokens. The authenticated MCP helper requires asymmetric signing and rejects HS256.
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
- Supabase currently reports no deployed Edge Functions. A request to the planned `/functions/v1/mcp` endpoint returned `NOT_FOUND`, confirming that no Citiviser MCP endpoint is live today.
- No live access token was issued or inspected during this audit. A published ES256 JWKS key is evidence of a verifier key, not end-to-end proof of token issuer/audience behavior.

This changes the OAuth status from “authorization server not observed” to **“OAuth discovery present; MCP OAuth integration incomplete and unverified.”** No OAuth settings, JWT signing keys or secrets were changed.

## Current blockers — must be resolved first

1. **Identity crosswalk (#23):** live user profile mappings are ambiguous. Do not enable MCP writes until per-user mapping is unique, reviewed and tested.
2. **Production recovery (#87):** the Supabase Free project does not provide the claimed daily PITR capability. External encrypted DB + asset backups and a successful isolated restore are prerequisites to any schema change.
3. **Grants and migration history (#26):** Production is still at migration 0007; reconcile all source migrations and effective grants/RLS before adding an RPC or function.
4. **Stay date integrity (#86):** date-range overlap is not yet consistent across all app, AI, and database paths.
5. **Durable notifications (#28):** an inquiry must not appear complete to a guest while host delivery silently fails.
6. **Verified inventory (#42):** the public catalogue currently has no verified, host-owned bookable listings. The MCP must return an honest empty result until onboarding produces real, approved inventory.
7. **OAuth integration:** Production OAuth discovery and an ES256 JWKS key are present, but the MCP endpoint does not exist, the live metadata does not advertise DCR, the protected-resource metadata is not deployed, and no complete authorization/token/refresh/revocation flow or resource-audience check has been tested.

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
- uses `createSupabaseContext` after the protected-resource middleware so discovery/tool listing can occur before linking, then returns a per-tool `mcp/www_authenticate` error result if the user is unauthenticated;
- retains the HTTP RFC 9728 metadata document and `WWW-Authenticate` behavior from `withOAuthProtectedResource()`.

The transformer has dedicated tests for JSON and SSE payloads, malformed frames, and leaving unrelated tool-call responses unchanged. These tests do not substitute for MCP Inspector or a live ChatGPT linking test.


## Consent and grant-management implementation — PR #99

The engineering branch now adds:

- `/oauth/consent`: signed-in user verification, OAuth authorization request details, visible client/redirect/scopes, explicit Approve/Deny, and redirect handling via the Supabase Auth result.
- Login continuity: Google sign-in and email-link sign-in preserve the original `authorization_id` and return to the consent screen.
- Scope allowlist: only the read-only MCP scope set `openid offline_access` is approvable. Missing, malformed, or additional scopes fail closed.
- `/settings/connections`: uses `getUserGrants()` to display current-user grants and `revokeGrant(client_id)` to invalidate a selected app's sessions and refresh tokens, with explicit confirmation.
- Unit tests for scope parsing, unsupported/malformed scopes, and safe HTTPS/localhost redirect validation.
- Account-menu links to the connected-applications page on mobile and desktop.

These are application code changes, not proof of a working ChatGPT connection. The PR must pass full CI and be merged/deployed before use. Supabase Production must then be configured with the authorization path `/oauth/consent` and one supported client-registration mechanism. The observed Production metadata has no `registration_endpoint` and no `client_id_metadata_document_supported`; the dashboard's registration configuration has not been changed. No actual ChatGPT client authorization, token issuance, refresh, or revoke test has been run.

The app's read-only MCP tool list still does not create a booking request. Booking-write release is separately blocked by identity mapping, transaction/idempotency, notification, backup/restore, verified inventory and Stay date-range requirements.


## OAuth consent and grant-management review update — 3 November 2026

- Scope approval remains fail-closed: malformed, unsupported, oversized and partial scope requests cannot be approved.
- The original registered `redirect_uri` is validated before the Approve call. The returned `redirect_url` is validated again before browser navigation. Deny remains available when the callback is unsafe.
- Approve and Deny pass `skipBrowserRedirect: true` to the pinned Supabase Auth SDK.
- The pinned `@supabase/auth-js 2.118.0` `revokeGrant({clientId})` implementation reads the current session internally. To eliminate a cross-tab account-switch race, the connections page now captures and verifies the confirming user's access token and sends the documented `DELETE /auth/v1/user/oauth/grants?client_id=...` request using that immutable bearer token.
- Revoke confirmation is tied to user ID, client ID and an opaque auth-session generation key. A successful revoke followed by a failed session refresh is reported as a stale/uncertain UI state rather than silently continuing to display a connected grant.
- Unit tests cover safe callback policy and exact revocation route, method, API key, captured bearer token, insecure URL rejection and Auth error handling.
