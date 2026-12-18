# ChatGPT / MCP security and readiness audit — 2026-12-17

**Repository:** `Abhijeetjain4075/Citiviser`  
**Branch audited:** `feat/chatgpt-mcp-guest-host-2026-12-17` (follow-up remediation recorded 17 December 2026) (pushed to `origin/prompt-pack-corrective-2026-12-17`, not merged into `main`)  
**Mode:** Read-only code audit and read-only live protocol check. No production mutation, deployment, migration, OAuth setting change, or secret change was made.  
**Overall decision:** **NOT READY for ChatGPT connection or any MCP write action.** The read-only MCP transport is reachable and basic protocol defenses are present. Release blockers remain in authorization audience binding, OAuth client authorization, consent/revocation UI, rate limiting, identity reconciliation, and documentation truth.

## 1. What exists

There is no separate OpenAI "plugin" manifest or ChatGPT-specific API route in the repository. The ChatGPT-facing surface is the Supabase Edge Function MCP server plus its docs, smoke script, workflow, and unmerged OAuth UI branches.

### Current branch files

| Area | File(s) | Purpose |
|---|---|---|
| MCP server | `supabase/functions/mcp/index.ts` | OAuth pipeline, 20 guest/host tools in the feature branch (Production still serves the older four read-only tools), admin/service-role reads, auth challenges |
| Domain/projection helpers | `supabase/functions/mcp/domain.ts` | OAuth claim check, inquiry/venue allowlist projections, date/price/capacity logic |
| Protocol wrapper | `supabase/functions/mcp/protocol.ts` | 64 KiB request guard, CORS, OpenAI top-level `securitySchemes` JSON/SSE adapter |
| Unit tests | `supabase/functions/mcp/domain_test.ts` (13 tests), `supabase/functions/mcp/protocol_test.ts` (22 tests) | Domain and protocol guard checks |
| Edge config | `supabase/config.toml` | `verify_jwt = false` for `functions.mcp` |
| Edge dependencies | `supabase/functions/mcp/deno.json`, `deno.lock` | Pinned `@modelcontextprotocol/server@2.4.0`, Supabase packages, `zod@4.3.6` |
| Live contract smoke | `scripts/mcp_live_smoke.py` | Read-only production discovery/initialize/tools/list/anonymous-denial checks |
| Workflow | `.github/workflows/mcp-edge.yml` | Deno format/lint/check/tests on PR + scheduled live smoke |
| RFC/readiness doc | `docs/MCP_CHATGPT_BOOKING.md` | Product, tool, OAuth, booking, and release-gate contract |
| Server README | `supabase/functions/mcp/README.md` | Endpoint, auth, blockers, and live-state notes |
| Adjacent app code | `app/api/ai-chat/route.ts`, `app/api/agent-search/route.ts`, `app/robots.ts`, `db/migrations/0010_revoke_unneeded_postgrest_privileges.sql`, `db/bootstrap/supabase-surface.sql` | Separate public AI assistant (not MCP), crawler policy, and Data API lockdown that MCP relies on |

### Unmerged MCP/OAuth work found only on remote branches

- `origin/integration/chatgpt-mcp-authorization-2026-11-04` — consolidated MCP authorization, rate-limit migration/function/tests, OAuth consent and connected-applications UI, docs. 186 commits ahead of `main`; 9 file conflicts against the current branch in the earlier dry run.
- `origin/fix/mcp-resource-audience-client-allowlist-2026-11-10` — adds exact RFC 8707 audience check and an explicit JSON allowlist of OAuth client IDs. 20 commits not in the integration branch.
- `origin/fix/mcp-exact-resource-audience-2026-11-10` — exact MCP resource audience check only.
- `origin/feat/chatgpt-oauth-consent-surface-2026-11-10` — consent and connected-applications routes, `lib/oauthConsent.ts` and tests.
- `origin/feat/chatgpt-mcp-booking-2026-11-03`, `origin/feat/oauth-consent-chatgpt-2026-11-03`, `origin/fix/oauth-chatgpt-discovery-scopes-2026-11-04`, `origin/fix/oauth-data-api-least-privilege-2026-11-03`, `origin/fix/mcp-*`, `origin/mcp-live-smoke-contract-2026-11-10`, `origin/test/mcp-live-smoke-2026-11-03` — earlier/sibling MCP and OAuth branches with varying and partly conflicting contents.

## 2. Verification performed

