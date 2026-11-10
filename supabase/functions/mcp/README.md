# Citiviser MCP Edge Function

This is the first **read-only** MCP release for ChatGPT and other compatible clients. Supabase Production currently reports an ACTIVE mcp Edge Function (version 2). The live function is reachable, but it is not yet the hardened release candidate described by PR #101.

## Endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Live endpoint: read-only HTTP smoke tests on 3 November 2026 returned HTTP 200 for initialize and tools/list. This is transport reachability only; it does not mean ChatGPT OAuth linking or booking is ready.

## Tools

- `search_venues`: published, admin-verified, active-host-owned event venues and stays; strict public projection only.
- `get_venue_details`: public details for a published, verified listing whose owner is still an active host.
- `check_availability`: date-level aggregate snapshot for event venues only. Stays are explicitly unsupported until canonical check-in/check-out overlap rules are deployed and tested.
- `get_my_inquiries`: current user's own inquiries via their OAuth-scoped Supabase client and RLS.

All four tools require OAuth. No write-capable booking action exists in this stage. The MCP server does not create an inquiry, quote, reservation, or payment. It cannot submit/verify a UTR or confirm, cancel, or refund a booking.

An availability result describes only an active booking-row snapshot. It is not a calendar lock, slot guarantee, quote, payment confirmation, or host confirmation. Pending inquiries may still conflict.

## Authentication and ChatGPT compatibility

- `withOAuthProtectedResource()` is the first and only pipeline middleware. It publishes protected-resource metadata at `{MCP endpoint}/oauth-protected-resource`; the live endpoint was verified to return the `resource` URL and Supabase Auth authorization-server URL.
- The deployed version 2 currently calls createSupabaseContext with auth=user. PR #101 hardens the release candidate to validate the exact Supabase Auth issuer, aud=authenticated, and a bounded OAuth client_id claim. A normal Citiviser website session must not be accepted as an MCP OAuth grant. tools/list remains discoverable before linking; data tools fail closed with the MCP mcp/www_authenticate challenge when OAuth is missing or invalid.
- The official MCP SDK v2.4.0 accepts tool metadata through _meta but does not expose OpenAI securitySchemes as a typed registerTool option. The deployed live tools/list currently exposes schemes only in _meta; a 3 November 2026 smoke test found all four top-level securitySchemes fields missing. PR #101 adds a bounded JSON/SSE adapter that mirrors schemes into the top-level tool descriptor.
- `get_my_inquiries` uses only `context.supabase` (RLS-scoped) and the Auth user's ID. It does not query as admin.
- Production denies direct browser-role SELECT on venue records. Only after verifying the user's token does the Edge Function use the server-only `supabaseAdmin` client for three narrow reads: public listing projection, active-host profile eligibility, and date-level booking aggregate. The client credential is never returned to the model or accepted as an argument.
- Catalog results require `status='published'`, `verified=true`, `deleted_at IS NULL`, a non-null owner, and a matching active host profile (`role='host'`, `is_host=true`, not soft-deleted). Owner IDs, host contacts, UPI, and evidence URLs are never returned.
- The live Edge Function has verify_jwt=false, so the function itself must authenticate every protected operation. This is not a safe anonymous data mode. PR #101 adds explicit issuer, audience and OAuth client identity validation before any data tool reaches a database client. The deployed v2 source does not yet include that strict OAuth client check.
- PR #101 adds an outer OPTIONS handler, non-credentialed CORS headers, and exposure of WWW-Authenticate, MCP-Session-Id and MCP-Protocol-Version. The live endpoint currently returns HTTP 405 for OPTIONS and no CORS headers.

## Local verification

From this directory run:

```sh
deno task fmt:check
deno task lint
deno task check
deno task test
```

CI uses Deno 2.9.8, a committed frozen lockfile, formatting, lint, type checks, and unit tests including the ChatGPT JSON/SSE metadata adapter. This still does not replace MCP Inspector, real OAuth, or ChatGPT end-to-end testing.

## Production blockers

1. Supabase Production discovery advertises Authorization Code + refresh tokens and offline_access, but currently advertises neither registration_endpoint nor client_id_metadata_document_supported; it advertises both S256 and plain PKCE. PR #99 adds /oauth/consent and /settings/connections to the app review branch, but those routes are not yet part of deployed Production main. The Supabase OAuth authorization path and a ChatGPT-compatible client-registration method must be explicitly configured and verified.
2. Issue #23 identity crosswalk is ambiguous (12 profiles, one distinct Supabase UID, one duplicate group, 11 mismatches). Do not enable any write action until it is reconciled with a reviewed one-to-one mapping.
3. Issue #26/#87: reconcile migration 0007 vs source history, effective grants and constraints; create encrypted off-site DB + Cloudinary asset backup and prove an isolated restore first.
4. Issue #28: durable inquiry notification/outbox semantics must be implemented before a booking-request action is offered.
5. Issue #42: a fresh read-only Production aggregate on 3 November 2026 found 90 venues, 89 published/non-deleted, zero published+verified+owned, and zero listings whose owner is an active host. Search therefore returns an honest empty array.
6. Issue #86: Stay date-range overlap and lock order must be canonical across website, AI, database and MCP.
7. MCP read/write rate limits, idempotency, audit events, request body limits, timeouts, logging redaction, alerts, SLOs, rollback and consent/revocation must be tested before production.

