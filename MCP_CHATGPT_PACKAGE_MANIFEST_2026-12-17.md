# Citiviser ChatGPT/MCP package manifest — 2026-12-17

This archive is a **source deployment package**, not an installable ChatGPT plugin zip. ChatGPT connects to a remote MCP server URL over OAuth.

**Current Production status (verified 19 December 2026):** Supabase project `Citiviser` (`ckdcdelruphylesnmwjv`, Seoul, PostgreSQL 17.6.1) is `ACTIVE_HEALTHY`. Production migration 0018 (`20261219141934 / mcp_project_bound_oauth_resource_audience`) is present in Supabase migration history. Edge Function `mcp` version 15 is `ACTIVE`, exposes 21 tools, uses `verify_jwt=false` with import map enabled, and has deployment fingerprint `5c4ff6c37b26c9bc6ae68fd3aea41e81f9d6612f3cba8912cbf414d79c47e593`. The Custom Access Token Hook function exists with restricted grants, but Auth dashboard enablement is not confirmed and must remain off. The Production OAuth client allowlist has 0 rows / 0 enabled clients; actual Edge secret values cannot be inspected through the connected tools. No authenticated OAuth/PKCE, UserInfo, refresh, revocation, consent or authenticated MCP tool flow has been completed. Production has 13 application profiles, 0 venues, 0 leads and 0 bookings. No encrypted off-site Production backup or successful isolated restore has been evidenced. The former `Citiviser-Free-Staging` project (`rbvwlvvnznndtrmlrxeb`) is paused (`INACTIVE`) and is not a current test target.

## Endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

## Included files

- `supabase/functions/mcp/` — Edge Function with 21 tools, OAuth client allowlist + exact audience gate, canonical actor resolution, rate limiting, strict schemas, tests, lockfile, and README.
- `db/migrations/0012_mcp_rate_limit_and_actions.sql` — service-role-only atomic rate limiter and guest/host workflow RPCs.
- `db/migrations/0013_mcp_numeric_auth_and_lock_order.sql` — bounded numeric parsing, verified-host SQL gates and venue → lead → booking lock-order hardening.
- `db/migrations/0014_mcp_venue_claim_requests.sql` — request-only legal-owner venue claim workflow; administrator evidence review remains separate.
- `db/migrations/0015_mcp_inquiry_verified_gate.sql` — idempotent verified-listing gate on `mcp_create_inquiry`.
- `db/migrations/0016_mcp_inquiry_verified_owner_gate.sql` — canonical, active and email-verified host-owner gate for inquiry creation (branch-only).
- `db/migrations/0017_mcp_resource_audience_access_token_hook.sql` — empty-by-default exact OAuth client allowlist and Custom Access Token Hook that binds only enabled OAuth/refresh events to the exact MCP `aud`, preserving non-OAuth sessions (branch-only).
- `db/migrations/0016_mcp_inquiry_verified_owner_gate.sql` — canonical active and email-verified host-owner gate for `mcp_create_inquiry`; branch-only.
- `db/migrations/0017_mcp_resource_audience_access_token_hook.sql` — exact OAuth client allowlist and Supabase Custom Access Token Hook that changes only the `aud` claim for explicitly enabled MCP clients; branch-only and disabled by default.
- `tests/migrations/0016_mcp_inquiry_verified_owner_behavior.sql` and `tests/migrations/0017_mcp_oauth_resource_audience_behavior.sql` — PostgreSQL behavior tests for the verified-owner gate and client-scoped resource audience hook.
- `db/migrations/0012_mcp_rate_limit_and_actions.test.ts`, `0013_mcp_numeric_auth_and_lock_order.test.ts`, `0014_mcp_venue_claim_requests.test.ts`, and `0015_mcp_inquiry_verified_gate.test.ts` — migration contract tests.
- `tests/migrations/0014_mcp_venue_claim_request_behavior.sql` — PostgreSQL test proving a request does not transfer ownership or allow a duplicate pending claim.
- `tests/migrations/0016_mcp_inquiry_verified_owner_behavior.sql` and `tests/migrations/0017_mcp_oauth_resource_audience_behavior.sql` — PostgreSQL behavior tests for verified listing owners and client-scoped resource-audience tokens.
- `db/migrations/meta/_journal.json` — migration registrations 0012 through 0017.
- `app/oauth/consent/` and `app/settings/connections/` — OAuth consent and connected-app management UI.
- `lib/oauthConsent.ts` and `lib/oauthConsent.test.ts` — OAuth consent helpers and tests.
- `components/ConnectionBanner.tsx` — connection status/revocation banner.
- `docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md` — external deployment, OAuth/ChatGPT connection, test, and rollback steps.
- `docs/MCP_CHATGPT_BOOKING.md` — RFC plus 17 December release-candidate evidence.
- `scripts/mcp_live_smoke.py` — read-only discovery/transport smoke updated for the 21-tool candidate.
- `.github/workflows/mcp-edge.yml` — Deno CI and scheduled Production smoke workflow.