| Check | Result | Evidence |
|---|---|---|
| Read-only live smoke | **13 PASS, 0 FAIL, 3 WARN** | `python3 scripts/mcp_live_smoke.py` against `https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp` |
| Live CORS preflight | PASS | HTTP 204; `access-control-allow-origin: *`; methods include POST |
| Live protected-resource metadata | PASS | HTTP 200; resource equals MCP URL; issuer present |
| Live OAuth discovery | PASS with warnings | `authorization_code` + `refresh_token`; `S256` and `plain`; no `registration_endpoint`; no `client_id_metadata_document_supported` |
| Live initialize / initialized / tools/list | PASS | Protocol `2025-11-25`; exactly four tools; top-level OAuth `securitySchemes`; read-only/non-destructive annotations |
| Live anonymous tool denial | PASS | All four tools return `isError=true`, one `mcp/www_authenticate` challenge, no structured data |
| Live GET / malformed JSON / invalid JSON-RPC rejection | PASS | HTTP 405 / 400 / 400 |
| Deno format/lint/check/tests | **NOT RUN** | `deno` is not installed in this workspace; CI has 35 Deno tests but this branch push does not trigger the MCP workflow |
| Existing app checks | PASS at earlier run on this branch | `npm run type-check` exit 0; Vitest 64 files / 496 tests passed, 2 files / 11 tests skipped; MCP files were not changed by that commit |
| Authenticated OAuth round-trip, refresh, revocation, ChatGPT linking | **NOT TESTED** | Smoke script explicitly reports `authenticated_oauth=NOT_TESTED; booking_write=NOT_EXPOSED` |

## 3. Findings

### F-01 High — Token audience is generic, not bound to the MCP resource

`supabase/functions/mcp/index.ts:101` calls `createSupabaseContext` with `audience: "authenticated"`, and `index.ts:109` accepts any non-empty `client_id` claim through `hasOAuthClientIdClaim` (`domain.ts:29-35`). It does not verify that the token was issued for the exact MCP resource URI, and it does not verify the client against an allowlist.

Supabase OAuth access tokens are ordinary `authenticated`-role access tokens with `client_id`. The code only checks that some `client_id` exists and is at most 255 characters. A token issued for another resource/client in the same project, or any newly registered OAuth client, is not rejected by the MCP layer itself. Migration `0010` reduces PostgREST exposure, but the Edge Function still relies on the service-role client after this check.

Remote branches `fix/mcp-exact-resource-audience-2026-11-10` and `fix/mcp-resource-audience-client-allowlist-2026-11-10` add:
- `aud = "https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp"` as the only accepted audience;
- a second defense-in-depth `aud` claim check in the function;
- a strict JSON `MCP_ALLOWED_OAUTH_CLIENT_IDS` allowlist that fails closed when missing, malformed, or empty.

**Risk:** an OAuth token from an unintended client can call MCP data tools if it has a `client_id`. This is the highest-priority MCP code gap. The fix intentionally fails closed until Supabase can issue and refresh resource-bound tokens (RFC 8707); do not deploy it and call MCP connected until that issuer capability is verified.

### F-02 High — Consent and grant-revocation UI is absent from this branch and `main`

No `/oauth/consent`, `/settings/connections`, `lib/oauthConsent.ts`, or related component exists on the audited branch; those files exist only on remote OAuth branches. Without a deployed consent screen and revocation surface, a user cannot safely review the requesting client, scopes, redirect destination, or revoke access. The docs state PR #99 has not been deployed.

**Required:** review and deploy a consolidated consent/revocation implementation, set the Supabase OAuth authorization path only after review, and test approve, deny, redirect validation, grant listing, revocation, and client-name spoofing. The remote implementation has strong controls (exact required scopes, HTTPS redirect validation, no automatic browser redirect before validation, session/user-bound confirmation, sanitized client names), but it is not on this branch and cannot be treated as active.

### F-03 High — No MCP-specific rate limiting, audit log, or abuse controls on this branch

The four tool handlers have no per-user or per-client rate limit, no audit trail, and no idempotency. `search_venues` can scan up to 1,000 candidate rows (`index.ts:194-195`) and perform an additional owner lookup per page (`index.ts:~250-270`) for each authenticated call. A valid OAuth caller can force repeated admin/service-role reads.

An implementation exists only on `origin/integration/chatgpt-mcp-authorization-2026-11-04`:
- `db/migrations/0011_mcp_rate_limits.sql` with a service-role-only, `SECURITY INVOKER`, fixed-search-path RPC, SHA-256 bucket keys, dual user/client limits, non-blocking cleanup, and grants checks;
- Edge Function calls before each tool;
- migration concurrency/fixture tests.

**Merge caution:** its migration filename and number `0011_mcp_rate_limits` collide with current branch `db/migrations/0011_public_directory_index.sql`. It must be renumbered and reviewed; do not merge or apply blindly.

### F-04 Medium — README is stale and contradicts the current code and live behavior

