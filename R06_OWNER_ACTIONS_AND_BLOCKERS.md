# R-06 Owner Actions and Blockers

**Date:** 2026-12-16
**Rule:** These actions need owner/provider/credential/session authority. R-06 did not perform them. Do not paste secrets, passwords, tokens, or session cookies into chat or files; save credentials in the approved secret manager.

## 1. Release and CI actions

| # | Finding | Required owner action | Exact evidence / completion check |
|---|---|---|---|
| 1 | F-030, F-037 | Review and push branch `r06-final-acceptance-2026-12-16`; open a PR and let GitHub Actions run on tip. | All jobs (`validate` incl. audit enforcement, migration contracts PG16/17, schema replay PG16, E2E) pass on the PR commit. |
| 2 | F-039 | Configure `main` branch protection/ruleset: PR + 1 approval, required checks (`validate`, migration contracts, schema replay, E2E), block force-push/delete, include admins or documented break-glass. | GitHub API reports `protected:true`/active ruleset and required status checks. Recommended policy in `R06_MAIN_BRANCH_GOVERNANCE_REPORT.md`. |
| 3 | F-030 | Do not merge/deploy until PR CI passes; then deploy through normal approved release. | New Vercel production deployment SHA matches merged commit; health reports that SHA. |

## 2. Database, backup, migration, and privilege actions

| # | Finding | Required owner action | Exact completion check |
|---|---|---|---|
| 4 | F-026 | Authorize production data export/backup, encrypted storage, and key custody. Save `CITIVISER_R03_SOURCE_DATABASE_URL` as a project secret (never in chat). On an approved host with PostgreSQL 17 tools, run `pg_dump` using direct/session connection (not port 6543), encrypt, record SHA-256, delete plaintext. | Encrypted backup artifact with recorded SHA-256 and custody/retention owner. |
| 5 | F-026 | Restore the backup only to an isolated local/disposable PostgreSQL 17 database named `citiviser_r03a_*`; verify schema, row counts, FKs, unique constraints, indexes, migration history, booking/UTR invariants, types/defaults, sequences, soft deletes, app compatibility. | Restore evidence JSON (`restoreVerified:true`, `dumpSha256`); preflight with approval token passes. |
| 6 | F-025 | Re-query production read-only and produce a fresh drift report before any migration. Approve a reconciliation plan for: 10 extra columns, 20 type/default diffs (text vs numeric money/price), 13/13 index differences, non-unique `venues_slug_idx` with 2 duplicate slug groups, 2 orphan `error_logs.user_id` rows, missing FKs/CHECKs, history `0000`/`0001` timestamp ordering. | Approved plan; no production mutation until then. |
| 7 | F-025, F-027 | Apply pending migrations `0007`–`0011` in order under approved change control on top of the re-queried/backed-up production state, with compatibility tests for `0007` and staged rollback per R-03A/R-04. Do not repair rows or alter migration history without separate approval. | Migration history shows `0000`–`0011`; constraints/indexes/RLS verified; no duplicate/orphan residue; rollback plan recorded. |
| 8 | F-027 | In Supabase project `ckdcdelruphylesnmwjv`: connect the owning Supabase account; disable automatic Data API exposure for new tables; fix or formally accept the `supabase_admin` default ACL grant to `anon`/`authenticated`; ensure `0010` removes broad grants; verify `service_role`/owner boundaries. | Settings show auto-expose disabled; platform default ACL fixed or written acceptance; privilege checks pass on production. |
| 9 | F-022 | Connect owning Supabase account and verify Auth settings: `site_url`, redirect allow-list (`https://citiviser.vercel.app/**`), email confirmation, password policy, enabled providers, captcha, MFA/recovery for owner. | Screenshot/read-back evidence (no secrets) of approved settings. |
| 10 | F-023, F-024 | Verify Supabase SSL enforcement is on; keep `sslmode=require`; decide network restrictions (Hobby Vercel has no fixed egress, so do not add guessed CIDR). | Documented setting evidence and accepted residual if restrictions remain open. |

## 3. Administrator access and bootstrap hardening

| # | Finding | Required owner action | Exact completion check |
|---|---|---|---|
| 11 | F-028 | In a trusted browser, sign in as the intended owner and open `/admin`; verify the dashboard loads real data and run one safe reversible admin action; confirm `/api/auth/admin-status` returns `{"isAdmin":true}` for that session and authorization state changes on account switch/logout. Do not share cookies/tokens. | Written owner verification (no credentials) + screenshot/redacted evidence. |
| 12 | F-036 | Verify the runtime `ADMIN_EMAIL` value in a trusted context (boolean match only), reconcile duplicate `Admin_Email`/legacy variants, then remove the hard-coded fallback email and require verified-account policy; ensure owner account is email-verified and protected (MFA/recovery). | Code change removing fallback aliases after confirmation; tests for verified/unverified bootstrap behavior; live owner login rechecked. |

## 4. Media and content

| # | Finding | Required owner action | Exact completion check |
|---|---|---|---|
| 13 | F-021 | In Cloudinary console, make preset `citiviser_uploads` Signed (or replace with a server-signed upload flow); add `CLOUDINARY_API_SECRET` to Vercel production env as a secret; post signature/timestamp/api_key only from authenticated server route; keep MIME/size limits. | Preset read-back shows Signed; server-signed upload test; secret not in client bundle; browser upload works for a test host. |
| 14 | F-029 | Source **121** rights-cleared, article-specific genuine cover images; record source, licence, attribution, uploader, article slug; upload only after approval to approved Cloudinary folder; backfill category metadata only where editorially verified. | Manifest of 122 article covers; no demo/sample/placeholder for genuine requirement; cards/detail/feed/metadata rechecked. |
| 15 | F-038 | Confirm whether the empty public venue catalogue is expected. If not, onboard/approve genuine host-claimed published venues; never fabricate inventory/ownership/verification. | `/api/venues` returns approved claimed venues or owner records decision that empty state is intentional. |

## 5. Security residuals and observability

| # | Finding | Required owner action | Exact completion check |
|---|---|---|---|
| 16 | F-013 | Decide whether to add explicit same-origin (`Origin`/`Referer`) checks on mutating API routes or document acceptance of Next Server Actions same-origin + Supabase SameSite cookie protections. | Decision recorded; if accepted, residual risk entry signed; if changed, tests added. |
| 17 | F-015 | Decide whether to implement CSP nonce (forces per-request rendering, conflicts with current CDN caching) or accept `'unsafe-inline'` script source and JS-readable session cookie residual. | Product/security decision documented; tests/headers reverified after any change. |
| 18 | F-040 | Use authenticated Vercel/observability access to inspect full error groups for current deployment `499880e` and older deployments separately; confirm whether historical host-booking, contact-delivery, Groq 404, and Node deprecation warnings still occur. | Error groups attributed by deployment SHA/route/frequency; fixes only if reproduced and approved. |

## 6. Blocked items summary

- **Production database / restore (F-025, F-026, F-027):** blocked by missing credentials, backup, and owner/platform approvals.
- **Supabase Auth/SSL/network/platform defaults (F-022–F-024, F-027):** blocked by owning account access.
- **Live admin acceptance (F-028):** blocked by missing authorized browser session.
- **Branch governance (F-039):** blocked by repository owner settings.
- **CI on R-06 commit / E2E / DB tests (F-030, F-037):** blocked until branch is pushed/PR opened and PostgreSQL/Playwright CI runs.
- **Cloudinary signing and genuine covers (F-021, F-029):** blocked by owner console/secret and rights-cleared content.
- **Runtime error group closure (F-040):** blocked by limited log access.

None of these blocked items is marked PASS.
