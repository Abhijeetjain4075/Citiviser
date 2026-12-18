# Citiviser MCP Edge Function

This is the **guest/host 21-tool release** for the Citiviser ChatGPT/MCP connection (branch `feat/chatgpt-mcp-guest-host-2026-12-17`). **18 December 2026:** Edge Function version 13 is deployed to Production with `verify_jwt=false` and import map enabled; Production migrations 0013–0015 are applied. Branch migrations 0016 and 0017 add (respectively) canonical verified-owner enforcement for `mcp_create_inquiry` and a client-scoped Supabase Custom Access Token Hook for resource-bound MCP audiences; both are CI-tested but not applied to Production. ChatGPT is still not connected: no reviewed OAuth client or Edge allowlist is configured, Production consent routes return 404, the preview is Vercel SSO-protected, and the canonical Supabase `site_url` is not configured. See [`docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md`](../../../docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md).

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
  - by default, an exact MCP resource audience equal to `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` (RFC 8707 style). Generic `aud=authenticated` or multi-audience tokens are rejected.
  - Resource audience: keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false. Supabase OAuth defaults to `aud=authenticated`; branch migration 0017 adds `citiviser_mcp_access_token_hook`, which changes `aud` to the MCP URI only for an exact OAuth `client_id` explicitly enabled in `citiviser_mcp_oauth_resource_clients`. This requires enabling the Custom Access Token Hook in Supabase Auth > Hooks after migration 0017 is applied to staging. The same client ID must also be in the Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`. The table is empty by default; no client receives the resource audience until explicitly enabled.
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

- Latest full application validation runs unit/coverage tests, lint, TypeScript and production build; the exact run for the current code commit is linked in PR #131. Migration test coverage includes 0012–0017.
- `npm run type-check`: exit 0.
- PostgreSQL 16 full replay of 18 migrations passed, including migration 0014 request-only claim behavior, migration 0016 canonical verified-owner behavior, migration 0017 resource-audience hook behavior, schema invariants and booking/venue concurrency experiments. PostgreSQL 16 and 17 migration-contract jobs passed.
- Live `scripts/mcp_live_smoke.py`: 0 failures, 3 OAuth-discovery warnings.
- The dedicated GitHub Actions MCP Edge workflow provisions Deno and passes frozen dependency validation, formatting, lint, type-check and Deno unit tests. Do not substitute local tool availability for the branch CI result.

From the repository root:

```sh
npx vitest run db/migrations/0012_mcp_rate_limit_and_actions.test.ts lib/oauthConsent.test.ts
npm run type-check
```

Observed: 51 tests passed, `tsc --noEmit` exit 0.

CI executes the complete committed migration chain against PostgreSQL 16 and tests migration contracts on PostgreSQL 16/17. Production has migrations 0013–0015 recorded; migrations 0016–0017 remain branch-only pending staging, backup, Auth Hook validation and release approval. Workflow checks passed for inquiry -> quote -> UTR -> confirm -> cancel, UTR rejection and replay block, preferences, rate-limit enforcement, unverified-listing rejection, and the request-only venue claim flow. Production migrations 0013–0015 were applied with the same SQL and verified in the live database. Branch migrations 0016–0017 are not deployed; 0017 requires staging Auth Hook enablement and real OAuth initial/refresh token validation.

## Verified vs. not verified

Verified in source/tests:

- Deno formatting, linting, type checking, and 38 unit tests.
- Migration static contract tests and PGlite execution of the new SQL and main workflows.
- OAuth consent UI unit tests (31) and Next.js TypeScript type check.

Not verified here:

- Production migrations 0013–0015 and Edge Function version 13 were deployed and unauthenticated smoke-tested on 18 December 2026, but no authenticated MCP tool call was made.
- No real ChatGPT OAuth authorization-code flow, consent approve/deny, token inspection, refresh rotation, revocation, or live write action was executed.
- No OAuth client registration, `MCP_ALLOWED_OAUTH_CLIENT_IDS` secret, Custom Access Token Hook enablement, or Production app deployment of the consent routes was made.
- Production recovery/backup, identity crosswalk, verified inventory, and Stay date integrity remain owner/platform prerequisites described in the audit and runbook.

## Branch-only migration 0017: resource-bound OAuth audience

Supabase's OAuth Server supports setting a third-party `aud` claim through a Custom Access Token Hook. Migration 0017 creates:

- `public.citiviser_mcp_oauth_resource_clients`: owner-managed exact OAuth client allowlist, empty by default.
- `public.citiviser_mcp_access_token_hook(event jsonb)`: `SECURITY INVOKER`, empty search path; preserves the original claims and changes only `aud` for an exact enabled `client_id`.
- Restricted access: the `supabase_auth_admin` role can read enabled allowlist rows and execute the hook; `anon`, `authenticated`, `service_role`, and `PUBLIC` are denied.

The CI behavior test proves enabled MCP client audience binding, refresh preservation, no audience change for disabled/unlisted clients, and no audience rewrite for password/other non-OAuth methods even if they carry an unexpected client_id. Migration 0017 is **not applied to Production**. Apply only in a reconciled staging environment, enable the Auth Hook in Dashboard → Authentication → Hooks (Beta), and test actual initial/refresh tokens before any Production migration or approval change. See the deployment runbook section 12.

## Current Production blockers

1. **OAuth resource binding:** Edge Function v13 is deployed, but protected tools fail closed until the reviewed OAuth client is registered, the exact ID is in `MCP_ALLOWED_OAUTH_CLIENT_IDS`, and the client-specific Custom Access Token Hook is staged/enabled after migration 0017.
2. **OAuth client and consent:** Production needs a manually pre-registered OAuth client because discovery advertises neither DCR `registration_endpoint` nor CIMD support. Deploy `/oauth/consent` and `/settings/connections` to `https://citiviser.vercel.app`; production currently returns 404, while branch previews redirect to Vercel SSO/login and are not publicly reachable. Discovery advertises S256 and `plain`; ChatGPT must use S256. Supabase also advertises `phone`, which Citiviser's consent policy rejects; inspect the actual requested scopes in staging and do not silently approve a `phone` request.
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
