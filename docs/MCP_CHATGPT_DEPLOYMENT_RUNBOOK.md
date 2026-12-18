# Citiviser ChatGPT/MCP deployment runbook

**Candidate:** branch `feat/chatgpt-mcp-guest-host-2026-12-17`  
**Endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`  
**Status (18 December 2026):** Edge Function version 13 (21 tools) deployed; migrations 0013–0015 applied to Production; branch migrations 0016 and 0017 are CI-tested but not applied to Production: 0016 adds the canonical verified-owner gate for MCP inquiry creation; 0017 adds a client-scoped Supabase Custom Access Token Hook for exact MCP resource-audience tokens; live read-only smoke passes (0 failures, 3 OAuth-discovery warnings). Still blocked for ChatGPT use by OAuth client/DCR configuration, `MCP_ALLOWED_OAUTH_CLIENT_IDS`, Production consent routes (HTTP 404); branch preview routes exist but are behind Vercel SSO and are not publicly reachable, and canonical `site_url`. See section 10.

This runbook covers the owner-only steps that cannot be completed from the source workspace. Do not skip staging or backups.

## 0. Prerequisites and go/no-go

The Edge Function and migrations 0013–0015 are already deployed. Migrations 0016 and 0017 are branch-only forward migrations and must first be reviewed and applied to staging; the remaining gates below still block authenticated ChatGPT use. Do not enable OAuth approvals until all of these are true:

- Encrypted off-site database and asset backups exist, and an isolated restore has been tested (`R06_1_PRODUCTION_ROLLOUT_AND_ROLLBACK_PLAN.md`).
- Production migration history is reconciled across both ledgers. The Drizzle ledger currently stops at migration 0006, while Supabase migration history records 0007–0015 (including multiple 0012 revisions and an 0014/0015 retry order). Do not run `npm run db:migrate` against Production until this split history is reconciled.
- The canonical identity crosswalk is clean: every active host/guest profile that will use MCP has exactly one active row with `id = supabase_uid`. The Edge Function and every new RPC fail closed otherwise.
- At least one real, published, verified, active-host-owned listing exists for meaningful catalogue tests.
- A reviewed OAuth client path exists for ChatGPT (pre-registered client or enabled DCR/CIMD), and the app routes `/oauth/consent` and `/settings/connections` are ready to deploy.
- Before approving a ChatGPT OAuth request, inspect `getAuthorizationDetails().scope`. Supabase advertises `phone` as a supported OIDC scope, and OpenAI documents that ChatGPT requests advertised OIDC scopes by default. Citiviser's consent policy intentionally rejects `phone` to avoid unnecessary phone-number disclosure. If the actual staged request includes `phone`, do not enable approval or silently allow it; escalate for an explicit data-sharing decision or a compatible identity-provider/scopes solution.

- The OpenAI plan/workspace supports the custom connector and write permissions you intend to offer. The branch's 21-tool listing/search and inquiry flows are not full host listing management or stay date-range booking.
- You have a maintenance window and the ability to roll back both the Edge Function and the Next.js deployment.

## 0.1 Critical: reconcile the two Production migration ledgers before any migration command

A read-only Production check on 18 December 2026 found two separate migration ledgers with materially different progress:

- `drizzle.__drizzle_migrations` contains seven rows; its newest `created_at` is `1791300000000`, which matches journal entry `0006_rls_performance_and_explicit_denies`.
- `supabase_migrations.schema_migrations` separately records 0007, 0008, 0009, 0010, 0011, several 0012 revisions, and MCP revisions 0013, 0015, and the 0014 retry.
- `db/migrator.ts` reads only `drizzle.__drizzle_migrations` and skips entries only when their journal `when` is less than or equal to the newest Drizzle `created_at`. It does not consult `supabase_migrations.schema_migrations`.

**STOP: do not run `npm run db:migrate`, `npx drizzle-kit migrate`, or `npm run db:push` against Production.** The runner would currently consider migrations 0007–0016 pending even though Supabase's separate history indicates that many of their effects are already present. Blindly replaying them risks duplicate or conflicting DDL; blindly inserting bookkeeping rows risks skipping SQL that was never applied.

Required reconciliation procedure:

1. Take a verified database backup and restore it into an isolated staging project.
2. Export both migration ledgers and the current schema/function definitions from that restore.
3. For every journal entry from 0007 onward, compare the exact migration SQL with the actual schema, indexes, grants, RLS policies, functions and data invariants. A Supabase history row alone is not proof that the corresponding Drizzle migration file ran byte-for-byte.
4. For migrations proven applied, calculate the SHA-256 from the exact repository file and reconcile the Drizzle row with the exact journal `when` value, after independent review. Do not fabricate hashes or timestamps.
5. For migrations proven absent, apply them on staging in journal order and verify them before considering Production.
6. Only after the Drizzle ledger is aligned and a second dry/replay verification shows no pending historical migrations should migrations 0016–0017 be considered for staging/Production release.

Migrations 0016–0017 are branch-only. Migration 0016 adds a canonical, active, email-verified host-owner requirement to `mcp_create_inquiry`. Migration 0017 adds the optional Custom Access Token Hook and an empty-by-default OAuth client allowlist that changes `aud` only for enabled exact client IDs. Both have PostgreSQL replay and behavior tests in CI; neither has been applied to Production.

## 1. Verify the candidate locally

From the repository root:

```sh
cd supabase/functions/mcp
npx --yes deno fmt --check index.ts domain.ts domain_test.ts media.ts media_test.ts protocol.ts protocol_test.ts
npx --yes deno lint index.ts domain.ts domain_test.ts media.ts media_test.ts protocol.ts protocol_test.ts
npx --yes deno check --frozen index.ts domain.ts domain_test.ts media.ts media_test.ts protocol.ts protocol_test.ts
npx --yes deno test --frozen domain_test.ts media_test.ts protocol_test.ts
cd ../../..
npx vitest run db/migrations/0012_mcp_rate_limit_and_actions.test.ts lib/oauthConsent.test.ts
npm run type-check
```

Do not use earlier historical test counts as release evidence. The current feature-branch GitHub Actions run and staging run are the required evidence for this revision.

## 2. Stage the database migration

Migrations `0012`–`0015` are applied to Production (0013–0015 on 18 December 2026). Migrations `0016_mcp_inquiry_verified_owner_gate.sql` and `0017_mcp_resource_audience_access_token_hook.sql` are feature-branch-only and not applied to Production. For a fresh environment, apply migrations in Drizzle journal order only after reviewing the schema baseline and both migration ledgers. For this existing Production project, do not run the normal Drizzle migrator until section 0.1 is completed. Test 0016 and 0017 in an isolated staging restore; migration 0017 must be followed by explicit Auth Hook enablement and real OAuth initial/refresh token verification. Take a verified backup before any Production application. The original 0012 instructions follow for reference.

This migration:

- creates the MCP rate-limit index and `consume_citiviser_mcp_rate_limit`;
- creates `mcp_create_inquiry`, `mcp_submit_quote`, `mcp_submit_utr`, `mcp_cancel_booking`, `mcp_confirm_booking`, `mcp_reject_utr`, and `mcp_save_preferences`;
- makes all of them `SECURITY INVOKER`, `SET search_path = ''`, executable only by `service_role`;
- verifies execute privileges and `prosecdef = false` at the end of the migration.

If the verification block raises, stop. Do not edit production grants to bypass it.

Then run staging workflow checks with sandbox accounts (never real guest data):

1. Guest creates an inquiry; verify the host notification and lead `status = new`.
2. Host quotes the inquiry; verify 48-hour expiry and guest notification.
3. Guest submits a syntactically valid test UTR; verify booking `utr_submitted`, advance = 20% rounded to whole rupees, and UTR ledger row `held`.
4. Reusing the same UTR fails; confirming/rejecting as a different user fails.
5. Host confirms; verify booking `confirmed`, `utr_verified = true`, lead `accepted`, guest notification.
6. Repeat with a second inquiry: host rejects UTR; verify booking `cancelled`, UTR ledger `rejected`, lead `quoted`, and that the same UTR cannot be reused.
7. Cancel a verified booking more than 72 hours before the event; verify 50% advance refund calculation and audit row.
8. Call a protected RPC directly as `anon` and `authenticated`; both must fail with permission denied.
9. Save preferences and confirm the users row and audit row update.
10. Send more requests than the per-tool limit; confirm the limiter returns `allowed = false` instead of throwing.

Rollback for staging: drop the eight functions and the `rate_limits_mcp_expiry_idx` index only after confirming no deployed caller depends on them. Do not delete `rate_limits` rows outside the `mcp:v1:%` namespace.

## 3. Deploy the Edge Function and set secrets

Deploy `supabase/functions/mcp` to the Supabase project (`ckdcdelruphylesnmwjv`) using the owner's CLI/session. The function keeps `verify_jwt = false` because the function performs its own issuer/audience/OAuth-client verification; do not expose it anonymously.

Set the required project secret **in the Supabase dashboard or with the owner's CLI** (never commit it):

- `MCP_ALLOWED_OAUTH_CLIENT_IDS`: JSON array of exact reviewed OAuth client IDs, for example `["<reviewed-chatgpt-client-id>"]`. Missing, empty, malformed, or non-array value disables every protected tool. Do not use wildcards or put user IDs here.
- `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE`: leave unset or `false`. Do not use this as the normal OAuth compatibility fix. Migration 0017 provides a client-specific resource-audience hook instead.

The Next.js consent UI uses a separate **Vercel environment variable**, not a Supabase Edge secret:

- `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false`: default and required until staging OAuth approval, denial, callback validation, grant revocation, and end-to-end guest/host tests pass. Only the owner may change it to `true` for the approved environment after those checks. Do not enable it merely to make the consent screen proceed.

Audience handling:

- The MCP server requires `aud` to equal `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` exactly (or a one-element array containing only that value). Do not accept generic or multi-audience tokens.
- Supabase's default OAuth token uses `aud=authenticated`. Migration 0017 adds `public.citiviser_mcp_access_token_hook(event jsonb)` and the empty-by-default `public.citiviser_mcp_oauth_resource_clients` allowlist. The hook changes only `aud`, only for `oauth`, `oauth_provider/authorization_code`, or `token_refresh` events where an exact `claims.client_id` row is `enabled=true`; password, OTP, anonymous and other auth methods keep their original claims even if a client_id is unexpectedly present.
- On staging, after applying migration 0017, register the reviewed ChatGPT OAuth client and insert its exact client ID into `public.citiviser_mcp_oauth_resource_clients` with `enabled=true`. Add the same exact ID to the Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS` as a JSON array. The two allowlists must match; no wildcard is permitted.
- In Supabase Dashboard, navigate to **Authentication → Hooks (Beta) → Custom Access Token** and select `pg-functions://postgres/public/citiviser_mcp_access_token_hook`. The migration grants only `supabase_auth_admin` SELECT on enabled allowlist rows and EXECUTE on the hook; browser roles and `service_role` are denied. Keep this hook off until it has been tested in staging.
- Test both initial OAuth authorization and token refresh. Verify `iss`, exact `aud`, `client_id`, `sub`, `exp`, `role`, `aal`, and session claims. Verify disabled/unlisted OAuth clients and ordinary website password sessions retain the original `aud=authenticated`. If refresh loses `client_id` or the custom `aud`, stop; do not enable production approval.
- Keep `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` unset/false. Do not weaken the resource audience check to work around hook errors.

