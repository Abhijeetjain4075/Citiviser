# Citiviser MCP Edge Function

This is the **guest/host 21-tool release** for the Citiviser ChatGPT/MCP connection. **18 December 2026 verified state:** Production Edge Function v14 remains active; migrations 0013–0017 are applied and the Drizzle ledger has 18 verified entries through 0017. Production OAuth discovery returns HTTP 200 and advertises authorization-code + refresh grants, `offline_access`, S256 PKCE and public-client auth, but no reviewed client is allowlisted and the Custom Access Token Hook is not enabled. A trusted-`main` Production smoke (run 50266293528) passed the public protocol, all 21 descriptors and all 21 anonymous denials with three warnings (no DCR, no CIMD, and `plain` also advertised for PKCE). Free staging project `Citiviser-Free-Staging` (`rbvwlvvnznndtrmlrxeb`, Mumbai) has migrations 0000–0018 and active MCP Edge Function v3; all five deployed source/config files exactly match PR #132. Its staging smoke passed all 21 descriptors and anonymous denials with zero failures and one expected warning (OAuth Server disabled; discovery HTTP 404). PR #132 code-bearing commit `a05a3c65479a438139e7f53904cf17084ea1290a` passed all six CI jobs in run 50312243400, including 119 Playwright tests (one skipped); MCP workflow 50312243389 passed Deno validation and staging smoke. The matching Vercel Preview is READY, but Preview SSO prevents public consent callbacks. ChatGPT is not connected: the current account is Free/Android and custom remote MCP connections require an eligible Business, Enterprise or Edu workspace on web. No reviewed OAuth client or Edge allowlist is configured; no real OAuth authorization/refresh/revocation or authenticated business flow has been tested. Staging is an empty schema sandbox, not a production-data restore. See [`docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md`](../../../docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md).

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

- Current PR #132 full CI run `50312243400`: dependency audit gates, app unit/coverage tests, lint, TypeScript, production build, Deno validation, PostgreSQL 16/17 migration-contract jobs, full 19-migration PostgreSQL 16 schema replay, and migration 0016/0017+0018 behavior tests passed. The Playwright browser suite passed 119 tests with one skipped.
- Staging `Citiviser-Free-Staging`: 19 unique Drizzle hashes through migration 0018; 15/15 public tables have RLS; MCP RPC and OAuth-hook grants match the intended least-privilege model. Staging is empty and was not restored from Production.
- Live `scripts/mcp_live_smoke.py`: 0 failures, 3 OAuth-discovery warnings.
- The dedicated GitHub Actions MCP Edge workflow provisions Deno and passes frozen dependency validation, formatting, lint, type-check and Deno unit tests. Do not substitute local tool availability for the branch CI result.

From the repository root:

```sh
npx vitest run db/migrations/0012_mcp_rate_limit_and_actions.test.ts lib/oauthConsent.test.ts
npm run type-check
```

Observed: 51 tests passed, `tsc --noEmit` exit 0.

CI replays all 19 migrations against PostgreSQL 16 and tests migration contracts on PostgreSQL 16/17. Production migrations 0013–0017 are applied and its Drizzle ledger has 18 verified entries through 0017. Staging has migrations 0000–0018 and an aligned 19-row ledger; migration 0018 is staging-only and remains pending backup, staging Auth Hook activation, real OAuth initial/refresh-token validation, and release approval. Workflow tests cover inquiry -> quote -> UTR -> confirm -> cancel, UTR rejection/replay blocking, preferences, rate limits, unverified-listing rejection, request-only venue claims, and project-bound resource audiences.

## Verified vs. not verified

Verified in source/tests:

- Deno formatting, linting, type checking, and 38 unit tests.
- Migration static contract tests and PGlite execution of the new SQL and main workflows.
- OAuth consent UI unit tests (31) and Next.js TypeScript type check.

Not verified here:

- Production migrations 0013–0017 and Edge Function v14 are deployed and the unauthenticated 21-tool smoke has passed; no authenticated MCP tool call has been completed.
- No real ChatGPT OAuth authorization-code flow, consent approve/deny, token inspection, refresh rotation, revocation, or live write action was executed.
- No OAuth client registration, `MCP_ALLOWED_OAUTH_CLIENT_IDS` secret, Custom Access Token Hook enablement, or Production app deployment of the consent routes was made.
- Production recovery/backup, identity crosswalk, verified inventory, and Stay date integrity remain owner/platform prerequisites described in the audit and runbook.

