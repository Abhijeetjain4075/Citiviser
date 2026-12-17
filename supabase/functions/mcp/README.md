# Citiviser MCP

Citiviser's Model Context Protocol (MCP) server is a **read-only, OAuth-protected** Streamable HTTP endpoint. It is not currently a booking or payment agent. It must never claim to create a confirmed reservation, accept or verify a UTR, collect payment, or confirm/refund a booking.

## Canonical endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Canonical RFC 8707 resource identifier (the exact same URI, without query or fragment):

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Protected-resource metadata:

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp/oauth-protected-resource`

Authorization server:

`https://ckdcdelruphylesnmwjv.supabase.co/auth/v1`

## Current tool surface

The server exposes exactly four tools:

| Tool | Effect | Contract |
|---|---|---|
| `search_venues` | Read-only | Only published, admin-verified, non-deleted listings owned by an active host. Safe public projection. Price unit is host-supplied and may be null. |
| `get_venue_details` | Read-only | Same listing eligibility. Never returns owner email/phone, UPI ID, evidence references, owner UID or private metadata. |
| `check_availability` | Read-only | Event-venue booking-row aggregate for one date. This is a snapshot, not a calendar lock or host guarantee. Stays/date ranges are explicitly unsupported. |
| `get_my_inquiries` | Read-only | Guest-submitted inquiries for the exact canonical Supabase UID profile. This is not a host inbox. Output is allowlisted and excludes guest/host contact, messages, payment evidence and internal metadata. |

All data tools require OAuth. Tool annotations are not the authorization boundary; the server revalidates token, resource audience, OAuth client identity, canonical profile where needed, publication status and active host ownership.

### Explicitly unavailable

There is no `create_booking_request`, quote/accept/decline, host inbox, cancellation, refund, UTR/payment, venue ownership, publication, admin or account-management tool in Production. This is intentional until the issuer, DB privileges, identity mapping, inventory and transactional workflow pass their release gates. Do not advertise the current endpoint as write-enabled or booking-capable.

## OAuth security contract

The authorization server must issue authorization-code + PKCE tokens for the exact MCP resource. The required resource audience is:

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

A website session token with only `aud=authenticated` is not an MCP token. An access token must have:
- the exact expected issuer: `https://ckdcdelruphylesnmwjv.supabase.co/auth/v1`;
- the exact MCP resource in `aud` (string or array form as defined by the issuer);
- a non-empty `client_id` claim;
- an OAuth client ID explicitly listed in the server allowlist;
- valid signature, expiry and not-before checks by the Supabase context verifier.

### Client allowlist secret

The Edge Function reads `MCP_ALLOWED_OAUTH_CLIENT_IDS` as a JSON array, for example:

```json
["registered-public-client-id"]
```

For a CIMD-enabled issuer, a URL client ID may be placed in the same array. Do not use a comma-separated string. If the secret is absent, invalid JSON, empty, too large, or contains any invalid member, the effective allowlist is empty and **every data tool is denied**. Never commit the secret or real OAuth client identifiers to Git. Only add a client ID after manual registration, exact redirect validation, issuer/token tests, and review approval.

This source candidate also changes Supabase token validation to require the exact MCP resource audience. The Production issuer currently ignores RFC 8707 resource binding; therefore these stricter checks will reject current `aud=authenticated` OAuth tokens until the authorization-server dependency is fixed. This is an intentional fail-closed state, not a deploy-and-test shortcut.

## Live Production state verified 10 November 2026

