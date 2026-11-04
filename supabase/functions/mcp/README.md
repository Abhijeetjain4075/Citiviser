# Citiviser MCP Edge Function

This is the first **read-only** MCP release for ChatGPT and other compatible clients. Supabase Production reports an ACTIVE mcp Edge Function (version 3). Its transport, OAuth discovery metadata and four read-only tools passed the live production smoke test on 3 November 2026. OAuth client registration and a real ChatGPT authorization flow are still incomplete.

## Endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Live endpoint: read-only HTTP smoke tests on 3 November 2026 returned HTTP 200 for initialize and tools/list. This is transport reachability only; it does not mean ChatGPT OAuth linking or booking is ready.

## Tools

- `search_venues`: published, admin-verified, active-host-owned event venues and stays; strict public projection only. Each result includes `availabilitySupported`; event venues are true, stays are false until date-range overlap rules are live.
- `get_venue_details`: public details for a published, verified Venue or Stay listing whose owner is still an active host. Each result includes `availabilitySupported`; it is `false` for Stays because date-range availability is not implemented.
- `check_availability`: date-level aggregate snapshot for event venues only. Stays are explicitly unsupported until canonical check-in/check-out overlap rules are deployed and tested.
- `get_my_inquiries`: verifies the exact canonical identity relation `public.users.id = public.users.supabase_uid = auth.getUser().id`, with exactly one mapping across the full UID crosswalk including soft-deleted rows, before reading leads by the canonical profile ID. Missing, mismatched, deleted or duplicate mappings fail closed.

All four tools require OAuth. No write-capable booking action exists in this stage. The MCP server does not create an inquiry, quote, reservation, or payment. It cannot submit/verify a UTR or confirm, cancel, or refund a booking.

An availability result describes only an active booking-row snapshot. It is not a calendar lock, slot guarantee, quote, payment confirmation, or host confirmation. Pending inquiries may still conflict.

## Authentication and ChatGPT compatibility

- `withOAuthProtectedResource()` is the first and only pipeline middleware. It publishes protected-resource metadata at `{MCP endpoint}/oauth-protected-resource`; the live endpoint was verified to return the `resource` URL and Supabase Auth authorization-server URL.
- Production MCP v3 validates the Supabase Auth issuer and MCP OAuth client identity; the consolidated candidate requires the exact MCP resource URI in the signed token audience. The proposed PR #103 migration 0011 and project-level Custom Access Token Hook have been removed: the hook event does not include the current token request's resource parameter and therefore cannot prove resource binding across code exchange and refresh. Upstream Supabase Auth RFC 8707 PR #2894 proposes native session-level resource binding, audience insertion on code exchange and refresh, and form-encoded token request validation. Do not deploy an alternative client-ID-only hook. Until the deployed Auth service natively binds the exact resource, the release candidate intentionally rejects default `aud=authenticated` tokens. A normal Citiviser website session is not accepted as an MCP OAuth grant. `tools/list` remains discoverable before linking; data tools fail closed with the MCP `mcp/www_authenticate` challenge when OAuth is missing or invalid.
- The official MCP SDK v2.4.0 accepts tool metadata through `_meta` but does not expose OpenAI `securitySchemes` as a typed `registerTool` option. The deployed MCP v3 adapter mirrors each tool's OAuth `securitySchemes` into the top-level `tools/list` descriptor required by ChatGPT. The live smoke test verifies all four descriptors, scopes, and read-only annotations.
- `get_my_inquiries` verifies the access token with Supabase Auth, derives the caller ID from the verified Auth response, and then performs one fixed-column, caller-filtered read through the server-only admin client. The OAuth bearer must not query the public Data API directly; migration 0010 proposes removing `anon`/`authenticated` object privileges. This is not true in Production until that migration and the Data API exposure setting are applied and independently verified.
- Production denies direct browser-role SELECT on venue records. Only after verifying the user's token does the Edge Function use the server-only `supabaseAdmin` client for three narrow reads: public listing projection, active-host profile eligibility, and date-level booking aggregate. The client credential is never returned to the model or accepted as an argument.
- Catalog results require `status='published'`, `verified=true`, `deleted_at IS NULL`, a non-null owner, and a matching active host profile (`role='host'`, `is_host=true`, not soft-deleted). Owner IDs, host contacts, UPI, and evidence URLs are never returned.
- The live Edge Function has `verify_jwt=false`, so the function itself authenticates every protected operation. This is not an anonymous data mode. MCP v3 verifies issuer, audience and OAuth client identity before any data tool reaches a database client.
- MCP v3 answers `OPTIONS` preflight before OAuth middleware with non-credentialed CORS headers and exposes `WWW-Authenticate`, `MCP-Session-Id` and `MCP-Protocol-Version`. The live production smoke test verifies these headers.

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

