# Citiviser ChatGPT/MCP deployment runbook

**Candidate:** PR #132, branch `fix/mcp-env-bound-resource-2026-12-18`; latest code-bearing commit `a05a3c65479a438139e7f53904cf17084ea1290a` (later commits refresh documentation).  
**Endpoint:** `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`  
**Verified status (18 December 2026, 19:38 IST):** Production Edge Function v14 (21 tools) is active; migrations 0013–0017 are applied and the Drizzle ledger has 18 verified entries through 0017. Production OAuth authorization-server discovery returns HTTP 200 and advertises authorization-code and refresh grants, `offline_access`, S256 PKCE and public-client authentication; however, no reviewed client is allowlisted, the Custom Access Token Hook is not enabled, and authenticated MCP/OAuth flows remain untested. A trusted-`main` Production smoke (run 50266293528) passed the public protocol contract, all 21 tool descriptors and all 21 anonymous denials, with three warnings (no DCR, no CIMD, and `plain` also advertised for PKCE). Free staging project `Citiviser-Free-Staging` (`rbvwlvvnznndtrmlrxeb`, Mumbai) has migrations 0000–0018, 19 unique Drizzle hashes, and active MCP Edge Function v3; all five deployed Edge source/config files exactly match PR #132 source. Its live smoke passed all 21 descriptors and anonymous denials with zero failures and one expected warning: staging OAuth Server discovery is HTTP 404 until enabled. Staging is a blank schema replay, not a Production restore. Latest code-bearing PR #132 commit is `a05a3c65479a438139e7f53904cf17084ea1290a` (later commits are documentation-only); CI run 50312243400 passed all six jobs (119 Playwright tests passed, one skipped), and MCP run 50312243389 passed Deno validation and staging smoke; the Production smoke is intentionally skipped on PRs after the CI trust-boundary correction. The matching Vercel Preview deployment is READY, but Preview SSO still prevents public consent callbacks. Remaining blockers: enable and validate staging OAuth Server/client/hook, provide a publicly reachable isolated staging consent surface without weakening SSO, complete real OAuth and guest/host acceptance tests, and execute an encrypted Production backup plus isolated restore rehearsal. The current ChatGPT Free/Android client cannot connect to a custom remote MCP server.

This runbook covers the owner-only steps that cannot be completed from the source workspace. Do not skip staging or backups.

## 0. Prerequisites and go/no-go

Production Edge Function v14 and migrations 0013–0017 are deployed. Production OAuth discovery is HTTP 200, but no MCP OAuth client is allowlisted and the Custom Access Token Hook is not enabled. Staging has migrations 0000–0018 and Edge Function v3; migration 0018 remains staging-only. CI run 50312243400 passed all six jobs and MCP staging run 50312243389 passed its public protocol checks. Real authorization-code/PKCE, refresh, consent approve/deny, revocation, and authenticated business flows have not been tested because the staging OAuth Server is off and Preview SSO blocks public callbacks. Do not enable Production OAuth approvals until all of these are true:

- Encrypted off-site database and asset backups exist, and an isolated restore has been tested (`R06_1_PRODUCTION_ROLLOUT_AND_ROLLBACK_PLAN.md`).
- Production migration history is reconciled through 0017: the Drizzle ledger has 18 distinct, verified hashes and its sequence is aligned. Do not replay historical migrations. Migration 0018 is a new forward migration and remains staging-only pending backup/restore, OAuth tests and separate Production approval.
- The canonical identity crosswalk is clean: every active host/guest profile that will use MCP has exactly one active row with `id = supabase_uid`. The Edge Function and every new RPC fail closed otherwise.
- At least one real, published, verified, active-host-owned listing exists for meaningful catalogue tests.
- A reviewed OAuth client path exists for ChatGPT (pre-registered client or enabled DCR/CIMD), and the app routes `/oauth/consent` and `/settings/connections` are ready to deploy.
- Before approving a ChatGPT OAuth request, inspect `getAuthorizationDetails().scope`. Supabase advertises `phone` as a supported OIDC scope, and OpenAI documents that ChatGPT requests advertised OIDC scopes by default. Citiviser's consent policy intentionally rejects `phone` to avoid unnecessary phone-number disclosure. If the actual staged request includes `phone`, do not enable approval or silently allow it; escalate for an explicit data-sharing decision or a compatible identity-provider/scopes solution.