After deploying the Edge Function and applying the approved migrations, verify in an unauthenticated check:

- `GET {MCP_URL}/oauth-protected-resource` returns the MCP resource and Supabase Auth issuer.
- `POST {MCP_URL}` initialize and tools/list succeed and list 21 tools with top-level `securitySchemes`.
- An anonymous tool call returns the `mcp/www_authenticate` challenge and no data.
- `OPTIONS {MCP_URL}` returns CORS 204 with the expected headers.
- `python3 scripts/mcp_live_smoke.py` passes against the deployed candidate.

## 4. Deploy the Next.js OAuth UI

Deploy the app containing:

- `app/oauth/consent/page.tsx` and `OAuthConsentClient.tsx`
- `app/settings/connections/page.tsx` and `OAuthConnectionsClient.tsx`
- `lib/oauthConsent.ts`
- `components/ConnectionBanner.tsx` (mounted in `app/application/layout.tsx`)

Confirm the public site serves `/oauth/consent` and `/settings/connections` at `https://citiviser.vercel.app` (or the configured base URL), and that Supabase Auth redirect URLs allow the consent callback used by the OAuth server.

In the Supabase dashboard, configure the OAuth server/client path:

- Register or enable the reviewed ChatGPT client; verify the exact redirect URI(s) ChatGPT uses.
- Discovery currently advertises neither `registration_endpoint` (DCR) nor CIMD. Use a manually pre-registered OAuth client unless fresh metadata proves otherwise. Register the exact callback URI ChatGPT displays in its MCP connector setup; do not guess or use a wildcard. Verify `client_id` matches both `MCP_ALLOWED_OAUTH_CLIENT_IDS` and the staging resource-client allowlist.
- Confirm discovery behavior for PKCE (S256 must be accepted; note if plain is still advertised), refresh tokens/offline access, and revocation.
- Test consent approve and deny as a real host and as a real guest; test grant revocation in `/settings/connections`.