1. Supabase Production discovery advertises Authorization Code + refresh tokens and `offline_access`, but does not advertise `registration_endpoint` or `client_id_metadata_document_supported`; it advertises both `S256` and `plain` PKCE. PR #99 contains `/oauth/consent` and `/settings/connections`, but those routes are not merged/deployed yet. The Supabase OAuth authorization path, DCR/client registration, and a complete ChatGPT-compatible authorization flow must be configured and verified.
2. Issue #23 identity crosswalk is ambiguous (12 profiles, one distinct Supabase UID, one duplicate group, 11 mismatches). Do not enable any write action until it is reconciled with a reviewed one-to-one mapping.
3. Issue #26/#87: reconcile migration 0007 vs source history, effective grants and constraints; create encrypted off-site DB + Cloudinary asset backup and prove an isolated restore first.
4. Issue #28: durable inquiry notification/outbox semantics must be implemented before a booking-request action is offered.
5. Issue #42: a fresh read-only Production aggregate on 3 November 2026 found 90 venues, 89 published/non-deleted, zero published+verified+owned, and zero listings whose owner is an active host. Search therefore returns an honest empty array.
6. Issue #86: Stay date-range overlap and lock order must be canonical across website, AI, database and MCP.
7. MCP read/write rate limits, idempotency, audit events, request body limits, timeouts, logging redaction, alerts, SLOs, rollback and consent/revocation must be tested before production.
8. OAuth access tokens are ordinary `authenticated` JWTs with a `client_id` claim, not MCP-only bearer tokens. The live database currently grants browser roles direct access to `bookings`, `leads` and other public objects. PR #103 adds migration 0010 to revoke all public-schema table/column/sequence/function privileges and install restrictive deny policies. Do not deploy it until backup/restore #87 is proven and the Data API schema exposure setting is reviewed.

No Production OAuth settings, DCR registration, database schema, grants, RLS, customer records or Storage objects were changed during the MCP v3 validation.


## Live Production verification — 3 November 2026 (MCP v3)

The Supabase management API reports the `mcp` Edge Function ACTIVE, version 3, with gateway `verify_jwt=false`. The production endpoint is:

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

