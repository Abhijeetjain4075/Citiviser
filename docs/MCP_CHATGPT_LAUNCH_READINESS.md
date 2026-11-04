# Citiviser MCP — ChatGPT launch readiness and manual test (3 November 2026)

## Production endpoint

MCP endpoint:
`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp`

Protected-resource metadata:
`https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp/oauth-protected-resource`

Supabase OAuth discovery:
`https://ckdcdelruphylesnmwjv.supabase.co/.well-known/oauth-authorization-server/auth/v1`

## Live protocol test

The live Termux smoke test verified:
- MCP `initialize`: HTTP 200.
- MCP `tools/list`: HTTP 200.
- Four tools returned: `search_venues`, `get_venue_details`, `check_availability`, `get_my_inquiries`.
- All four tools are marked read-only and advertise OAuth `openid` + `offline_access`.
- Each protected tool returns an OAuth challenge when invoked without a user token.
- No write-capable booking, inquiry, payment, UTR, confirmation, cancellation or refund tool is deployed.

This proves protocol reachability and challenge behavior, not a completed ChatGPT OAuth connection.

## Current OAuth blockers

Live discovery advertises `S256` and `offline_access`, but does not advertise `registration_endpoint`, `client_id_metadata_document_supported`, or `authorization_response_iss_parameter_supported`. DCR is not enabled in Production.

OpenAI's MCP OAuth requirements state:
- ChatGPT sends a resource indicator during authorization and token exchange.
- The access-token audience must identify the protected MCP resource.
- `S256` must be advertised.
- ChatGPT uses CIMD where supported, otherwise DCR; without issuer identification it uses a callback-ID-specific redirect URI.

References:
- https://developers.openai.com/plugins/build/auth
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://supabase.com/docs/guides/auth/oauth-server/token-security

Supabase Auth currently emits `aud=authenticated`. Upstream PR #2894, which implements RFC 8707 resource indicators, is open and not merged as of 3 November 2026: https://github.com/supabase/auth/pull/2894. Upstream PR #2895 for CIMD is also open and has an SSRF review finding; do not depend on it until that finding is resolved and the PR is merged: https://github.com/supabase/auth/pull/2895.

## PR #103 resource-audience workaround

PR #103 adds:
- `public.citiviser_mcp_oauth_client_allowlist`, closed by default. An operator must inspect and explicitly enable a registered OAuth client's ID for the exact Citiviser MCP resource, snapshot its exact registered redirect-URI set, and re-approve it if that set changes; no OAuth client is trusted merely because it has a `client_id` claim.
- `public.citiviser_custom_access_token_hook(event jsonb)`, which appends the MCP URI only when the client is explicitly enabled, the user has active consent with required identity/refresh scopes, and (on initial authorization-code issuance) the exact MCP resource is approved and unexpired. Refresh re-checks both the allowlist and active user consent.
- The original `authenticated` audience remains first for compatibility.
- The hook is invoker-only, uses an empty search path, reads only the OAuth client allowlist and Supabase Auth's OAuth authorization/consent catalog, and is executable only by `supabase_auth_admin`. Browser and application service roles cannot read or mutate the allowlist.
- The MCP Edge Function changes its expected audience to the exact MCP resource URI.
- PostgreSQL 17 tests cover approved and unapproved clients, exact/wrong/missing resources, approved/pending/denied/expired authorization, wrong/missing user identity, active/revoked consent, refresh, audience preservation/no duplication, hook privileges, and repeat-safe migration replay.

Production currently has zero registered OAuth clients. This is a single-resource workaround, not a general multi-resource OAuth server. Do not reuse the project OAuth server for unrelated resource servers without native RFC 8707 support or a per-client/resource allowlist.

The SQL migration does not select the Auth hook in the dashboard. After migrations 0010–0011 are reviewed, backed up, staged and deployed, manually configure:
**Supabase Dashboard → Authentication → Hooks → Custom Access Token → `public.citiviser_custom_access_token_hook`**.

