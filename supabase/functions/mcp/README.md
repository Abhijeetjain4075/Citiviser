# Citiviser MCP Edge Function

This is the **guest/host 21-tool MCP server** for Citiviser. **Production state verified 20 December 2026:** Supabase project `Citiviser` (`ckdcdelruphylesnmwjv`, Seoul, PostgreSQL 17.6) is `ACTIVE_HEALTHY`; migration 0018 is applied and the Drizzle ledger has 19 rows / 19 distinct hashes. Production Edge Function `mcp` is `ACTIVE`, version 16, `verify_jwt=false`, import map enabled, deployment fingerprint `5c4ff6c37b26c9bc6ae68fd3aea41e81f9d6612f3cba8912cbf414d79c47e593`. It exposes 21 tools and validates the project-specific issuer/resource and OAuth UserInfo subject. The owner reports the Custom Access Token Hook is enabled; the SQL function and least-privilege grants were independently checked, but the Auth dashboard toggle and real token transformation have not been independently verified. The manual confidential OAuth client is registered and active with `client_secret_basic`, authorization-code/refresh grants and the exact callback `https://chatgpt.com/connector/oauth/6jEESmnicvLs`. Its database resource-client allowlist row exists but is `enabled=false` (zero enabled clients). The owner reports adding the matching `MCP_ALLOWED_OAUTH_CLIENT_IDS` Edge secret; its presence/value cannot be independently inspected through the connected Supabase tools. Keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false. The Vercel Production gate `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` is verified `false`, so the consent UI is deliberately disabled. Fresh OAuth discovery supports code/refresh, `client_secret_basic` and S256 PKCE; it also advertises `plain` and `phone`, which the client must not use/request. Neither DCR nor CIMD is advertised; the manual client is the intended registration path. The RFC 9728 protected-resource metadata and ES256 JWKS are publicly available. Trusted Production smoke run 50583266490 passed CORS, protected-resource metadata, discovery baseline, MCP initialization, all 21 tool descriptors, anonymous denial for all 21 tools, GET/malformed JSON/invalid JSON-RPC rejection (0 failures, 3 discovery warnings). It did **not** test authenticated OAuth, consent or booking writes. Production has 13 active profiles, 5 Auth users, only 2 canonical `id = supabase_uid` mappings, 0 canonical verified hosts, 0 venues, 0 leads and 0 bookings. No encrypted Production backup or successful isolated restore has been evidenced. Staging remains paused and is not a test target. The consent UI is the existing Next.js route `app/oauth/consent`; do not deploy an HTML-serving Supabase Edge Function for this purpose. The current Free/Android ChatGPT surface cannot create a custom remote MCP connection. See the [Production runbook](../../../docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md).

## Endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

## Tools (21)

Read tools:

- `search_venues`: published, admin-verified, active-host-owned event venues and stays; strict public projection only.
- `get_venue_details`: public details for a published, verified listing whose owner is still an active host.
- `get_venue_media`: up to three native MCP image blocks fetched only from Cloudinary over HTTPS with a 256 KiB per-image streaming cap, MIME allowlist and file-signature validation.
- `get_guest_payment_instructions`: host-supplied UPI instructions only for the authenticated guest's live, non-expired quote; it does not initiate or verify payment.
- `check_availability`: date-level aggregate snapshot for event venues only. Stays are explicitly unsupported until canonical check-in/check-out overlap rules are deployed and tested.
- `get_my_inquiries`: current user's own inquiries, resolved only through the canonical `id = supabase_uid` profile crosswalk and the server-side allowlisted projection.
- `get_my_bookings`: bookings where the authenticated user is the guest. Status `confirmed` means the host verified the UTR; nothing else is a confirmed booking.
- `get_my_preferences`: the authenticated user's saved discovery and notification preferences with defaults.
- `get_my_notifications`: recent in-app notifications for the authenticated user only.
- `get_host_inquiries`: inquiries for listings owned by the authenticated host, with guest contact details needed to quote.
- `get_host_bookings`: bookings for listings owned by the authenticated host, including the submitted UTR for bank-statement checking.
- `get_host_listings`: listings owned by the authenticated host, including status and verification state.

Write tools:

- `create_inquiry`: creates a new inquiry for a published, verified, active-host-owned listing. It is not a reservation, quote, or payment.
- `request_venue_claim`: submits a legal-owner claim request for an eligible unclaimed listing after an explicit declaration; no host role, ownership, verification or publication change occurs, and independent admin evidence review remains mandatory.
- `update_my_preferences`: merges the supplied preference fields into the authenticated user's saved preferences.
- `mark_notifications_read`: marks one or all of the authenticated user's notifications read.
- `submit_utr`: after the guest pays the host's quoted advance directly by UPI, submits a 12-character UTR, locks the slot, creates a booking in `utr_submitted` state, and burns the UTR. It does not verify the payment.
- `cancel_booking`: cancels the authenticated guest's booking; burns any held UTR and links the policy refund calculation. Any refund is settled off-platform by the host.
- `submit_quote`: the owning host quotes a new or pinged inquiry; the quote expires after 48 hours.
- `confirm_booking`: the owning host confirms a `utr_submitted` booking after checking the UTR against their bank statement.
- `reject_utr`: the owning host rejects a `utr_submitted` booking; the booking is cancelled, the UTR is burned, and the inquiry returns to `quoted`.

Every tool has a strict Zod input schema, strict output schema where data is returned, truthful read-only/destructive/open-world annotations, and OAuth `securitySchemes`. Tool handlers derive the actor only from the verified token and the canonical profile crosswalk; no actor ID, role, or host ID is accepted as a tool argument. The request-only venue-claim tool requires a canonical identity and live Supabase Auth email confirmation; the existing admin workflow remains the sole ownership-transfer path. All six host tools require an active role=host profile, is_host=true, profile-verified email and Supabase Auth email confirmation; host write RPCs repeat the role/email gate in SQL.

## Security controls in this release candidate