## 5. Connect ChatGPT and run authenticated acceptance tests

Add the connector in ChatGPT with URL `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` and complete OAuth. Then test with staging/sandbox accounts:

- Connect succeeds; tools list all 21 tools; `get_my_preferences` and `get_host_listings` return only the connected user's data. `get_venue_media` returns only validated Cloudinary image payloads for eligible listings; `get_guest_payment_instructions` returns UPI instructions only for the owning guest's active, quoted, unexpired inquiry. `request_venue_claim` may submit a legal-owner request only; verify it creates an append-only request and audit event without changing owner UID, role, host flag, verification or publication state, and that duplicate pending requests are rejected.
- A guest creates an inquiry, sees it in `get_my_inquiries`, then a different guest cannot read or act on it.
- The owning host sees the inquiry in `get_host_inquiries` and sends a quote; a different host cannot quote it.
- Guest submits a test UTR; duplicate UTR and mismatched venue/lead fail; booking appears in `get_my_bookings` and host `get_host_bookings`.
- Host confirms only after checking the UTR; guest sees `confirmed` and UTR-verified state.
- Confirm/reject/cancel by the wrong user fails. Reject returns the lead to `quoted`; cancelled/rejected UTRs cannot be reused.
- Prompt-injection checks: model must not accept actor IDs, roles, or payment claims from tool arguments. Confirm the server ignores them because they are not schema fields.
- Token checks: inspect the access-token claims (issuer, `aud`/resource, `client_id`, expiry, scopes). Test refresh and revocation; revoked tokens must stop working.
- Check logs for secrets, tokens, full guest contact details, and UTRs. Rate-limit and error messages must not leak them.

