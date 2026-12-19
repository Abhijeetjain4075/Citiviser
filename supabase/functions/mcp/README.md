# Citiviser MCP Edge Function

This is the **guest/host 21-tool MCP server** for Citiviser. **Current Production state (19 December 2026):** Supabase project `Citiviser` (`ckdcdelruphylesnmwjv`, Seoul, PostgreSQL 17.6) is `ACTIVE_HEALTHY`; migration 0018 is applied and the Drizzle ledger has 19 rows / 19 distinct hashes. Production Edge Function `mcp` v15 is `ACTIVE`, with `verify_jwt=false`, import map enabled and deployment fingerprint `5c4ff6c37b26c9bc6ae68fd3aea41e81f9d6612f3cba8912cbf414d79c47e593`. The deployed implementation has 21 tools, project-specific issuer/resource resolution and Supabase OAuth UserInfo subject validation. The Custom Access Token Hook exists with restricted grants but its Auth dashboard enablement is not confirmed and must remain off. The Production OAuth client allowlist has 0 rows / 0 enabled clients; the exact Edge secret values are not inspectable through the connected tools. No authenticated OAuth/PKCE, UserInfo, refresh, revocation, consent decision or authenticated MCP call has been completed. Production has 13 active profiles, only 2 canonical `id = supabase_uid` mappings, 0 canonical verified hosts, 0 venues, 0 leads and 0 bookings. No encrypted Production backup or successful isolated restore has been evidenced. The former `Citiviser-Free-Staging` project is paused (`INACTIVE`) and is not a test target. The browser consent UI is the existing Next.js route `app/oauth/consent`; do not deploy an HTML-serving Supabase Edge Function for this purpose. ChatGPT is not connected: the current Free/Android client cannot add a custom remote MCP server. See the [Production runbook](../../../docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md).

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
- The latest PR-head MCP workflow 50499278353 is queued/in progress; its Production live-smoke job is intentionally skipped on PRs. A fresh post-v15 Production protocol smoke has not been evidenced.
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

- Production migration 0018 and MCP Edge Function v15 are deployed. A fresh post-v15 unauthenticated protocol smoke and every authenticated MCP tool call remain unverified.
- No real ChatGPT OAuth authorization-code flow, consent approve/deny, token inspection, refresh rotation, revocation, or live write action was executed.
- No reviewed OAuth client registration, `MCP_ALLOWED_OAUTH_CLIENT_IDS` allowlist secret, Auth Hook enablement or approval-flag activation has been made. The Next.js consent route exists in the app source; its current Production callback/HTTP behavior has not been freshly verified in this audit.
- Production recovery/backup, Auth and Storage export, and successful isolated restore remain unproven. The 11 noncanonical profile mappings and absence of verified host-owned inventory block authenticated business acceptance.

## Migrations 0017–0018: resource-bound OAuth audience

Supabase's OAuth Server supports setting a third-party `aud` claim through a Custom Access Token Hook. Migration 0017 creates the allowlist and hook; migration 0018 makes its resource audience project-specific by deriving it from the signed issuer:

- `public.citiviser_mcp_oauth_resource_clients`: owner-managed exact OAuth client allowlist, empty by default.
- `public.citiviser_mcp_access_token_hook(event jsonb)`: `SECURITY INVOKER`, empty search path; preserves the original claims and changes only `aud` for an exact enabled `client_id`.
- Migration 0018 validates `iss` against the canonical HTTPS Supabase project issuer shape and derives that project's `/functions/v1/mcp` resource URI; it rejects malformed or non-Supabase issuers.
- Restricted access: the `supabase_auth_admin` role can read enabled allowlist rows and execute the hook; `anon`, `authenticated`, `service_role`, and `PUBLIC` are denied.

The CI behavior test proves issuer-to-resource binding for distinct Supabase project issuers, refresh preservation, rejection of non-Supabase issuers, no audience change for disabled/unlisted clients, and no audience rewrite for password/other non-OAuth methods. Migration 0018 is applied to Production. The Production allowlist remains empty and the Custom Access Token Hook remains disabled until a real reviewed OAuth client and end-to-end tests exist.

## Current Production blockers

1. **OAuth resource binding:** Migration 0018 and MCP v15 are live. The Auth Hook exists but is not confirmed enabled; the Production allowlist has 0 rows / 0 enabled, and the exact client ID and Edge secret values remain owner-only configuration. Keep authenticated tools fail-closed until the exact client is reviewed and real initial/refresh-token tests pass.
2. **OAuth server and consent:** Production OAuth discovery was previously observed returning HTTP 200, but a fresh metadata fetch was not completed in the latest audit. Use the existing Next.js/Vercel `/oauth/consent` route as the browser UI; Supabase Edge Functions rewrite HTML responses to text/plain and are not an appropriate HTML consent host. Verify the Production OAuth issuer, exact callback, S256 PKCE, scopes and Connected Applications route before activation. Do not approve `phone` without an explicit data-sharing decision.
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
- Production MCP v15 and migration 0018 are already deployed. OAuth approval enablement, allowlist population, Auth Hook activation and payment operations remain disabled.


**Current release blockers (19 December 2026):** the exact ChatGPT client ID/callback are not known, the Production allowlist is empty, the Auth Hook/approval flag remain disabled, the post-v15 protocol smoke and authenticated flows are unverified, no verified host-owned venue exists, the 11 noncanonical profile mappings need owner-reviewed reconciliation, and no encrypted backup/restore evidence exists. The paused Staging project is intentionally not a dependency.


## Fresh Production audit — 18 December 2026

Read-only live checks on 19 December 2026 reconfirmed Production PostgreSQL 17.6, 15/15 public tables with RLS, 34 public RLS policies, eight MCP RPCs that are invoker-only with an empty fixed search_path and service_role-only EXECUTE, and an empty OAuth resource-client allowlist. The access-token hook exists and only `supabase_auth_admin` can execute it. The Drizzle ledger has 19 rows / 19 unique hashes through migration 0018. MCP Edge Function v15 is active. Production has 13 active application profiles, 5 Auth users, only 2 canonical profile mappings, 0 canonical verified hosts, 0 venues, 0 leads and 0 bookings. The Custom Access Token Hook is not confirmed enabled, no OAuth client is allowlisted, and no authenticated OAuth flow has been run. No business records were modified by this read-only audit.
