**Current release status (20 December 2026):** Citiviser Production (`ckdcdelruphylesnmwjv`, Seoul, PostgreSQL 17.6) is `ACTIVE_HEALTHY`. Migration 0018 (`mcp_project_bound_oauth_resource_audience`, applied `20261219141934`) is in Production history; the repository carries 20 migrations (0000–0019) and the Drizzle ledger has 19 rows with 19 distinct hashes. `main` is `02222d3`; PRs #131, #132 and #133 are merged; the CI and MCP Edge workflows passed on that commit and the Vercel Production deployment is READY. The live MCP endpoint answers `initialize` with protocol `2025-11-25`, lists 21 tools and denies all 21 anonymous tool calls (0 failures, 3 discovery warnings). The Edge Function version number is not readable through the connected tools; the MCP README records v16. The former Staging project (`rbvwlvvnznndtrmlrxeb`) is paused (`INACTIVE`) and is not a current test target.

**ChatGPT is not connected yet.** A manual confidential OAuth client is registered and active (`client_secret_basic`, authorization code + refresh, callback `https://chatgpt.com/connector/oauth/6jEESmnicvLs`, created 20 December 2026). Its resource-client allowlist row exists but is `enabled=false`, and `auth.oauth_consents` is empty. The MCP README records the owner's statements that the Custom Access Token Hook is enabled and `MCP_ALLOWED_OAUTH_CLIENT_IDS` is set; neither the Auth dashboard toggle nor the secret value can be read through the connected tools. Keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false. No authenticated OAuth authorization-code/PKCE, UserInfo, refresh, revocation, consent decision or authenticated MCP call has been completed.

**Consent routes:** `https://citiviser.vercel.app/oauth/consent` and `/settings/connections` return HTTP 200 (checked 20 December 2026). The Vercel gate `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` is `false`, so the consent UI stays closed until the gates below pass.

**Production data readiness:** 13 application profiles, 0 venues, 0 leads, 0 bookings, 9 notifications and 122 blogs at the latest aggregate query. All 15 public tables have RLS. There are no representative host-owned listing or booking records for end-to-end booking acceptance. Do not fabricate live business rows or bypass canonical profile/verified-host checks.