- ChatGPT custom remote MCP connections are supported on Business and Enterprise/Edu workspaces on ChatGPT web, not on Free or the mobile app. The current ChatGPT account is Free/Android, so use an independent MCP client for validation unless an eligible workspace is available. The branch's 21-tool listing/search and inquiry flows are not full host listing management or stay date-range booking.
- You have a maintenance window and the ability to roll back both the Edge Function and the Next.js deployment.

## 0.1 Critical: reconcile the two Production migration ledgers before any migration command

An initial Production audit found divergent migration ledgers. That reconciliation has since been completed and independently rechecked:

- `drizzle.__drizzle_migrations` now contains 18 rows with 18 distinct hashes, ending at journal timestamp `1797585000000` (migration 0017).
- The corresponding exact SQL hashes and journal timestamps were reconciled only after verifying the actual schema effects of migrations 0007–0017; the Drizzle sequence is aligned.
- Supabase migration history separately records the deployed SQL/migration operations.
- `db/migrator.ts` reads the Drizzle ledger and uses the newest journal timestamp to skip migrations.

The earlier ledger divergence is resolved through 0017. **Do not run a Production migration command until the next forward migration is separately reviewed, backed up and approved.** Migration 0018 is staging-only at this point.

Required reconciliation procedure:

1. Take a verified database backup and restore it into an isolated staging project.
2. Export both migration ledgers and the current schema/function definitions from that restore.
3. For every journal entry from 0007 onward, compare the exact migration SQL with the actual schema, indexes, grants, RLS policies, functions and data invariants. A Supabase history row alone is not proof that the corresponding Drizzle migration file ran byte-for-byte.
4. For migrations proven applied, calculate the SHA-256 from the exact repository file and reconcile the Drizzle row with the exact journal `when` value, after independent review. Do not fabricate hashes or timestamps.
5. For migrations proven absent, apply them on staging in journal order and verify them before considering Production.
6. The Production ledger is aligned through 0017. The new Free staging project is a blank schema replay environment, not a restore of Production. Migration 0018 was applied there and verified through PostgreSQL 16 schema replay and hook behavior tests.

Migration 0016 adds a canonical, active, email-verified host-owner requirement to `mcp_create_inquiry`; migration 0017 creates the optional Custom Access Token Hook and empty-by-default exact client allowlist; migration 0018 derives the resource audience from the token's signed Supabase issuer. Migrations 0016 and 0017 are applied to Production; migration 0018 is staging-only. Do not apply 0018 to Production until a verified backup/restore and real OAuth initial/refresh tests are complete.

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

Production has migrations 0012–0017 applied and its Drizzle ledger reconciled through 0017. Staging has migrations 0000–0018 in a new empty Free project (not a restore). Migration 0018 is staging-only. For the existing Production project, do not run a normal migration command for 0018 until a verified backup/restore, review, real OAuth initial/refresh validation, and release approval are complete. Do not enable the Auth Hook merely because the SQL migration is present.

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
- `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE`: leave unset or `false`. Do not use this as the normal OAuth compatibility fix. Migrations 0017–0018 provide a client-specific, environment-bound resource-audience hook instead.

The Next.js consent UI uses a separate **Vercel environment variable**, not a Supabase Edge secret:

- `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false`: default and required until staging OAuth approval, denial, callback validation, grant revocation, and end-to-end guest/host tests pass. Only the owner may change it to `true` for the approved environment after those checks. Do not enable it merely to make the consent screen proceed.