No Production Auth settings, OAuth registration, secrets, Edge Function deployment, DB schema, grants, RLS, customer records, Storage or Vercel deployment was changed during this hardening pass.


## Live Production smoke-test record — 3 November 2026

The Supabase Edge Function management API reports mcp ACTIVE, version 2, with verify_jwt=false. Read-only HTTP tests confirmed:

- POST initialize: HTTP 200, Streamable HTTP SSE, server name citiviser, version 0.1.0.
- POST tools/list: HTTP 200; exactly four tools are listed: search_venues, get_venue_details, check_availability, get_my_inquiries.
- Each tool currently has OAuth schemes only inside _meta; a 3 November smoke test found no top-level securitySchemes on any tool.
- Anonymous search_venues call: the tool returns the expected mcp/www_authenticate challenge and no data.
- OPTIONS preflight: HTTP 405; no CORS headers are returned.
- Protected-resource metadata is reachable and points to the project Auth server.
- OAuth discovery advertises authorization_code, refresh_token, offline_access, S256 and plain; it does not advertise a DCR registration_endpoint or client_id_metadata_document_supported.
- The live deployed source was inspected through the Supabase management API. It does not yet contain PR #101's strict issuer/audience/OAuth-client gate, outer CORS preflight handler, streaming-size fixes, top-level tool-scheme adapter, or active-booking-status correction.

The current Production tool list is read-only. It does not create booking requests, reservations or payments. The active deployed availability implementation also counts completed as blocking; PR #101 corrects this to match the active database status contract. Do not advertise the live endpoint as ChatGPT-ready until the hardened PR is merged, deployed, and re-tested.

Fresh Production aggregates: 90 venues; 89 published/non-deleted; zero published, verified and owner-associated; zero currently eligible host-owned listings; zero non-deleted bookings; two non-deleted leads; 12 profiles; one distinct non-null Supabase UID; 11 ID/UID mismatches. No personal identifiers or booking row details were queried for this check.

## OAuth consent / Connected Applications surfaces — 10 November 2026

Two account-security surfaces have been added in the isolated branch `feat/chatgpt-oauth-consent-surface-2026-11-10`:
- `/oauth/consent`: explicit user approval/deny UI for a Supabase Auth OAuth authorization request.
- `/settings/connections`: lists the signed-in user's OAuth grants and supports targeted revocation.
- `lib/oauthConsent.ts`: strict scope parsing, client-label normalization, HTTPS redirect validation, returned callback matching, grant projection and revocation helper.
- `components/Navbar.tsx`: authenticated user dropdown and mobile menu links to Connected Applications.

### Safety controls
- The current user is fetched from Supabase Auth and must equal the authorization subject both before and after the consent operation.
- Client-provided application names are labelled unverified; the registered redirect destination is displayed.
- Only `openid`, `offline_access`, and optional `email`/`profile` scopes are approved. The issuer advertises `phone`, but the integration does not need it; it is explicitly rejected.
- Approval checks a safe HTTPS registered redirect, and the redirect returned from Supabase must match the registered origin/path. Unknown/malformed scopes block approval.
- The connected-app list is scoped to the current authenticated user. Revocation captures and verifies the current access token for the exact user and calls the documented authenticated grant-delete endpoint; no service-role key or token is rendered.
- The UI warns that revoked refresh tokens/sessions are removed but a previously issued JWT may remain valid until expiration.
- The consent route is protected by a **server-side default-off gate**. `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` must be exactly `true` before the page even fetches authorization details. The env example is commented/default-off. With the flag absent, the user receives a pause page and no auth detail/decision request is sent.

### Why approval remains disabled
Supabase OAuth tokens are ordinary signed-in user tokens carrying a `client_id`; OIDC scopes do not themselves restrict the data-plane permissions. Production migration 0010 is not yet applied, and native resource-bound token issuance / S256-only registration have not been verified. The UI cannot safely bypass those requirements. Keep `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` unset/false until the database grants are locked down, exact MCP audience is enforced on code exchange and refresh, and the client registration/PKCE flow passes a full round trip.

This branch adds only app UI, helper code, tests, navigation and documentation. It does not enable the Supabase OAuth provider, configure its authorization path, register DCR/CIMD clients, create grants, change secrets, modify the Edge Function, apply migrations, or expose booking write tools.