- Supabase Edge Function `mcp`: ACTIVE, version 11, `verify_jwt=false` at the gateway. The gateway flag stays false so protected-resource discovery and MCP OAuth challenges can execute; application middleware verifies every protected tool call.
- Function source files `index.ts`, `protocol.ts`, `domain.ts`, and `deno.json` were byte-for-byte identical to GitHub main commit `0eed39fd81d03503d4731411405658fd11057626`.
- Anonymous MCP `initialize` and `tools/list`: HTTP 200; exactly the four read-only tools above. Anonymous data-tool calls must return an OAuth challenge and no business data.
- OAuth discovery returns Authorization Code + refresh-token grant types, `offline_access`, S256 and `plain` PKCE. It does **not** currently advertise `registration_endpoint` or `client_id_metadata_document_supported`.
- Production Auth tables show 0 OAuth clients, 0 authorizations and 0 consents.
- The authorization server does not currently provide the resource-bound access-token audience required by MCP. Supabase Auth upstream PR #2894 (RFC 8707) and #2895 (CIMD) remain open as checked 10 November 2026.
- Production DB migration history ends at 0007. Source main contains migration 0010, but it has not been applied in Production.
- Production still grants `anon` and `authenticated` direct privileges on 12 public tables (including sensitive business tables). The grant-revocation migration must not be applied until the independent encrypted backup and isolated restore required by issue #87 are proven. The Data API automatic-table-exposure setting must also be checked.
- Production inventory: 90 non-deleted venue rows, zero published+verified+host-owned eligible listings; 12 non-deleted profiles, one canonical `id = supabase_uid` profile, 11 mapping mismatches; 2 leads; 0 bookings. Search is expected to return an honest empty catalogue until legitimate host-owned inventory is verified.

## ChatGPT connection availability

OpenAI's current documentation says:
- Custom MCP connections with full tool/write support are available on ChatGPT Business and Enterprise/Edu on **web**.
- Pro can connect custom MCP servers with read/fetch permissions only.
- Mobile custom MCP server setup is not supported.
- A public Plugin Directory submission is a separate route and requires publisher/organization verification, Apps Management write permission, a stable public HTTPS endpoint, domain challenge, reviewer credentials and exactly five positive plus three negative test cases.

Citiviser is not yet eligible for a successful connection because OAuth client registration/resource binding and Production PostgREST lockdown are incomplete. Do not try to register a client or publish the app yet.

Official guides:
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/plugins/deploy/submission
- https://supabase.com/docs/guides/auth/oauth-server
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://www.rfc-editor.org/rfc/rfc8707.html

## Local validation

Run from this directory with Deno 2.x and the committed lockfile:

```sh
deno task fmt:check
deno task lint
deno task check
deno task test
```

CI must pass on the exact PR head. The live smoke is read-only and uses no OAuth tokens, writes or private customer records. It verifies transport, protected-resource metadata, initialize/tools/list, exact tool set, anonymous denials, invalid protocol requests and oversized body handling.

## Release gates before ChatGPT authorization

1. **Back up and restore:** complete issue #87's encrypted external backup of database and assets, prove restore into an isolated database, and reconcile migration history.
2. **Apply least privilege:** only then apply migration 0010 in a maintenance window; verify direct Data API anonymous/authenticated grants, default privileges, sequences, functions, materialized views and Data API exposure settings.
3. **OAuth issuer:** enable a supported DCR or predefined-client path; obtain RFC 8707 resource parameter propagation through authorization, code exchange and every refresh; require PKCE S256; verify token issuer, exact audience, client ID, signature, expiry and refresh/revocation behavior.
4. **Consent:** ship a consent screen that displays the untrusted client identity, exact resource, data/actions, requested scopes and explicit approve/deny; implement tested grant revocation.
5. **Client allowlist:** register and test one public client, then set `MCP_ALLOWED_OAUTH_CLIENT_IDS` in Supabase Edge Function secrets. Never enable a generic/unrestricted client set.
6. **Identity and inventory:** reconcile profile mappings using verified evidence only; no email-based automatic linking. Onboard real hosts and publish verified host-owned listings.
7. **MCP write design:** add only a pending inquiry/quote request first, with server-derived identity, idempotency, row locks in the application's canonical order, rate limits, append-only audit and durable notification outbox. Never expose payment/UTR/confirmation/refund or privileged admin operations.
8. **End-to-end:** use MCP Inspector, adversarial tests and an eligible ChatGPT web workspace. Prove OAuth authorize/token/refresh/revoke and every tool. Keep all writes disabled until positive and negative access tests pass.

This endpoint is a private integration under development, not a public booking plugin. No Production database migration, OAuth registration, customer-data mutation, ownership change, booking, payment, or Vercel deployment is implied by this README.
