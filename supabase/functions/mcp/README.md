# Citiviser MCP Edge Function

This is the first **read-only** MCP release for ChatGPT and other compatible clients. The Supabase Production project now reports an ACTIVE `mcp` Edge Function (version 1). The source compatibility fix in PR #97 is not yet deployed.

## Endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Reserved endpoint only: the Supabase project currently has no deployed Edge Functions, so this URL is not live yet.

## Tools

- `search_venues`: published, admin-verified, active-host-owned event venues and stays; strict public projection only.
- `get_venue_details`: public details for a published, verified listing whose owner is still an active host.
- `check_availability`: date-level aggregate snapshot for event venues only. Stays are explicitly unsupported until canonical check-in/check-out overlap rules are deployed and tested.
- `get_my_inquiries`: current user's own inquiries via their OAuth-scoped Supabase client and RLS.

All four tools require OAuth. No write-capable booking action exists in this stage. The MCP server does not create an inquiry, quote, reservation, or payment. It cannot submit/verify a UTR or confirm, cancel, or refund a booking.

An availability result describes only an active booking-row snapshot. It is not a calendar lock, slot guarantee, quote, payment confirmation, or host confirmation. Pending inquiries may still conflict.

## Authentication and ChatGPT compatibility

- `withOAuthProtectedResource()` is the first and only pipeline middleware. It publishes protected-resource metadata at `{MCP endpoint}/oauth-protected-resource`; the live endpoint was verified to return the `resource` URL and Supabase Auth authorization-server URL.
- `createSupabaseContext(request, { auth: "user" })` verifies each request. `tools/list` remains discoverable before account linking; each data tool fails closed and emits ChatGPT's tool-level `_meta["mcp/www_authenticate"]` challenge when the user token is missing or invalid.
- The official MCP SDK v2.4.0 currently accepts arbitrary tool metadata in `_meta` but does not expose OpenAI's `securitySchemes` extension as a typed `registerTool` option. Each tool declares `_meta.securitySchemes`; `protocol.ts` mirrors that exact value into the top-level tool descriptor in `tools/list` responses for ChatGPT. The adapter only touches `tools/list` JSON/SSE payloads and leaves other MCP responses unchanged.
- `get_my_inquiries` uses only `context.supabase` (RLS-scoped) and the Auth user's ID. It does not query as admin.
- Production denies direct browser-role SELECT on venue records. Only after verifying the user's token does the Edge Function use the server-only `supabaseAdmin` client for three narrow reads: public listing projection, active-host profile eligibility, and date-level booking aggregate. The client credential is never returned to the model or accepted as an argument.
- Catalog results require `status='published'`, `verified=true`, `deleted_at IS NULL`, a non-null owner, and a matching active host profile (`role='host'`, `is_host=true`, not soft-deleted). Owner IDs, host contacts, UPI, and evidence URLs are never returned.
- The `verify_jwt = false` Edge gateway setting is required for unauthenticated protected-resource discovery. It is not an anonymous data mode: application OAuth verification happens in `createSupabaseContext` and each tool checks it before touching data.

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

1. Supabase Production authorization-server discovery currently advertises refresh tokens and `offline_access`, but the observed metadata has no `registration_endpoint` and no `client_id_metadata_document_supported` flag. A supported client-registration method (DCR, CIMD, or a tested pre-registered ChatGPT client) and an explicit consent/revocation flow must be configured before ChatGPT can link. PR #99 adds `/oauth/consent` and `/settings/connections` on its review branch; those routes are not yet part of deployed Production main until the PR is merged and deployed. There is no separate `/api/oauth/decision` route; approval/denial is performed through Supabase Auth OAuth methods from the consent UI.
2. Issue #23 identity crosswalk is ambiguous (12 profiles, one distinct Supabase UID, one duplicate group, 11 mismatches). Do not enable any write action until it is reconciled with a reviewed one-to-one mapping.
3. Issue #26/#87: reconcile migration 0007 vs source history, effective grants and constraints; create encrypted off-site DB + Cloudinary asset backup and prove an isolated restore first.
4. Issue #28: durable inquiry notification/outbox semantics must be implemented before a booking-request action is offered.
5. Issue #42: no published venue currently has an owner/verified active host. Search therefore returns an honest empty array.
6. Issue #86: Stay date-range overlap and lock order must be canonical across website, AI, database and MCP.
7. MCP read/write rate limits, idempotency, audit events, request body limits, timeouts, logging redaction, alerts, SLOs, rollback and consent/revocation must be tested before production.

No Production Auth settings, OAuth registration, secrets, Edge Functions, DB schema, grants, RLS, customer records, Storage or Vercel deployments were changed.


## Consent and revocation UI — PR #99

The current engineering PR adds `/oauth/consent` and `/settings/connections`:
- The consent page preserves `authorization_id` through Google/email-link sign-in and requires a verified user session.
- It displays client, redirect destination and the exact requested scopes.
- It allows only `openid offline_access` for the current read-only MCP contract; unknown, malformed, missing or additional scopes cannot be approved.
- Approve and Deny are explicit; only the redirect URL returned by Supabase Auth is used.
- The Connected Applications page lists the signed-in user's OAuth grants and revokes a client grant using Supabase Auth. No token values are displayed.
- The account menu links to the Connected Applications page.

PR #99 is not yet merged. The Supabase Production authorization path is not yet set to `/oauth/consent`; DCR/CIMD is not advertised by the live metadata. No live ChatGPT OAuth round-trip is claimed.