- **Pipeline:** `withOAuthProtectedResource()` publishes protected-resource metadata at `{MCP endpoint}/oauth-protected-resource`, and the SDK exposes top-level `securitySchemes` for ChatGPT tool discovery through `protocol.ts`.
- **OAuth gate:** `createSupabaseContext` validates the Supabase Auth issuer. The Edge Function then requires:
  - a bounded OAuth `client_id` claim present in `MCP_ALLOWED_OAUTH_CLIENT_IDS` (JSON array secret); missing, empty, or malformed allowlist fails closed for every protected tool;
  - by default, an exact MCP resource audience equal to the resource URI derived from the active Supabase project origin (RFC 8707 style), e.g. `https://<project-ref>.supabase.co/functions/v1/mcp`. Generic `aud=authenticated` or multi-audience tokens are rejected.
  - Keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false. Migration 0017 creates the client allowlist and Custom Access Token Hook; migration 0018 replaces the hook to derive the environment-specific MCP resource from the signed Supabase `iss` claim. Only exact enabled OAuth `client_id` values are modified, and only for OAuth authorization-code/refresh events. The same exact ID must be present in Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`. The table starts empty and the hook remains disabled until the reviewed client is registered and real initial/refresh-token tests pass.
- **No browser sessions:** a normal Citiviser website session JWT is rejected even if it reaches the endpoint.
- **Canonical identity:** every write and account-scoped read resolves exactly one active `public.users` row where `id = supabase_uid = auth user id`. Zero, multiple, deleted, or mismatched rows fail closed.
- **Rate limits:** each protected tool uses the atomic `consume_citiviser_mcp_rate_limit` RPC. User and client buckets are keyed by SHA-256 hashes; missing limiter state fails closed. Per-tool limits are enforced in `index.ts`.
- **Database boundary:** `db/migrations/0012_mcp_rate_limit_and_actions.sql` creates `SECURITY INVOKER` functions with `SET search_path = ''` and schema-qualified identifiers. Execute is revoked from `PUBLIC`, `anon`, and `authenticated`, and granted only to `service_role`. Business failures return `{ "ok": false, "error": "<controlled message>" }`; the Edge Function maps only controlled messages and returns generic errors for thrown/transport failures.
- **Workflow locks:** venue -> lead -> booking order is preserved. Writes append audit rows and in-app notifications inside the same transaction.
- **UTR and booking rules:** UTR replay is blocked by the ledger primary key, fake/placeholder UTRs are rejected, slot conflicts check active booking statuses, quotes expire after 48 hours, and event dates use Asia/Kolkata.
- **Output privacy:** public venue projections never include owner UID, host phone/email, UPI ID, or evidence URLs. Guest booking reads omit the full UTR; host booking reads include it only for the owning host.

## Local verification

From `supabase/functions/mcp`:

```sh
deno task fmt:check
deno task lint
deno task check
deno task test
```

Observed in CI (18 December 2026):

- Last fully completed general CI run 50323071004 passed all six jobs, including PostgreSQL 16/17 migration contracts, schema replay, application validation, Deno MCP validation and seeded database/auth-stub/browser E2E (119 passed, one skipped). This is historical parent-revision evidence, not a pass for the latest PR head.
- Staging is paused and removed from the PR MCP workflow. No current CI job requires or contacts the paused project.
- Current PR-head MCP Edge workflow 50500218978 passed Deno dependency, format, lint, type-check and unit-test gates. PRs do not execute PR-controlled scripts against Production. The latest trusted Production smoke is run 50583266490 (20 December 2026); it passed with 0 failures and 3 discovery warnings.
- The dedicated GitHub Actions MCP Edge workflow validates the PR source with frozen Deno dependencies, formatting, lint, type-check and unit tests. Production smoke is restricted to trusted `main`/scheduled source and the repository variable gate.

From the repository root:

```sh
npx vitest run db/migrations/0012_mcp_rate_limit_and_actions.test.ts lib/oauthConsent.test.ts
npm run type-check
```

Observed: 51 tests passed, `tsc --noEmit` exit 0.

CI replays the repository's migration chain against disposable PostgreSQL 16 and tests migration contracts on PostgreSQL 16/17. Production has migrations through 0018 and an aligned Drizzle ledger of 19 rows / 19 distinct hashes. Staging is paused and is not part of current validation. Workflow tests cover inquiry → quote → UTR → confirm → cancel, UTR rejection/replay blocking, preferences, rate limits, unverified-listing rejection, request-only venue claims and project-bound resource audiences.

## Verified vs. not verified

Verified in source/tests:

- Deno formatting, linting, type checking, and 38 unit tests.
- Migration static contract tests and PGlite execution of the new SQL and main workflows.
- OAuth consent UI unit tests (31) and Next.js TypeScript type check.

Not verified here:

- Production migration 0018 and MCP Edge Function v16 are deployed. The trusted 20 December read-only smoke passed CORS, resource metadata, MCP initialize, all 21 tool descriptors and anonymous denial for all 21 tools. Authenticated OAuth and all authenticated MCP tool calls remain unverified.
- No real ChatGPT OAuth authorization-code flow, consent approve/deny, token inspection, refresh rotation, revocation, or live write action was executed.
- A manual confidential OAuth client is registered and active with the exact callback and `client_secret_basic`. The matching resource-client row exists but remains disabled. The owner reports the Edge allowlist secret was added and the Auth Hook enabled, but neither dashboard setting was independently verified. The Vercel Production consent-approval gate is verified false. No authenticated consent or token flow has passed.
- Production recovery/backup, Auth and Storage export, and successful isolated restore remain unproven. The 11 noncanonical profile mappings and absence of verified host-owned inventory block authenticated business acceptance.

## Migrations 0017–0018: resource-bound OAuth audience

Supabase's OAuth Server supports setting a third-party `aud` claim through a Custom Access Token Hook. Migration 0017 creates the allowlist and hook; migration 0018 makes its resource audience project-specific by deriving it from the signed issuer:

- `public.citiviser_mcp_oauth_resource_clients`: owner-managed exact OAuth client allowlist; the current registered client row exists with `enabled=false`. Auth can read only enabled rows under its RLS policy.
- `public.citiviser_mcp_access_token_hook(event jsonb)`: `SECURITY INVOKER`, empty search path; preserves the original claims and changes only `aud` for an exact enabled `client_id`.
- Migration 0018 validates `iss` against the canonical HTTPS Supabase project issuer shape and derives that project's `/functions/v1/mcp` resource URI; it rejects malformed or non-Supabase issuers.
- Restricted access: the `supabase_auth_admin` role can read enabled allowlist rows and execute the hook; `anon`, `authenticated`, `service_role`, and `PUBLIC` are denied.

The CI behavior test proves issuer-to-resource binding for distinct Supabase project issuers, refresh preservation, rejection of non-Supabase issuers, no audience change for disabled/unlisted clients, and no audience rewrite for password/other non-OAuth methods. The latest PR-head CI run 50500218984 passed all six jobs, including PostgreSQL 16 schema replay, PostgreSQL 16/17 migration contracts, dependency audits, app tests/build, Deno MCP validation and seeded browser E2E (119 passed, 1 skipped). Production still needs real OAuth token and consent tests; the database client row remains disabled.

## Current Production blockers

1. **OAuth resource binding:** Migration 0018 and MCP v16 are live. The owner reports the Auth Hook is enabled, and the function/grants are verified. The manual client is registered; its resource allowlist row is present but disabled. The Edge allowlist secret is owner-reported but not independently verifiable. Keep authenticated tools fail-closed until initial/refresh-token tests pass.
2. **OAuth server and consent:** Fresh Production discovery confirms code/refresh grants, `client_secret_basic`, S256 and `plain`; no DCR or CIMD is advertised. The issuer advertises `phone`, but Citiviser consent rejects it. The existing Next.js `/oauth/consent` route is the browser UI. Its Production Vercel approval gate is currently `false`; do not enable until PR #132 is deployed and the end-to-end consent/redirect tests pass.
3. **Identity crosswalk (#23):** Production profile ID/UID mappings were ambiguous in the 3 November and 17 December audits. Writes fail closed until each active user has one canonical `id = supabase_uid` row.
4. **Backup/restore and migration history:** migration history and the Drizzle ledger are reconciled through 0018 (19 unique entries). An encrypted off-site database/roles backup, Auth/Storage export and successful isolated local PostgreSQL 17 restore are still required before enabling the Auth Hook or approvals.
5. **Verified inventory (#42):** the catalogue may legitimately return an empty list until real approved host-owned listings exist.
6. **Stay integrity (#86), durable notifications (#28), monitoring/alerts/runbook:** complete before advertising booking writes broadly.

See [`docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md`](../../../docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md) for the exact external steps and rollback.


## 18 December 2026 deployment addendum

- Migration `0015_mcp_inquiry_verified_gate.sql` adds an idempotent `v_venue.verified IS NOT TRUE` gate to `mcp_create_inquiry` and verifies service-role-only execute. It is applied to Production.
- Live smoke tool arguments were updated for all 21 tools, including `get_venue_media`, `get_guest_payment_instructions`, and `request_venue_claim`.
- Edge Function deployment set `verify_jwt=true` initially; configuration was corrected to `verify_jwt=false`, `import_map=true`, entrypoint `index.ts`, import map `deno.json`. Live smoke then passed with 0 failures.

## 17 December branch hardening

- domain.ts adds strict canonical verified-host, bounded INR amount and display-text helpers with Deno regression tests.
- media.ts fetches only from res.cloudinary.com over HTTPS, refuses redirects and other MIME types, rejects signature mismatches, enforces an 8-second timeout and caps each response at 256 KiB.
- Migration 0013_mcp_numeric_auth_and_lock_order.sql repairs legacy TEXT amount arithmetic and standardizes cancellation/host decision locks as venue → lead → booking. It patches only exact function text and aborts if definitions differ.
- Migration 0014_mcp_venue_claim_requests.sql adds a request-only venue-claim RPC with canonical claimant checks, venue-first locking, active booking/inquiry checks, duplicate-pending protection, append-only moderation/audit events, and service_role-only execution. It never transfers ownership or promotes a host.
- The Edge workflow tests the media and protocol modules on the feature branch. The Production smoke is main/schedule-only and stays disabled unless the repository variable `CITIVISER_MCP_PRODUCTION_SMOKE_ENABLED=true` is explicitly set after the 21-tool release.
- Historical 18 December deployment snapshot: MCP v15 and migration 0018 were deployed. Current 20 December state is documented at the top of this README and in the Production runbook.


**Current release blockers (20 December 2026):** the client is registered but its resource allowlist row is disabled; the Edge secret and Auth Hook state are owner-reported but not independently verified; OAuth consent approvals are off; no authenticated OAuth flow has passed; there are no verified host-owned venues; 11 noncanonical profile mappings need owner-reviewed reconciliation; and no encrypted backup/restore evidence exists. The paused Staging project is intentionally not a dependency.


## Fresh Production audit — 18 December 2026

Historical read-only audit (19 December 2026): Production PostgreSQL 17.6, 15/15 public tables with RLS, 34 public RLS policies, eight MCP RPCs with invoker-only/empty-search-path/service_role-only execution, 19 migration-ledger rows and MCP v15. That snapshot predates the manual OAuth client registration and resource-client row now present. No business records were modified by that audit.