Audience handling:

- The MCP server requires `aud` to equal the exact resource URI derived from the active Supabase project origin (or a one-element array containing only that value). Production resolves to `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`; staging resolves to its own project URI. Do not accept generic or multi-audience tokens.
- Supabase's default OAuth token uses `aud=authenticated`. Migration 0017 adds `public.citiviser_mcp_access_token_hook(event jsonb)` and the empty-by-default `public.citiviser_mcp_oauth_resource_clients` allowlist. Migration 0018 changes the hook to derive `aud` from the signed Supabase `iss` claim, after validating the canonical project issuer form. The hook changes only `aud`, only for OAuth authorization-code or refresh events with an exact enabled `claims.client_id`; password and other non-OAuth methods keep their original claims.
- On staging, after applying migrations 0017 and 0018, insert an exact reviewed OAuth client ID into the allowlist with `enabled=true` and configure the same exact ID in the Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`. No wildcard or guessed ID is permitted; currently the staging allowlist is empty and the hook is not enabled.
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

Migration `0013_mcp_numeric_auth_and_lock_order.sql` was applied to Production on 18 December 2026 and is included in the current validated baseline. Its exact-source patch tests passed in the current CI replay. The following checks describe the behavior that remains covered by regression tests and must be rerun if this migration is changed:

1. Inspect pg_get_functiondef for mcp_submit_utr, mcp_cancel_booking, mcp_submit_quote, mcp_confirm_booking and mcp_reject_utr against the patch anchors. Do not edit migration 0012 or mark it as applied to bypass a mismatch.
2. Execute a guest UTR submission with synthetic host quote and booking records using valid text amounts; test malformed, exponent, comma-separated, negative, zero, over-precision and over-limit amount strings.
3. Execute host quote, confirm and reject attempts for customer, unverified-email, deleted, duplicate-crosswalk and non-owner identities; each must fail without changing workflow rows.
4. Race guest UTR submission against guest cancellation and host confirmation/rejection for the same venue/lead/booking. Verify venue → lead → booking lock order, no deadlocks, no double booking, idempotent UTR-ledger behavior, and exactly-once audit/notification effects.
5. Verify helper privileges: only service_role may execute it; PUBLIC, anon and authenticated must be denied.
6. Re-run app booking integration tests and the migration contract suite, then perform a restore/rollback rehearsal.

Migration 0013 is applied and recorded in Production. Migration 0018 is the only new migration in this PR and remains staging-only until the OAuth and backup gates pass.


## 9. Additional 0014 venue-claim request gate — mandatory before release

Migration `0014_mcp_venue_claim_requests.sql` and tool `request_venue_claim` add only the claimant request step. This migration is applied to Production (18 December 2026). For new environments, apply it to a disposable/staging database first and execute `tests/migrations/0014_mcp_venue_claim_request_behavior.sql`. Verify the canonical UID crosswalk, current Auth email confirmation, owner-only declaration, venue-first lock, active-booking and active-inquiry rejection, duplicate pending-claim rejection, append-only moderation/audit rows, and service_role-only function execute grant. Confirm the RPC cannot update `venues` or `users`. Keep the existing `reviewVenueClaimRequest` administrator workflow as the only ownership-transfer path; never expose approval/evidence-review fields to ChatGPT.


## Production smoke activation gate

The scheduled/main-branch read-only smoke compares Production with the expected 21-tool contract. Production runs Edge Function v14. Trusted-`main` smoke run 50266293528 passed; future main/scheduled executions remain gated by the repository variable `CITIVISER_MCP_PRODUCTION_SMOKE_ENABLED=true`. This is separate from the Vercel consent flag `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false` and the Supabase Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`, which remains unset.


## 10. Migration 0015 inquiry verified gate — applied 18 December 2026