The repeatable read-only live check is implemented in `scripts/mcp_live_smoke.py` and `.github/workflows/mcp-live-smoke.yml`. Workflow run [#41681035264](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/41681035264) passed against the live endpoint on the smoke-script head. It confirmed:

- CORS `OPTIONS` preflight: HTTP 204/200 success, ChatGPT origin permitted, POST and protocol request headers allowed, and auth/session/protocol response headers exposed.
- RFC 9728 protected-resource metadata: HTTP 200, exact MCP resource URL and Supabase Auth authorization server.
- Supabase OAuth discovery: issuer, authorization endpoint, token endpoint, JWKS URI, Authorization Code + refresh-token grants, `offline_access`, PKCE S256.
- MCP `initialize`: HTTP 200, server `citiviser`, protocol `2025-11-25`.
- MCP `tools/list`: exact four-tool set — `search_venues`, `get_venue_details`, `check_availability`, `get_my_inquiries`. Each has top-level OAuth `securitySchemes`, `openid` and `offline_access`, `readOnlyHint=true`, and `destructiveHint=false`.
- Anonymous `search_venues`: denied with the `mcp/www_authenticate` tool-level OAuth challenge and no data returned.

The smoke uses no user access token and does not read user rows, create bookings, make payments, or mutate data. The workflow emits two intentional warnings: Supabase discovery does **not** advertise `registration_endpoint` (DCR is not enabled), and the server also advertises `plain` alongside S256. Citiviser clients must use S256.

## Production blockers

1. Supabase DCR/client registration and complete authorization-code, consent, token, refresh and revocation flow remain unconfigured/unverified.
2. PR #99 contains the consent and Connected Applications pages, but is not merged/deployed; Vercel Hobby deployment rate limit currently blocks a new preview of its latest head.
3. Identity crosswalk #23 remains ambiguous (12 profiles, one distinct Supabase UID, 11 ID/UID mismatches). Do not enable write actions or email-only auto-linking.
4. Migration/grant integrity #26 remains open; Production migration ledger is at 0007. No production DDL until reconciliation, external backups and a successful isolated restore.
5. Backup/restore #87 remains unproven, including Cloudinary assets.
6. Stay date-range overlap/lock order #86 is not consistent across web, AI, database and MCP.
7. Durable inquiry notification/outbox #28 and malware-scanning/cleanup #27 remain incomplete.
8. Public catalogue #42 currently has zero eligible verified host-owned listings (90 rows; 89 published/non-deleted; zero eligible owners). Search must return an honest empty result.

MCP v3 is a **read-only protocol integration**, not a booking product. No write-capable tool exists. Do not advertise ChatGPT booking until the identity, inventory, recovery, transactional inquiry, idempotency, rate-limit, audit and end-to-end OAuth gates are completed.


## Distributed MCP rate limits

Every data tool uses an atomic PostgreSQL counter RPC before running its data query. The RPC increments two fixed-window buckets in one transaction:
- per verified Auth user + tool: `search_venues` 20/min, `get_venue_details` 40/min, `check_availability` 20/min, `get_my_inquiries` 10/min;
- per OAuth client + tool: 300/min, 600/min, 300/min and 150/min respectively.

The user and OAuth client identifiers are hashed with Web Crypto SHA-256 before persistence. Only fixed-size digests are stored in `public.rate_limits`; raw IDs and IP addresses are not. PostgreSQL upserts make each bucket update concurrency-safe across Edge Function instances. The RPC is SECURITY INVOKER, callable only by the trusted `service_role`, and the Edge Function fails closed if the RPC is unavailable or its response is malformed.

These are initial conservative defaults, not contractual availability guarantees. Re-tune them only from measured usage and error telemetry. MCP initialization and `tools/list` do not consume data-tool quotas.

## OAuth Data API isolation — 3 November 2026

A read-only Production SQL audit found 168 direct table privilege rows across `anon` and `authenticated` on 12 public tables (seven privilege types per role/table). In particular, `bookings` and `leads` have authenticated party-SELECT policies but no column allowlist. Their rows contain private guest/host contact, quote, payment and UTR fields. The MCP projection alone cannot constrain what the same OAuth bearer can query directly through PostgREST.

Supabase's current OAuth documentation confirms that OAuth access tokens have the same user-data access as regular session tokens, plus `client_id`. The intended least-privilege boundary is therefore both the fixed MCP tool projection and the Postgres/Data API grants/RLS boundary.

PR #103 adds:
- A fixed `toMcpInquiries` output projection and a server-only admin query filtered by the verified `auth.getUser()` subject; no caller-supplied UID is accepted.
- Migration `0010_revoke_unneeded_postgrest_privileges.sql`: RLS + a restrictive deny policy on every existing public table; explicit column ACL revocation; revoke table/view/sequence/function privileges from `PUBLIC`, `anon` and `authenticated`; remove `postgres` default client grants and global PUBLIC function EXECUTE; assert service_role access remains.
- A disposable PostgreSQL 17 contract fixture with deliberately broad table, column, view, sequence, function and default ACLs; the migration must pass twice and block future objects from re-inheriting browser-role privileges.

The migration is source-only and is not applied to Production. Production migration history still ends at 0007. Apply no schema change until issue #87's external encrypted database + asset backups and isolated restore proof are complete, migrations 0008–0010 are reconciled and reviewed, and the Data API "Automatically expose new tables" setting is disabled/verified. The Supabase-managed `supabase_admin` default ACL is platform-owned and is not changed by a project migration.

Additional exposed-schema checks: all current `storage` tables have RLS enabled but no policies were returned; `storage.buckets` currently has zero rows. Realtime `messages` has RLS enabled and no policies; `subscription` does not have RLS. Vercel Production has no `NEXT_PUBLIC_SUPABASE_REALTIME_ENABLED` variable, so the website currently uses authenticated API polling. Before enabling any Storage bucket or Realtime subscription, add and test OAuth-client-specific RLS restrictions (for example, deny tokens with a non-null `auth.jwt()->>'client_id'`) and verify which schemas are exposed by the Data API.

No customer, booking or inquiry rows were read during this audit. No production Auth setting, grants, policy, migration or storage object was changed.


See [MCP ChatGPT launch readiness and manual test](../../docs/MCP_CHATGPT_LAUNCH_READINESS.md) for the live endpoint, the verified four-tool surface, current OAuth discovery limitations, required Supabase Auth hook activation, ChatGPT plan availability and safe manual test procedure.


### OAuth resource-binding release gate (4 November 2026)

The proposed PR #103 migration 0011 and Custom Access Token Hook were removed from the consolidated PR. A token hook receives `user_id`, `claims` and an authentication method, but not the resource parameter of the current token request. Binding only on `client_id` cannot prove that every code exchange and refresh targets the same resource.

The MCP handler still requires the exact Citiviser MCP resource URI in the signed access-token audience. Keep this check fail-closed. Supabase Auth upstream [PR #2894](https://github.com/supabase/auth/pull/2894) proposes native session-level RFC 8707 binding; it remains open as of 4 November 2026. The live Auth catalog's `oauth_authorizations.resource` field does not prove that issued session tokens have a resource-bound audience. Do not configure a custom token hook as a workaround.



## Identity and Stay capability hardening

The inquiry tool does not infer a Citiviser profile from an OAuth email or from a duplicated legacy `supabase_uid`. It requires the exact canonical mirror invariant `users.id === users.supabase_uid === verified Auth subject`; otherwise it returns a profile-linking error before touching `leads`. The lead query then uses the verified canonical profile ID because `leads.guest_uid` is a foreign key to `users.id`.

Search results and public details may surface Stay catalogue information, but every result explicitly carries `availabilitySupported: false` for Stays. `check_availability` reports that Stay date-range checks are unsupported. This prevents a model or user from interpreting Stay discovery as a bookable or available date range.


## Revocation semantics

Supabase grant revocation removes the grant's active sessions and refresh tokens. A previously issued signed JWT access token may continue working until its exp unless the resource server performs an explicit session/grant check. Citiviser MCP currently validates the JWT and exact resource audience but does not introspect the OAuth grant on every request; do not describe revocation as instantaneous for already-issued access tokens.