`supabase/functions/mcp/README.md` still says:
- production is unhardened "version 2" without PR #101's strict OAuth client gate, CORS, or top-level security schemes (lines 3, 25-31, 61-72);
- `get_my_inquiries` uses only the RLS-scoped client and never admin (lines 16, 27), while current code verifies the Auth user and canonical profile, then reads `leads` using the admin client (`index.ts:~582-630`);
- the live endpoint returns HTTP 405 for OPTIONS with no CORS headers (line 31), but the live smoke returned HTTP 204 with CORS headers and top-level schemes.

`docs/MCP_CHATGPT_BOOKING.md` is dated 3 November 2026 and repeats the old "version 2 / not deployed" state (lines 5, 82, 107, 114-118, 166-168) and old production counts (90 venues; 89 published; etc.) that no longer describe the 17 December state (0 venues in the fresh Prompt 02 audit). These stale docs can cause an operator to deploy or claim the wrong security posture.

### F-05 Medium — Identity mapping blocks useful authenticated inquiry reads

`get_my_inquiries` resolves the Auth UID through `public.users` with `limit(2)` and fails closed unless there is exactly one row where `id = authUserId`, `supabase_uid = authUserId`, and `deleted_at IS NULL` (`domain.ts:15-27`). This is a good fail-closed design, but previous production snapshots show only one distinct non-null `supabase_uid` and 11 ID/UID mismatches. In practice, almost every user will get the "profile is not securely linked" error until the identity crosswalk is reconciled and tested. This is a product/release blocker, not a reason to weaken the check.

### F-06 Medium — CI does not run on this branch and misses authenticated OAuth scenarios

`.github/workflows/mcp-edge.yml` triggers on pull requests for MCP paths and on pushes to `main` or `mcp-live-smoke-contract-*` (lines 10-16). Pushing `prompt-pack-corrective-2026-12-17` does not run the workflow. The scheduled live smoke covers anonymous protocol behavior only; it has no authenticated token, refresh, revocation, or tool data test.

In addition, the integration branch's workflow removes `scripts/mcp_live_smoke.py` and the live-smoke job. Merging that branch would reduce coverage unless the smoke job is restored.

### F-07 Low/Medium — Search query cost and data-minimization observations

- `PUBLIC_VENUE_COLUMNS` fetches `owner_uid` internally (`index.ts:16-40`) even though it is removed from outputs; it is needed for the active-host gate. Keep it internal; do not add it to output schemas.
- `search_venues` uses `MAX_CANDIDATE_SCAN = 1000` and an extra `users` query per page; with no rate limit (F-03), repeated calls can cause avoidable database load.
- The public projection is allowlisted and strips owner/contact/UPI/evidence data. Tests cover this (`domain_test.ts`). Description fields remain host-authored untrusted text; the tool descriptions correctly label them as data, not instructions, but prompt-injection risk can only be reduced, not eliminated.

### Controls that are sound in the current code

- Strict Zod schemas and input bounds on every tool; date-only validation uses Asia/Kolkata and rejects impossible dates.
- Venue queries require `status='published'`, `verified=true`, `deleted_at IS NULL`, non-null owner, and active host (`role='host'`, `is_host=true`, not deleted).
- Availability uses `head: true` count only, does not return booking rows/IDs, and counts only `slot_locked`, `utr_submitted`, `confirmed`; stays are explicitly unsupported rather than guessed.
- `get_my_inquiries` uses a fixed guest-safe projection; tests show private guest/host fields and metadata do not leak; duplicate/mismatched identity mappings fail closed.
- No write-capable MCP tool exists; no UTR, payment, confirmation, cancellation, or refund action is exposed.
- Request body is capped at 64 KiB; oversized bodies are rejected before OAuth middleware; SSE line handling is bounded and preserves UTF-8 surrogate pairs; CORS is non-credentialed (`*`) and exposes only protocol/auth headers.
- `verify_jwt=false` is intentional only so OAuth protected-resource metadata and `tools/list` discovery work; every data tool calls `requireUser()` first. `createSupabaseContext` validates the project issuer and `aud=authenticated`; generic browser session tokens without `client_id` are rejected by the current check.
- No secrets, service-role keys, or database credentials are sent in tool arguments or returned in tool output; `deno.lock` pins the dependency graph.

## 4. Remote branch risk notes

- The branches use two different MCP data-access models: current branch uses admin reads for both venues and inquiries; the consolidated integration branch also moves inquiries to admin with verified predicates and removes some price-unit/response fields. These changes must be reconciled deliberately with tests, not merged mechanically.
- `origin/fix/mcp-resource-audience-client-allowlist-2026-11-10` is not contained in `origin/integration/chatgpt-mcp-authorization-2026-11-04`; both need review together (186 commits one side, 20 the other).
- The integration branch deletes the live smoke script/job and has the `0011` migration number collision described above.
- `docs/openapi.legacy.json` is an unrelated OpenHands agent-server OpenAPI file; it is not a ChatGPT plugin manifest and was not treated as MCP code.