Then verify with a real OAuth flow that:
1. The issued OAuth access token contains both `authenticated` and the exact MCP URI in `aud`, with `authenticated` first.
2. A normal browser Supabase session without `client_id` does not gain the MCP URI.
3. The MCP resource server accepts the OAuth token and rejects ordinary browser tokens.

### Supabase OAuth Server dashboard sequence (do only after release gates)

1. **Authentication → URL Configuration:** confirm the Site URL is the actual canonical production origin that serves Citiviser's consent page. The configured OAuth authorization path is combined with this Site URL.
2. **Authentication → OAuth Server:** enable the OAuth 2.1 server, then set Authorization Path to `/oauth/consent`. This makes Supabase redirect the user to Citiviser's reviewed consent UI.
3. Enable **Dynamic Client Registration** only after PR #99 is deployed and its consent/revocation flow is verified. Supabase documents that DCR permits any MCP client to register, so keep user approval mandatory and monitor/revoke unexpected clients.
4. **Authentication → Hooks → Custom Access Token:** select `public.citiviser_custom_access_token_hook`.
5. Re-fetch the OAuth discovery document. It must now advertise a `registration_endpoint` and continue to advertise `S256` and `offline_access`. If it does not, stop; do not ask ChatGPT to connect.
6. Start a ChatGPT connection on an eligible workspace and use the exact callback URI displayed by ChatGPT. The current discovery does not advertise issuer-response support, so OpenAI documents a callback-ID-specific redirect of the form `https://chatgpt.com/connector/oauth/{callback_id}`. Do not guess a callback ID or use a broad wildcard as a substitute for the exact callback.
7. Complete a disposable/test-account PKCE flow and prove the OAuth token audience, refresh rotation, access revocation and direct PostgREST denial before allowing real users.

Supabase currently documents DCR as an optional OAuth Server setting under Authentication → OAuth Server. Do not enable it against Production ahead of the ordered database migrations and backup/restore proof.

## ChatGPT plan and connection steps

The current OpenAI Help Center documents full custom MCP support for ChatGPT Business and Enterprise/Edu workspaces on web; Pro can connect custom MCP servers with read/fetch permissions only. The documented connection flow is not available on the Free plan, which is the current account tier for this user.

After PR #99 and PR #103 are merged/deployed, migrations and backup/restore gates pass, the Auth hook is activated, and DCR or a vetted pre-registered ChatGPT client is configured:

1. Open ChatGPT on the web.
2. Open Plugins / Apps and choose **Add custom MCP server** (the menu wording can vary by workspace).
3. Enter the MCP endpoint URL above.
4. Configure OAuth and scan/discover tools.
5. Sign in to Citiviser. Check the client-provided application name (it is not independently verified), requested scopes and exact HTTPS callback before approving.
6. Confirm the four read-only tools are discovered.
7. Test venue search, listing details, and the event-date availability snapshot.
8. Verify that no booking, inquiry, payment, UTR, or reservation-confirmation action is available.

Do not enable DCR or offer the OAuth integration to users until consent/revocation UI is deployed, migration 0010 removes direct browser-role Data API grants, migration 0011 and the Auth hook are verified, and an end-to-end PKCE + refresh + revoke test passes.

## Manual protocol smoke test available now

Run from Termux; this tests only the public tool list and exposes no secret:

```sh
curl -sS -X POST \
  'https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2025-03-26' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

A protected call without OAuth should return the MCP `mcp/www_authenticate` challenge. Never bypass it with a service-role key.


## Migration sequence reconciliation — release blocker

The current mainline journal ends at `0009_restore_relational_integrity_constraints`. This PR assigns `0010_revoke_unneeded_postgrest_privileges` and `0011_bind_mcp_oauth_resource_audience`.

A separate, unfinished Stay date-range worktree already contains an untracked `0010_stay_range_booking_integrity.sql`. The remote `mavis` branch also has its own divergent sequence (`0010_stay_range_booking_integrity`, `0011_revoke_unneeded_postgrest_privileges`, `0012_restore_relational_integrity_constraints`, `0013_require_verified_venues_for_publication`, `0014_private_host_authority_evidence`). The Mavis branch is substantially diverged from main and must not be merged wholesale.

Canonical sequence proposed for a controlled mainline reconciliation:
- `0008_admin_lead_queue_index`
- `0009_restore_relational_integrity_constraints`
- `0010_revoke_unneeded_postgrest_privileges` (this PR)
- `0011_bind_mcp_oauth_resource_audience` (this PR)
- `0012_stay_range_booking_integrity` (after the local Stay work is reviewed and rebased without discarding its uncommitted files)
- `0013_require_verified_venues_for_publication` (selectively reviewed from Mavis)
- `0014_private_host_authority_evidence` (selectively reviewed from Mavis, only after malware scanning and cleanup are implemented)
- Any separately approved content/editorial migrations receive later, conflict-free sequence numbers after reviewing their exact effects.

Mavis `0012_restore_relational_integrity_constraints` duplicates the mainline 0009 relationship repair and must not be applied a second time. Mavis `0011_revoke_unneeded_postgrest_privileges` overlaps this PR's migration 0010; do not import both. Mavis `0008_content_integrity_fixes` and `0009_financial_and_verification_copy` are content-mutating SQL and require a separate reversible editorial change review and production snapshot/approval before applying.

The local Termux Stay working tree was not reset, cleaned, checked out, or modified by this PR. Its existing modifications and untracked tests are user work and must be preserved during the later rebase.


## Live Production data-readiness snapshot — 3 November 2026

A metadata-only SQL verification was run against Production. No customer, venue or transaction rows were retrieved; only aggregate counts and catalog metadata were read.

| Area | Live aggregate | Release implication |
|---|---:|---|
| User profiles | 12 rows; all have a non-null Supabase UID | Not sufficient for identity mapping |
| Supabase UIDs | 1 distinct UID shared by all 12 profiles; one duplicate group of 12 | **P0 identity blocker**; 11 profile IDs differ from the mapped UID |
| Published listings | 89 | All 89 have no owner and `verified=false` |
| Pending listings | 1 | Not publicly searchable/bookable |
| Bookings | 0 | No booking lifecycle has been exercised in Production |
| Leads/inquiries | 2 | Insufficient end-to-end evidence |
| UTR ledger | 0 | No UTR/payment workflow evidence |
| Public tables | 14, all RLS-enabled | RLS is enabled, but not a substitute for constraints/grants |
| Foreign keys | 0 | Missing relational integrity |
| Check constraints | 0 | Missing database-enforced domain invariants |
| Unique constraints | 0 (primary keys are not counted here) | Missing declared uniqueness guarantees |
| Production migration ledger | Ends at 0007 | Mainline migrations 0008 onward are source-only |

Because MCP catalogue tools intentionally require `status='published'`, `verified=true`, a non-null owner and an active host profile, the current catalogue has **zero eligible listings**. The live MCP is protocol-reachable but cannot presently return a real verified, host-owned inventory result from Production.

Do not repair identity by assigning one shared UID to every profile, by email-only matching, or by guessing old Firebase identities. Use a reviewed immutable identity crosswalk based on verified Auth accounts, then resolve duplicate/mismatched mappings explicitly. Do not assign the ownerless listings to a user or mark them verified just to populate the MCP. Genuine host authority and evidence review must precede publication.

Do not enable booking writes until:
1. identity mapping is repaired and uniquely constrained;
2. eligible venue/stay inventory is genuinely owned and verified;
3. migrations 0008–0011 are reconciled, staged, backed up and applied in order;
4. database foreign keys, unique/check constraints and concurrency tests pass;
5. Stay check-in/check-out overlap semantics are enforced end-to-end;
6. direct PostgREST grants are removed and actual OAuth tokens are tested against REST/GraphQL/storage paths;
7. end-to-end inquiry → quote → direct payment disclosure → UTR → host verification → confirmation has repeatable tests and user-facing evidence.