## 6. Rollback

- Edge rollback: redeploy the previous known-good function version; keep the new DB functions unused. Browser roles cannot execute them, so leaving them is lower risk than dropping during an incident.
- OAuth rollback: remove the new client ID from `MCP_ALLOWED_OAUTH_CLIENT_IDS` or unset it to disable all protected tools; revoke ChatGPT grants in Supabase Auth/dashboard and `/settings/connections` as needed.
- App rollback: redeploy the previous Next.js build; OAuth consent routes stop being reachable if the old build did not include them.
- Database rollback: only after incident review, drop the 0012 functions/index with a reviewed down-migration; do not delete audit rows or `utr_ledger` rows that record real actions.
- After any rollback, re-run `scripts/mcp_live_smoke.py` and verify anonymous denial, tool list truthfulness, and that no old write path remains callable.


## 8. Additional 0013 migration gate — mandatory before release

Migration 0013_mcp_numeric_auth_and_lock_order.sql is new and has NOT been applied to Production. It must first be applied to a disposable/staging database whose schema and live RPC definitions match the target. Its exact-source patches intentionally raise an exception if any target function text differs. Verify all of the following before production rollout:

1. Inspect pg_get_functiondef for mcp_submit_utr, mcp_cancel_booking, mcp_submit_quote, mcp_confirm_booking and mcp_reject_utr against the patch anchors. Do not edit migration 0012 or mark it as applied to bypass a mismatch.
2. Execute a guest UTR submission with synthetic host quote and booking records using valid text amounts; test malformed, exponent, comma-separated, negative, zero, over-precision and over-limit amount strings.
3. Execute host quote, confirm and reject attempts for customer, unverified-email, deleted, duplicate-crosswalk and non-owner identities; each must fail without changing workflow rows.
4. Race guest UTR submission against guest cancellation and host confirmation/rejection for the same venue/lead/booking. Verify venue → lead → booking lock order, no deadlocks, no double booking, idempotent UTR-ledger behavior, and exactly-once audit/notification effects.
5. Verify helper privileges: only service_role may execute it; PUBLIC, anon and authenticated must be denied.
6. Re-run app booking integration tests and the migration contract suite, then perform a restore/rollback rehearsal.