## Migrations 0017–0018: resource-bound OAuth audience

Supabase's OAuth Server supports setting a third-party `aud` claim through a Custom Access Token Hook. Migration 0017 creates the allowlist and hook; migration 0018 makes its resource audience project-specific by deriving it from the signed issuer:

- `public.citiviser_mcp_oauth_resource_clients`: owner-managed exact OAuth client allowlist, empty by default.
- `public.citiviser_mcp_access_token_hook(event jsonb)`: `SECURITY INVOKER`, empty search path; preserves the original claims and changes only `aud` for an exact enabled `client_id`.
- Migration 0018 validates `iss` against the canonical HTTPS Supabase project issuer shape and derives that project's `/functions/v1/mcp` resource URI; it rejects malformed or non-Supabase issuers.
- Restricted access: the `supabase_auth_admin` role can read enabled allowlist rows and execute the hook; `anon`, `authenticated`, `service_role`, and `PUBLIC` are denied.

The CI behavior test proves staging/production issuer-to-resource binding, refresh preservation, rejection of non-Supabase issuers, no audience change for disabled/unlisted clients, and no audience rewrite for password/other non-OAuth methods. Migrations 0017 and 0018 are applied to the Free staging project; migration 0018 is **not applied to Production**. The staging Custom Access Token Hook remains disabled and the allowlist is empty until there is a real reviewed OAuth client. See the deployment runbook section 12.

## Current Production blockers

1. **OAuth resource binding:** Production Edge Function v14 remains active and protected tools fail closed until the reviewed OAuth client is registered, the exact ID is in `MCP_ALLOWED_OAUTH_CLIENT_IDS`, migration 0018 is approved/applied to Production, and the client-specific Custom Access Token Hook is enabled after real staging validation.
2. **OAuth server and consent:** The staging OAuth discovery probe returned 404 because OAuth 2.1 Server is currently disabled for the new staging project. Enable it manually in Supabase Dashboard → Authentication → OAuth Server (available on Free with no separate OAuth-server charge; users still consume MAU quota). Then verify discovery and configure `site_url` / authorization path. No OAuth client or allowlist entry is currently configured. Production consent routes, public callback routing and scopes still need a fresh verification; ChatGPT must use PKCE S256. Inspect requested scopes and do not approve `phone` without an explicit data-sharing decision.
3. **Identity crosswalk (#23):** Production profile ID/UID mappings were ambiguous in the 3 November and 17 December audits. Writes fail closed until each active user has one canonical `id = supabase_uid` row.
4. **Backup/restore and migration history:** take encrypted off-site DB/asset backups, prove an isolated restore, and reconcile `drizzle.__drizzle_migrations` (stops at 0006) with `supabase_migrations.schema_migrations` (records 0007–0015) before any migration command. Never run the normal Drizzle migrator on Production until both ledgers and actual SQL effects are reconciled.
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
- No Edge Function deployment, production migration, OAuth approval enablement or payment operation is performed by these commits.


**Current external blockers (18 December 2026):** The staging OAuth Server is not enabled (discovery returns 404); Vercel Preview SSO protection prevents a public staging consent callback; and Vercel's Free daily deployment API limit blocked a build for the latest PR head. No Production OAuth flag, secret, or allowlist has been enabled. See the deployment runbook addenda for exact owner steps.


## Fresh Production audit — 18 December 2026

Read-only live checks reconfirmed Production PostgreSQL 17.6, 15/15 public tables with RLS, 34 public RLS policies, eight MCP RPCs that are invoker-only with an empty fixed search_path and service_role-only EXECUTE, and an empty OAuth resource-client allowlist. The Auth access-token hook exists and only `supabase_auth_admin` can execute it; `service_role` cannot. Production has 13 application profiles, 5 Auth users, and currently 0 venues, 0 leads and 0 bookings. Production OAuth discovery is HTTP 200, but no client is allowlisted and no authenticated OAuth flow has been run. No Production data or Auth configuration was changed by this audit. PR #132 remains draft and unmerged; latest code-bearing commit is a05a3c65479a438139e7f53904cf17084ea1290a (later commits refreshed documentation only), with CI run 50312243400 and MCP workflow 50312243389 successful.
