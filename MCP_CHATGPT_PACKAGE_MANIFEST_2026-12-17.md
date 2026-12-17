# Citiviser ChatGPT/MCP package manifest — 2026-12-17

This archive is a **source deployment package**, not an installable ChatGPT plugin zip. ChatGPT connects to a remote MCP server URL over OAuth. The remote server, database migration, secrets, and OAuth client configuration must be deployed by the project owner using `docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md`.

## Endpoint

`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

## Included files

- `supabase/functions/mcp/` — Edge Function with 20 tools, OAuth client allowlist + exact audience gate, canonical actor resolution, rate limiting, strict schemas, tests, lockfile, and README.
- `db/migrations/0012_mcp_rate_limit_and_actions.sql` — service-role-only atomic rate limiter and guest/host workflow RPCs.
- `db/migrations/0012_mcp_rate_limit_and_actions.test.ts` — static migration contract tests.
- `db/migrations/meta/_journal.json` — migration 0012 registration.
- `app/oauth/consent/` and `app/settings/connections/` — OAuth consent and connected-app management UI.
- `lib/oauthConsent.ts` and `lib/oauthConsent.test.ts` — OAuth consent helpers and tests.
- `components/ConnectionBanner.tsx` — connection status/revocation banner.
- `docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md` — external deployment, OAuth/ChatGPT connection, test, and rollback steps.
- `docs/MCP_CHATGPT_BOOKING.md` — RFC plus 17 December release-candidate evidence.
- `scripts/mcp_live_smoke.py` — read-only discovery/transport smoke updated for the 20-tool candidate.
- `.github/workflows/mcp-edge.yml` — Deno CI and scheduled Production smoke workflow.

## Checks recorded in the source workspace

- Deno format, lint, type check, and tests: 38 passed, 0 failed.
- Vitest migration + OAuth consent tests: 37 passed, 0 failed.
- `npm run type-check`: exit 0.
- PGlite execution of migrations `0000`–`0009` + `0012`: applied and passed workflow checks for inquiry, quote, UTR submission, duplicate-UTR blocking, host confirmation, host rejection, cancellation refund, preferences, and rate limiting. Migrations `0010` and `0011` were skipped in PGlite because their Supabase-specific verification blocks are outside the local harness; they must be validated in staging.

## Not done by this package

- No Production deployment, migration, secret, Auth/OAuth dashboard, RLS/grant, or Vercel change.
- No live ChatGPT OAuth connect or authenticated tool call against the 18-tool candidate.
- Production still runs the older four-tool read-only MCP version until the runbook is completed.

## Required owner configuration

- Secret `MCP_ALLOWED_OAUTH_CLIENT_IDS` = JSON array of exact reviewed OAuth client IDs (required; fail closed when absent or malformed).
- Audience: exact MCP resource audience by default. Set `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE=true` only as a temporary documented exception if Supabase-issued tokens are observed to use `aud=authenticated`.
- Deploy `/oauth/consent` and `/settings/connections`, configure the ChatGPT-compatible OAuth client/redirect URI, reconcile identity crosswalk and migration history, and complete backups/restore before applying migration 0012.


## Branch verification status (17 December 2026)

The source additions are committed on feat/chatgpt-mcp-guest-host-2026-12-17. The candidate has not been deployed to Supabase, migration 0013 has not been applied, and OAuth approval remains disabled. Do not interpret earlier source-workspace test counts as test results for this current 20-tool revision; current CI and staging are the release evidence of record.