The migration is a Drizzle-journal entry only on this branch until deployed in order. Production stays on the previous migration state until a separate reviewed production rollout.


## 9. Additional 0014 venue-claim request gate — mandatory before release

Migration `0014_mcp_venue_claim_requests.sql` and tool `request_venue_claim` add only the claimant request step. This migration is applied to Production (18 December 2026). For new environments, apply it to a disposable/staging database first and execute `tests/migrations/0014_mcp_venue_claim_request_behavior.sql`. Verify the canonical UID crosswalk, current Auth email confirmation, owner-only declaration, venue-first lock, active-booking and active-inquiry rejection, duplicate pending-claim rejection, append-only moderation/audit rows, and service_role-only function execute grant. Confirm the RPC cannot update `venues` or `users`. Keep the existing `reviewVenueClaimRequest` administrator workflow as the only ownership-transfer path; never expose approval/evidence-review fields to ChatGPT.


## Production smoke activation gate

The scheduled/main-branch read-only smoke compares Production with the expected 21-tool contract. Production now runs the 21-tool Edge Function version 13 and the live smoke passes when run manually. The GitHub Actions `live-smoke` job still runs only when the repository variable `CITIVISER_MCP_PRODUCTION_SMOKE_ENABLED=true` is set; the variable has not been set from this workspace. This is separate from the Vercel consent flag `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` (unset/false) and the Supabase secret `MCP_ALLOWED_OAUTH_CLIENT_IDS` (unset).


## 10. Migration 0015 inquiry verified gate — applied 18 December 2026

`db/migrations/0015_mcp_inquiry_verified_gate.sql` adds `v_venue.verified IS NOT TRUE` to `mcp_create_inquiry` so MCP never accepts inquiries for unverified listings. The patch is idempotent, reasserts service-role-only execute, and verifies the gate in Production. PGlite replay of 0000–0009 plus 0012–0015 passed 29 checks including rejection of an unverified listing and the request-only claim flow.

## 12. Migration 0017 — resource-bound Supabase OAuth access tokens