**Merged PRs:** [#131](https://github.com/Abhijeetjain4075/Citiviser/pull/131), [#132](https://github.com/Abhijeetjain4075/Citiviser/pull/132) and [#133](https://github.com/Abhijeetjain4075/Citiviser/pull/133) are merged into `main`. #133 fixed the Production smoke job by adding a checkout step before `scripts/mcp_live_smoke.py`.

**Backup and OAuth gates:** No encrypted off-site Production backup or successful isolated restore has been evidenced. The reviewed client and exact callback URI now exist. Keep the resource-client allowlist row disabled, the consent approval flag off and the generic-audience fallback off until backup/restore, an initial/refresh-token and revocation test, and authenticated guest/host acceptance pass.

**ChatGPT availability:** The connected account is Free and the client is Android. OpenAI's current documentation restricts custom remote MCP server connections/full MCP support to Business and Enterprise/Edu workspaces on ChatGPT web. The native custom MCP connection cannot be completed from the current Free/Android account.


The remainder of this RFC contains original design requirements and historical implementation notes. Where it conflicts with the current status block above or the deployment runbook, the current deployment evidence and runbook take precedence.
**Tracking:** [GitHub issue #92](https://github.com/Abhijeetjain4075/Citiviser/issues/92)  
**Target endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` (Production serves the 21-tool release with OAuth client allowlist and exact audience gates; the consent routes are live, but authenticated ChatGPT use stays blocked because the client allowlist row is disabled and no authenticated token test has run)

## Product contract

Citiviser MCP lets a user connect Citiviser to an MCP-compatible assistant, discover host-owned public event venues and stays, inspect listing details, check a database availability snapshot, submit a booking/quote request, and track that request.

A successful `create_inquiry` is **not a reservation or payment**. The existing business workflow remains:

1. Guest sends a date-and-requirements inquiry.
2. Host reviews the request and sends a quote.
3. Guest reviews the amount, inclusions, expiry and terms.
4. Guest pays the host directly using UPI.
5. Guest submits the UTR on Citiviser.
6. Host verifies the transfer against the host's bank statement and confirms the booking.

The current candidate supports inquiry creation, request-only venue-claim submission, quote submission, guest UTR submission, eligible cancellation and host confirmation/rejection after manual bank-statement review. It never initiates, holds, transfers or independently verifies money, and it does not perform automated refunds. The Production MCP server registers all 21 tools, but ChatGPT has not completed OAuth authorization and no authenticated operation has been executed.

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
| `create_inquiry` | OAuth required | Creates inquiry | Identity from token + unique reviewed profile mapping; transactional, idempotent, rate-limited; returns request ID/status and an absolute Citiviser URL |
| `get_my_inquiries` | OAuth required | Read only | Only requests belonging to the authenticated user; minimum fields |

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


## Release candidate — 17 December 2026

Branch `feat/chatgpt-mcp-guest-host-2026-12-17` contains the current guest/host ChatGPT MCP candidate:

- **21 tools:** `search_venues`, `get_venue_details`, `get_venue_media`, `get_guest_payment_instructions`, `check_availability`, `get_my_inquiries`, `create_inquiry`, `get_my_bookings`, `submit_utr`, `cancel_booking`, `get_my_preferences`, `update_my_preferences`, `get_my_notifications`, `mark_notifications_read`, `get_host_inquiries`, `submit_quote`, `get_host_bookings`, `confirm_booking`, `reject_utr`, `get_host_listings`, and `request_venue_claim`. The claim tool only creates a legal-owner request against an eligible unclaimed listing; it never changes owner UID, host role, verification or publication. The media tool returns only bounded, signature-checked Cloudinary images; the payment-instructions tool returns a host-supplied UPI VPA only to the owning guest for a live quoted inquiry and does not execute or verify payment.
- **OAuth hardening:** protected tools require an allowlisted OAuth `client_id` from the `MCP_ALLOWED_OAUTH_CLIENT_IDS` JSON secret and, by default, an exact MCP resource audience. Both fail closed. A temporary opt-in (`MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE=true`) exists only for observed `aud=authenticated` Supabase tokens; it still requires the allowlist and issuer check.
- **Identity and rate limits:** every account action resolves exactly one active `public.users` row with `id = supabase_uid = auth user id`; every protected tool uses atomic dual-bucket rate limiting with hashed keys and fails closed when the limiter is unavailable.
- **Database actions:** migration `0012_mcp_rate_limit_and_actions.sql` adds service-role-only, `SECURITY INVOKER`, empty-`search_path` RPCs for all guest/host mutations. They preserve venue -> lead -> booking lock order, UTR replay blocking, 48-hour quote expiry, 20% advance calculation, refund policy calculation, audit rows, and in-app notifications.
- **OAuth UI:** `/oauth/consent`, `/settings/connections`, `lib/oauthConsent.ts`, and `ConnectionBanner` are included from the reviewed OAuth branch; `lib/oauthConsent.test.ts` passes 31 tests.

Observed checks in the source workspace:

- Deno (2.9.9) format, lint, `check --frozen`, and tests: 38 passed, 0 failed.
- Vitest for the new migration and OAuth consent logic: 37 passed, 0 failed.
- Next.js `npm run type-check`: exit 0.
- PGlite execution of migrations `0000`–`0009` + `0012` (skipping Supabase-specific `0010`/`0011` verification blocks): migration applied; inquiry -> quote -> UTR -> confirm -> cancel, UTR rejection/replay block, preferences, and rate limits passed.

Not yet true: no Production migration, deployment, secret, OAuth dashboard, or Vercel change was made; no real ChatGPT OAuth flow or authenticated live call was run. Production blockers remain identity crosswalk, backup/restore, migration history reconciliation, verified inventory, Stay integrity, durable notifications, and OAuth client/consent deployment. Use `docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md` for the external steps.


## 17 December 2026 hardening addendum

The branch now contains 20 MCP tools. In addition to the original 18, get_venue_media can return up to three validated Cloudinary image payloads, and get_guest_payment_instructions returns a UPI VPA only to the guest who owns a live, quoted and unexpired inquiry. UPI transfers remain direct-to-host and outside Citiviser's payment custody. Guests are instructed to verify the payee in their UPI application; submitting a UTR is not payment verification.

Migration 0013_mcp_numeric_auth_and_lock_order.sql introduces a strict bounded parser for legacy text amounts, repairs the text-to-numeric operations in UTR submission and cancellation, enforces verified-host status inside quote/confirm/reject RPCs, and orders booking locks as venue → lead → booking. It uses exact-text fail-closed patches. It was applied to Production on 18 December 2026 after restoring the baseline 0012 function bodies it patches and replaying it in PGlite. Migration 0015_mcp_inquiry_verified_gate.sql adds the verified-listing gate to `mcp_create_inquiry` and is also applied.


## Venue claims through MCP — request only

The 21st tool, `request_venue_claim`, mirrors only the claimant-submission half of the existing website workflow. It requires a canonical, active account, a currently confirmed Supabase Auth email, an explicit legal-owner declaration, and an eligible ownerless `unclaimed` or legacy `published` listing. It blocks active bookings, active inquiries/quotes, and duplicate pending claims. The function writes an append-only `moderation_logs` request and `audit_log` entry. It does not change `venues.owner_uid`, `users.role`, `users.is_host`, `venues.verified`, or `venues.status`. An administrator must independently review evidence and create a separate review decision before any ownership change; a separate publication review still follows approval. Delegated/property-manager claims are not supported by this route.


## 18 December 2026 production deployment update

- Production Edge Function `mcp` version 14 is ACTIVE with 21 tools; staging Edge Function v2 is ACTIVE with the project-bound resource resolver. Both use `verify_jwt=false` and the import map is enabled.
- Production migrations 0013–0017 are applied and its Drizzle ledger is reconciled through 0017 (18 unique verified entries). Migration 0018 is applied only to Free staging. All MCP/helper RPCs remain `SECURITY INVOKER`, fixed empty `search_path`, and service-role-only; the OAuth hook is separately restricted to `supabase_auth_admin`.
- Live read-only smoke: 0 failures; warnings only for missing DCR, missing CIMD, and plain PKCE advertised alongside S256.
- Preview deployment of commit `858cd20` serves `/oauth/consent` and `/settings/connections` (HTTP 200); the main Production app still returns 404 for both.
- Still required before ChatGPT can connect: reviewed OAuth client/DCR, `MCP_ALLOWED_OAUTH_CLIENT_IDS`, Production app deployment of the consent routes, canonical `site_url`, identity crosswalk and inventory fixes, approval flag enablement after tests, and authenticated guest/host acceptance.


**Current staging OAuth blockers:** OAuth Server is disabled in the Free staging project (metadata HTTP 404). Vercel Preview deployments are SSO-protected, and the latest branch commit has no new Vercel build because the Free daily deployment API quota was reached. Production consent approval remains off and no client ID is allowlisted. See the current runbook addenda before attempting an OAuth test.


**ChatGPT client compatibility:** OpenAI's current help documentation states that custom remote MCP connections are supported for Business and Enterprise/Edu workspaces on ChatGPT web; Free and mobile are not included. The current account is Free and being used on Android, so the custom ChatGPT connector cannot be the immediate acceptance client. Validate server behavior independently and perform ChatGPT-specific connection/approval acceptance only from an eligible workspace on web. This does not prevent the MCP server from being production-capable for other compatible clients.
