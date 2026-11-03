# Citiviser MCP Edge Function

This function is the first, **read-only** implementation stage for ChatGPT and other MCP clients.

## Endpoint (not deployed)

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

The URL is reserved for this implementation. It does not exist in Production until an approved deployment.

## Tools in this stage

- `search_venues`: only published, admin-verified, host-owned listings with a strict public projection.
- `get_venue_details`: public details for one published, admin-verified, host-owned listing.
- `check_availability`: event-venue date-level snapshot only. Stay date-range availability is explicitly unsupported.
- `get_my_inquiries`: OAuth-scoped list of the current user's own inquiry records.

There is deliberately **no write-capable booking tool** in this stage. The production profile crosswalk is currently ambiguous, verified inventory is empty, and the Stay date-range booking rules are not consistent across the application. A separate, reviewed transaction/RPC is required before enabling `create_booking_request`.

No tool returns host phone/email, UPI IDs, owner UID, private evidence, unverified listings, or unpublished inventory. An availability response is a database snapshot, never a host guarantee. No tool can submit a UTR, initiate payment, or confirm/cancel/refund a booking.

## Authentication model

- OAuth 2.1 through Supabase Auth.
- `withOAuthProtectedResource()` publishes the protected-resource discovery response and HTTP authentication challenge.
- `withSupabase({ auth: "user" })` verifies and scopes every request to the signed-in user.
- Production deliberately denies direct `anon`/`authenticated` SELECT on `venues`; the handler lazily uses `ctx.supabaseAdmin` only for strict public-field projections of `status='published' AND verified=true AND deleted_at IS NULL AND owner_uid IS NOT NULL` listings and date-level booking aggregates. This is an Edge Function-only capability and is never exposed to ChatGPT.
- `get_my_inquiries` uses only `ctx.supabase` and `guest_uid = auth.uid()` so RLS remains the enforcement boundary for user-owned records.
- `@supabase/server` reads the new-key maps `SUPABASE_SECRET_KEYS` and `SUPABASE_JWKS` injected into the Edge Runtime; do not add legacy service-role JWT strings to source, client settings or tool schemas.
- Production intentionally denies direct `anon`/`authenticated` SELECT on `venues`; therefore the Edge Function uses the platform-provided `SUPABASE_SERVICE_ROLE_KEY` only inside the server for strictly projected, `status='published' AND verified=true AND deleted_at IS NULL AND owner_uid IS NOT NULL` inventory reads and aggregate availability checks. It never returns the credential or accepts it from a client.
- `get_my_inquiries` does **not** use the service-role client: it queries `leads` through the caller-scoped client with `guest_uid = auth.uid()`, and Production RLS restricts that result to the caller's own rows.
- `supabase/config.toml` sets `verify_jwt = false` only for this function because the middleware must handle unauthenticated OAuth discovery. Do not remove the application-level OAuth middleware.
- Per-tool `securitySchemes` declare the required OAuth scope; annotations are all read-only.

## Local verification

Run the Deno tasks from this directory:

```sh
deno task fmt:check
deno task lint
deno task check
deno task test
```

Before deployment, add and commit the generated `deno.lock` file, pin/verify all transitive dependencies, and pass MCP Inspector plus OAuth tests for consent, PKCE S256, token issuer/resource/audience/expiry/scope, refresh, and revocation.

## Release blockers

This function must not be deployed until:
1. Supabase Production identity crosswalk is repaired with a reviewed one-to-one map.
2. The Production migration/ACL drift is reconciled and tested after an encrypted database plus media restore rehearsal.
3. Stay overlap rules are canonical and concurrency-tested, or Stay remains excluded.
4. Rate limiting is added for MCP reads and a shared transaction/idempotency mechanism for writes.
5. OAuth DCR or CIMD is configured and tested; metadata must bind tokens to this resource using `resource`/audience.
6. Verified host-owned inventory is available and truthful.
7. Consent, grant revocation, monitoring, alerts and incident procedures are tested.

Do not paste Production secrets into this directory or commit them.