Supabase's OAuth Server documentation now explicitly supports setting a third-party `aud` claim with a Custom Access Token Hook. Migration `0017_mcp_resource_audience_access_token_hook.sql` implements this for Citiviser, but it is branch-only until staging validation and release approval.

Staging procedure after ledger reconciliation and backup:

1. Apply migration 0017 after 0016 in journal order on the restored staging project.
2. Register a dedicated OAuth client for the ChatGPT integration. Use the exact redirect URI provided by ChatGPT's connector flow. Prefer a public client (`token_endpoint_auth_method=none`) only if ChatGPT supports it; otherwise use a supported confidential method and store the client secret only in the ChatGPT connection UI/secret manager.
3. Insert the exact new client ID into `public.citiviser_mcp_oauth_resource_clients` with `enabled=true`. This table starts empty; do not insert a guessed ID or wildcard.
4. Add the same exact client ID to the Supabase Edge Function secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`, e.g. JSON array `["<exact-client-id>"]`.
5. In **Authentication → Hooks (Beta) → Custom Access Token**, select `pg-functions://postgres/public/citiviser_mcp_access_token_hook`. Enable only in staging initially.
6. Complete a real OAuth authorization-code + PKCE S256 flow. Verify the access token has the exact MCP audience, expected Supabase issuer, exact client ID, correct subject and expiry, and the remaining standard claims. Do not paste access tokens into logs or tickets.
7. Refresh the token and verify the exact MCP audience remains. Also test an unlisted OAuth client, a disabled allowlist row and a normal password-based Citiviser website session; their audience must remain `authenticated` and MCP must reject them.
8. Revoke the grant and verify all subsequent MCP calls using the revoked token fail. Supabase discovery currently has no standard `revocation_endpoint`, so verify revocation through the actual Supabase OAuth grant/session lifecycle and Citiviser connected-app UI rather than assuming an RFC endpoint exists.
9. Keep the Vercel consent approval flag false until approve, deny, callback, token refresh and revocation tests pass. Repeat tests with both guest and host staging identities after their canonical profile mappings are verified.

Do not enable `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` as a workaround. If this custom hook fails or changes non-MCP tokens, disable it in staging, inspect Auth logs and keep protected tools unavailable until fixed.

## 11. Observed 18 December 2026 deployment state

- Supabase Edge Function `mcp` version 13: ACTIVE, `verify_jwt=false`, `import_map=true` (`deno.json`).
- Live smoke: 0 failures; 3 warnings: no `registration_endpoint` (DCR), no `client_id_metadata_document_supported` (CIMD), plain PKCE advertised alongside S256.
- Production migrations applied and tracked: `0013_mcp_numeric_auth_and_lock_order`, `0015_mcp_inquiry_verified_gate`, `0014_mcp_venue_claim_requests_retry` (the rollout name for migration 0014).
- Production RPC verification: all nine `mcp_*` / `citiviser_mcp_parse_amount` functions are `SECURITY INVOKER`, deny anon/authenticated execute, allow service_role execute, and include the expected guards.
- Vercel: branch preview deployment of `858cd20` serves `/oauth/consent` and `/settings/connections` with HTTP 200; `https://citiviser.vercel.app` still returns 404 for both. The branch is 107 commits ahead of `main` (`499880e`) and 0 behind.
- Supabase auth config: `oauth_server_enabled=true`, `oauth_server_allow_dynamic_registration=false`, `oauth_server_authorization_path="/oauth/consent"`, `site_url=https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/` (redirects to `citiviser.vercel.app`). `auth.oauth_clients` and `auth.oauth_consents` were empty; `MCP_ALLOWED_OAUTH_CLIENT_IDS` is not set.
- Production data blockers remain: 0 venues; only 2 of 13 active profiles are canonical `id = supabase_uid`; 0 canonical active hosts. Authenticated catalogue/booking acceptance requires staging data or owner-approved data reconciliation.