`db/migrations/0015_mcp_inquiry_verified_gate.sql` adds `v_venue.verified IS NOT TRUE` to `mcp_create_inquiry` so MCP never accepts inquiries for unverified listings. The patch is idempotent, reasserts service-role-only execute, and verifies the gate in Production. PGlite replay of 0000–0009 plus 0012–0015 passed 29 checks including rejection of an unverified listing and the request-only claim flow.

## 12. Migrations 0017–0018 — resource-bound Supabase OAuth access tokens

Supabase's OAuth Server documentation now explicitly supports setting a third-party `aud` claim with a Custom Access Token Hook. Migration `0017_mcp_resource_audience_access_token_hook.sql` creates the exact-client allowlist and hook. Migration `0018_mcp_project_bound_oauth_resource_audience.sql` derives the resource from the signed issuer so staging and Production cannot share the wrong audience. Both are in the reviewed candidate; 0018 is applied to Free staging but not Production.

Staging procedure after ledger reconciliation and backup:

1. Staging already has migrations 0017 and 0018 applied in journal order on the newly created blank Free project; it is not a restored Production database. The OAuth Server currently returns 404 because it is not enabled. Enable it manually in the staging project's Dashboard → Authentication → OAuth Server (keep dynamic registration off), then rerun the public staging smoke.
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

- Supabase Production Edge Function `mcp` version 14: ACTIVE, `verify_jwt=false`, import map enabled. Staging Edge Function `mcp` version 2: ACTIVE, `verify_jwt=false`, project-bound issuer/resource derivation.
- Live smoke: 0 failures; 3 warnings: no `registration_endpoint` (DCR), no `client_id_metadata_document_supported` (CIMD), plain PKCE advertised alongside S256.
- Production migrations applied and tracked through `0017`: `0013_mcp_numeric_auth_and_lock_order`, `0014_mcp_venue_claim_requests` (applied under retry rollout name), `0015_mcp_inquiry_verified_gate`, `0016_mcp_inquiry_verified_owner_gate`, `0017_mcp_resource_audience_access_token_hook`.
- Production RPC verification: all nine `mcp_*` / `citiviser_mcp_parse_amount` functions are `SECURITY INVOKER`, deny anon/authenticated execute, allow service_role execute, and include the expected guards.
- Vercel: Production deployment from merge commit `9ed410296f697d8681e8d9ed9501485a65ba5534` is READY and the consent/connections routes were previously verified HTTP 200. Project-level SSO protection is enabled for all Preview deployments, so the staging Preview consent URL is not publicly reachable. The latest PR head does not have a new Vercel build: the Vercel Free daily deployment API quota was exhausted (HTTP 402); no billing/security settings were changed.
- OAuth configuration: staging OAuth discovery currently returns HTTP 404 because its Supabase OAuth 2.1 Server is disabled. The Production Vercel approval flag is false in all targets; no reviewed ChatGPT client ID or `MCP_ALLOWED_OAUTH_CLIENT_IDS` value is registered. The historical Production `site_url` snapshot above is not treated as current until rechecked in the dashboard.
- Production data blockers remain: 0 venues; only 2 of 13 active profiles are canonical `id = supabase_uid`; 0 canonical active hosts. Authenticated catalogue/booking acceptance requires staging data or owner-approved data reconciliation.



## 13. Free staging execution addendum — 18 December 2026