## 5. Recommended next steps

1. **Review `origin/integration/chatgpt-mcp-authorization-2026-11-04` next** as the most valuable remote branch: it contains the largest consolidated MCP/OAuth authorization work, including the rate-limit migration/tests and consent/connections UI. Review it against current `main` with conflict and migration-number checks; do not merge it directly.
2. Immediately review `origin/fix/mcp-resource-audience-client-allowlist-2026-11-10` (exact audience + client allowlist) and reconcile it with the integration branch.
3. Keep all MCP data tools blocked or fail-closed until Supabase Auth can issue and refresh resource-bound tokens for the exact MCP URL and a reviewed OAuth client is allowlisted.
4. Deploy and test the consent/revocation UI before inviting any ChatGPT connection; verify DCR/CIMD choice, S256-only enforcement, redirect validation, and grant revocation.
5. Add or restore MCP-specific rate limits with a unique migration number, audit logging, timeouts, and alerting; test concurrency and abuse paths.
6. Reconcile the identity crosswalk and prove legitimate host-owned published inventory before authenticated tool data is considered usable.
7. Update `supabase/functions/mcp/README.md` and `docs/MCP_CHATGPT_BOOKING.md` to state observed 17 December behavior, exact deployment version/commit, and real blockers; do not claim ChatGPT readiness.
8. Run the Deno checks in CI (format, lint, check, 35 unit tests), authenticated OAuth tests, and MCP Inspector/ChatGPT web tests before any release.

No production change was made by this audit. The live smoke used only public read-only requests.


## 17 December 2026 follow-up remediation

The active MCP feature branch has been extended from 18 to 20 tools:
- get_venue_media returns up to three native image content blocks after Cloudinary HTTPS host allowlisting, redirect denial, an 8-second timeout, a 256 KiB streaming limit per image, MIME validation and signature validation.
- get_guest_payment_instructions reveals host UPI details only to the signed-in guest who owns the live, unexpired quoted inquiry; amounts are parsed strictly, payee details are treated as host-supplied, and Citiviser does not initiate or verify transfers.
- Host MCP tools require a canonical active role=host profile, is_host=true, profile email verification and Supabase Auth email confirmation. Migration 0013 repeats the host role/email gate inside write RPCs.
- Migration 0013 repairs legacy TEXT numeric conversions and fixes the lock inversion by acquiring locks in venue → lead → booking order.
- Branch workflows now trigger CI for this branch, exercise the image module and prevent feature-branch commits from running the production live smoke job.
- Groq defaults now use current documented models: openai/gpt-oss-20b (fast), openai/gpt-oss-120b (smart), and qwen/qwen3.8-27b (vision). The production Vercel runtime log showed retired model identifiers; Groq's current deprecation and vision documentation supports these replacements.

**Current release status remains NOT READY for production.** No migration 0013, Edge Function deployment, OAuth approval enablement, production data change or live booking transaction has been performed. Production still runs Edge Function version 12 with the older four-tool implementation. The live DB snapshot has zero venues and zero canonical active host profiles, preventing real guest/host E2E tests. An isolated staging database plus synthetic test identities and listings is required.


## Superseding source update — 17 December 2026

This document's 18-to-20 tool statement above records an earlier branch snapshot. The current feature branch now has 21 tools, adding `request_venue_claim` as a request-only legal-owner flow. Its database migration 0014 and behavior test are included in full schema replay; ownership transfer remains administrator-only.


## 18 December 2026 deployment update

This section supersedes earlier statements that Production still runs Edge Function version 12 and that migrations 0013/0014 are unapplied:

- Supabase Edge Function `mcp` version 13 is ACTIVE with 21 tools, `verify_jwt=false`, and `deno.json` import map enabled. Live read-only smoke: 0 failures, 3 OAuth-discovery warnings (no DCR, no CIMD, plain PKCE advertised alongside S256).
- Production migrations `0013_mcp_numeric_auth_and_lock_order`, `0014_mcp_venue_claim_requests`, and `0015_mcp_inquiry_verified_gate` are applied and recorded in migration history. All nine MCP/helper RPCs were verified `SECURITY INVOKER`, service-role-only, with the expected amount/host/lock-order/verified-listing guards.
- The branch preview deployment (`858cd20`) serves `/oauth/consent` and `/settings/connections` with HTTP 200, but those routes remain 404 on the main Production app.
- Remaining release blockers: reviewed OAuth client/DCR configuration, `MCP_ALLOWED_OAUTH_CLIENT_IDS`, Production app deployment of the consent routes, Supabase `site_url` pointing to the canonical Production host, identity crosswalk reconciliation, verified inventory, consented approval flag, and authenticated ChatGPT acceptance tests. The release is still NOT READY for ChatGPT connection until these are completed.