## Checks recorded in the source workspace

- Deno format, lint, type check, and tests: 38 passed, 0 failed.
- Vitest migration + OAuth consent tests: 37 passed, 0 failed.
- `npm run type-check`: exit 0.
- PGlite execution of migrations `0000`–`0009` + `0012`: applied and passed workflow checks for inquiry, quote, UTR submission, duplicate-UTR blocking, host confirmation, host rejection, cancellation refund, preferences, and rate limiting. Migrations `0010` and `0011` were skipped in PGlite because their Supabase-specific verification blocks are outside the local harness. This is a historical local-test limitation, not a reason to resume the paused Staging project.

## Historical deployment snapshot — 18 December 2026 (superseded by the Production v15 status above)

- Edge Function `mcp` version 13 is ACTIVE with 21 tools; public discovery, initialize, tools/list, anonymous OAuth challenges, and transport rejection checks pass.
- Production migrations 0013, 0014, and 0015 are applied; all MCP RPCs are verified as `SECURITY INVOKER`, service-role-only, with the expected amount/host/lock-order/verified-listing gates.
- The branch preview contains `/oauth/consent` and `/settings/connections`, but unauthenticated checks redirect to Vercel SSO/login; public preview availability is not established. Production routes still return HTTP 404.

## Current release gates still not done

- No reviewed OAuth client or dynamic client registration is configured; `MCP_ALLOWED_OAUTH_CLIENT_IDS` is not set.
- `/oauth/consent` and `/settings/connections` are still 404 on the main Production app (`https://citiviser.vercel.app`); Supabase `site_url` points at the preview-root host that redirects to Production.
- No live ChatGPT OAuth connect or authenticated tool call has been executed.
- Consent approval remains disabled by default (`CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` unset/false).

## Required owner configuration — Production only

- Secret `MCP_ALLOWED_OAUTH_CLIENT_IDS` = JSON array of exact reviewed OAuth client IDs (required; fail closed when absent or malformed).
- Audience: keep exact MCP resource audience enforcement. Do not set `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE=true`. Production migration 0018 is already applied, but do not enable the Custom Access Token Hook or add a row to `citiviser_mcp_oauth_resource_clients` until an eligible ChatGPT connector provides the exact reviewed OAuth client ID and callback, the Production backup/restore gate passes, and real PKCE/refresh/revocation/consent tests pass. Then the same exact client ID must be added to the database allowlist and the Edge secret JSON array `MCP_ALLOWED_OAUTH_CLIENT_IDS`.
- Deploy `/oauth/consent` and `/settings/connections`, configure the ChatGPT-compatible OAuth client/redirect URI, reconcile identity crosswalk and migration history, and complete backups/restore before applying migration 0012.


## Branch verification status (17 December 2026)

The source additions are committed on feat/chatgpt-mcp-guest-host-2026-12-17 (merged with the remote 21-tool candidate at commit `858cd20`). The Edge Function v15 and migration 0018 are deployed to Production on 19 December 2026; OAuth approval remains disabled and the client allowlist remains empty. Earlier source-workspace test counts are historical; use the current branch CI run and live smoke as release evidence.


## 21-tool branch update — 17 December 2026

The source candidate now contains 21 tools. The 21st, `request_venue_claim`, exposes only the legal owner's request-submission step. Migration 0014 writes a moderation request and audit event, blocks duplicate pending requests and active booking/inquiry conflicts, and never changes venue ownership, host role, verification or publication. The existing administrator evidence-review workflow remains the only ownership-transfer path. Full PostgreSQL 16 replay executed migration 0014 and its request-only behavior test successfully on the current branch run. Migration 0015 adds the verified-listing gate to `mcp_create_inquiry`; all three migrations are now applied to Production.