- Created Supabase Free project `Citiviser-Free-Staging` in Atlas, Mumbai (`ap-south-1`), ref `rbvwlvvnznndtrmlrxeb`. It is a blank project, not a clone or backup of Production.
- Replayed migrations 0000–0018. Migration 0011's `CREATE INDEX CONCURRENTLY` was executed as standalone autocommit SQL because PostgreSQL forbids it inside a transaction. Its resulting index was verified valid.
- Reconciled the staging Drizzle ledger to 19 entries / 19 unique SHA-256 hashes, through the journal timestamp for migration 0018; IDs and sequence are aligned.
- Verified 15/15 public tables have RLS. MCP helper/tool RPCs are `SECURITY INVOKER`, fixed empty `search_path`, and service_role-only. The OAuth hook has a fixed empty search path, is invoker-only, and only `supabase_auth_admin` has execute access; `service_role`, `anon`, and `authenticated` cannot execute it. The allowlist has zero rows.
- Deployed MCP Edge Function v3 to staging with `verify_jwt=false` and import map enabled. Its five deployed source/config files (`index.ts`, `protocol.ts`, `media.ts`, `domain.ts`, `deno.json`) exactly match the PR branch source; the handler derives its issuer and resource identifier from the active `SUPABASE_URL`.
- Read-only staging protocol smoke: CORS preflight, protected-resource metadata, `initialize`, initialization notification, all 21 tool descriptors, all 21 anonymous denial challenges, unsupported GET, malformed JSON and invalid JSON-RPC passed. OAuth discovery returned HTTP 404 because the Supabase OAuth 2.1 Server is disabled in staging; this is a configuration blocker, not a failing MCP transport/tool-list test.
- Manual owner step: enable **Authentication → OAuth Server** on the staging project, keeping dynamic registration disabled. Supabase currently documents the OAuth 2.1 Server as available on all plans with no separate charge; MAU usage still counts against the project quota. Then rerun the staging smoke and verify S256, issuer, authorization/token endpoints and JWKS.
- CI run [50312243400](https://github.com/AbhijeetJain4075/Citiviser/actions/runs/50312243400) passed all six jobs, including 119 Playwright E2E tests (one skipped), PG16/17 migration contracts, full schema replay, app validation and Deno MCP validation. MCP workflow [50312243389](https://github.com/AbhijeetJain4075/Citiviser/actions/runs/50312243389) passed Deno validation and staging live protocol smoke; staging smoke had zero failures and one expected warning (OAuth Server disabled). Trusted-`main` Production smoke [50266293528](https://github.com/AbhijeetJain4075/Citiviser/actions/runs/50266293528) passed the public protocol and anonymous-denial checks with three warnings (no DCR, no CIMD, and `plain` also advertised for PKCE).
- No real OAuth client was registered, no allowlist entries or Edge secrets were configured, no Custom Access Token Hook was enabled, and no real authorization-code/refresh/revocation flow was executed. This is intentionally fail-closed.
- Before pausing the staging project, complete available read-only verification and preserve the CI evidence. Pausing it stops its Edge Function/API until restored; it does not create a backup or replace the required encrypted off-site Production backup and tested restore.


## 14. Current environment and access blockers — 18 December 2026

- Staging OAuth Server: HTTP 404 at the OAuth metadata endpoint. In Supabase Dashboard for `Citiviser-Free-Staging` (`rbvwlvvnznndtrmlrxeb`), enable **Authentication → OAuth Server** and keep dynamic client registration disabled. Set the authorization path to `/oauth/consent`. The feature is documented as free during beta on all Supabase plans; MAU usage still counts against project quota.
- Preview callback limitation: Vercel project SSO protection is enabled for `deploymentType=preview`. OAuth providers cannot send an unauthenticated user through that protected Preview consent page. Do not disable SSO project-wide or expose a bypass token. A publicly reachable, isolated staging consent deployment/domain is required before real authorization tests.
- Vercel deployment quota: the Vercel API returned HTTP 402 `api-deployments-free-per-day` after more than 100 deployment operations in the daily window. The latest PR head therefore has no corresponding Vercel build. Do not retry deployment through another route or enable billing to bypass the limit; wait for the normal free quota to reset.
- Production remains fail-closed: `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED=false`; no reviewed client is in the resource allowlist; migration 0018 remains staging-only. Do not enable the consent feature flag or apply migration 0018 to Production yet.
- ChatGPT plan limitation: the current account is Free and the app is being used on Android. OpenAI's current documentation limits custom remote MCP connections to Business and Enterprise/Edu workspaces on ChatGPT web. Do not assume this server can be connected from the current account/device; use an independent MCP client for acceptance until an eligible workspace is available.
- Production data readiness is separate from protocol readiness: there are no published venues, no canonical active host crosswalk, and no guest/host booking fixtures. Business-flow acceptance must use a deliberately prepared staging dataset after identity mapping; do not fabricate Production records to make tests pass.


## 15. Fresh Production audit and release status — 18 December 2026

Read-only verification against the live Production project (ckdcdelruphylesnmwjv) reconfirmed: PostgreSQL 17.6; project ACTIVE_HEALTHY; MCP Edge Function v14 active with verify_jwt=false; 15/15 public tables have RLS; 34 public RLS policies; eight mcp_* RPCs are SECURITY INVOKER, use an empty fixed search_path, deny anon and authenticated EXECUTE, and grant EXECUTE to service_role; OAuth resource-client allowlist contains zero rows. The access-token hook exists and only supabase_auth_admin can execute it. The Production database currently contains 13 application profiles and 5 Auth users; venues, leads and bookings are all zero. No Production data or Auth configuration was modified by this audit.

The latest code-bearing PR #132 commit is a05a3c65479a438139e7f53904cf17084ea1290a; subsequent commits refreshed documentation only. GitHub CI run 50312243400 and MCP workflow 50312243389 both completed successfully. The Vercel Preview for the code-bearing commit is READY; project-level Preview SSO remains enabled. PR #132 remains a draft and is not merged.

### Backup limitation and exact acceptance evidence

The Supabase Free project does not have the paid-plan scheduled-backup facility. The official CLI supabase db dump workflow requires the database connection string and Docker; the CLI applies Supabase-specific filtering and excludes managed schemas such as auth and storage by default. Therefore, a successful app-schema dump alone must not be labelled a complete project backup. Storage object bytes, Auth provider settings, Edge Function source/secrets, Vercel environment variables, OAuth registrations, DNS and deployment configuration need separately inventoried recovery procedures.

Before Production migration 0018 or enabling the Production Custom Access Token Hook, obtain a database backup with an explicitly documented scope, store it encrypted outside the project, record its SHA-256 and byte size, and perform a restore into an isolated target. Compare table/row counts, schema objects, indexes, constraints, RLS policies, grants, functions, Auth identity records where included, and representative application data. Separately verify recovery of Storage objects and deployment/Auth configuration. A backup is accepted only when the restore succeeds and the differences are explained. Do not use the blank staging schema replay as restore evidence.

Current execution limitation: the connected Supabase tools expose SQL, migrations, project and Edge Function operations, but no database export/download or Auth dashboard configuration action. The owner must provide a secure database connection path and run the documented backup/export from a trusted machine or approved runner; never paste the database password or access token into chat, GitHub issues, logs or source files. The Production release remains blocked until that evidence exists.

## 16. Free-plan Production backup procedure (operator-run; not yet executed)

### Inventory observed on 18 December 2026

- Production has 5 Auth users, 6 Auth identities and 2 Auth sessions.
- Production has 0 Storage buckets and 0 Storage objects at audit time.
- No custom triggers on `auth` tables and no custom Storage RLS policies were found.
- These counts are a point-in-time inventory, not a backup or restore proof.

### Logical database export

Supabase Free does not include scheduled backups. Use the official Supabase CLI v3 `db dump` commands from a trusted workstation or approved private runner. CLI v3 requires an explicit `--remote` target. Obtain the Production connection string from the Supabase Dashboard Connect panel and keep it only in a protected environment variable; do not paste it into chat, shell history, workflow logs, repository files or command arguments recorded by process monitors.

Use a Session Pooler connection string if the runner is IPv4-only. Set `SUPABASE_DB_URL` as a masked secret in the runner environment. Install and verify Supabase CLI v3, `age`, and `sha256sum` first. Configure `BACKUP_AGE_RECIPIENT` with the public age recipient whose private key is held separately by the recovery custodian.

```bash
set +x
set -euo pipefail
umask 077
: "${SUPABASE_DB_URL:?Set the Production DB connection string in the secret environment}"
: "${BACKUP_AGE_RECIPIENT:?Set the approved age public recipient}"
command -v supabase >/dev/null
command -v age >/dev/null
command -v sha256sum >/dev/null
supabase --version
OUT="citiviser-production-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -m 700 "$OUT"
supabase db dump --remote="$SUPABASE_DB_URL" --role-only | age -r "$BACKUP_AGE_RECIPIENT" -o "$OUT/roles.sql.age"
supabase db dump --remote="$SUPABASE_DB_URL" -f "$OUT/schema.sql"
age -r "$BACKUP_AGE_RECIPIENT" -o "$OUT/schema.sql.age" "$OUT/schema.sql"
shred -u "$OUT/schema.sql" 2>/dev/null || rm -f "$OUT/schema.sql"
supabase db dump --remote="$SUPABASE_DB_URL" --data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes | age -r "$BACKUP_AGE_RECIPIENT" -o "$OUT/data.sql.age"
sha256sum "$OUT"/*.age > "$OUT/SHA256SUMS"
age -r "$BACKUP_AGE_RECIPIENT" -o "$OUT/SHA256SUMS.age" "$OUT/SHA256SUMS"
rm -f "$OUT/SHA256SUMS"
```

Do not treat command exit status alone as proof: check that each encrypted artifact is non-empty, decrypt into a protected temporary location, verify its checksum, and inspect SQL headers/expected object sections without publishing any contents. The above stream-encrypts role and data dumps; schema is briefly written as plaintext before encryption because the CLI `-f` option is used. Run this on encrypted local storage with restrictive permissions and promptly remove plaintext. A hardened operator may instead pipe CLI stdout to `age` after validating the CLI's stdout behavior on a disposable database.

### Scope limitations that must be handled separately

- `supabase db dump` excludes Supabase-managed schemas such as `auth` and `storage` by default. It also does not include custom roles unless `--role-only` is used.
- The Auth inventory is sensitive: `auth.users` and `auth.identities` contain identity information and password hashes; sessions contain refresh-token material. Export only the minimum necessary, encrypt immediately, restrict access and retention, and do not attempt to restore Auth internals by blindly replaying managed-schema dumps.
- Storage object bytes are not included in database dumps. Production currently has zero buckets and zero objects, so no object payload export is presently required; re-inventory immediately before backup.
- Supabase Auth provider settings, OAuth app registrations, the Custom Access Token Hook enablement, project secrets, Edge Function deployments/secrets, Vercel environment variables, SSO settings and DNS are control-plane configuration, not part of the Postgres dump. Record them through a redacted configuration inventory and restore them separately.
- The project has no scheduled Free-plan backups. A manually generated dump is not a verified recovery point until it has been restored and compared in an isolated target.

### Restore acceptance

Do not restore Production data into the existing staging project without explicit approval: it contains a separate schema test environment and a Production restore would overwrite it and copy personal data. Use an isolated target approved for that purpose. Before restore, inspect the SQL and target defaults; Supabase warns that default privileges on a new project can grant more than the source dump. Revoke unsafe target defaults before schema restore, then restore roles/schema/data using the official Supabase CLI migration guide. Compare all public table counts, schema objects, RLS, grants, policies, functions, indexes, sequences, migration ledger and representative records. Record excluded Auth/control-plane objects and explain how they are recovered. Preserve encrypted artifacts and the restore report outside the project.

Official references: Supabase CLI `db dump` and flags (https://supabase.com/docs/reference/cli/supabase-config); backup/restore guide (https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore); Free-plan backup FAQ (https://supabase.com/kb/faqs/platform/free-plan-backups); Auth user export guidance (https://supabase.com/docs/guides/auth/managing-user-data).

Status: this is an operator runbook only. No Production dump, Auth export, restore, or data movement was performed by the connected tools.