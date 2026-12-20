# Citiviser — Reproducible Release Baseline and Issue Register

**Audit date (UTC):** 2026-12-20, start 11:47:31Z, end 11:58Z
**Auditor role:** principal engineer / release auditor / independent QA lead
**Scope:** read-only. No source, schema, deployment, asset, secret or account was changed. No customer or partner was contacted. Spend: ₹0.
**Repository:** https://github.com/Abhijeetjain4075/Citiviser (public, admin permission on the connected account)

Every finding below is labelled **confirmed**, **partially confirmed**, **stale**, **unverified** or **disproven**.
Two independent sources were used for each high-severity finding. Where sources conflict, both are recorded.

---

## 1. Repository and release state (confirmed)

| Item | Value | Source |
|---|---|---|
| Default branch | `main` | GitHub repository API |
| `main` HEAD | `02222d3567039279a4782f50a058aea24fc11fe3` — "Merge pull request #133 … Fix Production MCP smoke checkout", 2026-12-20 12:18:18 +0530 (06:48:18Z) | `git log origin/main` |
| Working tree of this chat branch | clean except one untracked file `MCP_CHATGPT_AUDIT_2026-12-19.md` | `git status --porcelain` |
| This chat branch | `freebuff/007f97b380ca83788ff18934` at `9ed4102`; 125 commits behind `main`, 0 ahead | `git rev-list --left-right --count` |
| Package manager | npm, `package-lock.json` only (no yarn/pnpm/bun lockfile) | lockfile listing |
| Node in CI | 24 (`.github/workflows/ci.yml`, `setup-node`, `node-version: 24`, `cache: npm`) | workflow file |
| Node used for this audit | v24.22.1, npm 11.19.1 | `node -v`, `npm -v` |
| App | Next.js 16.4.6, React 19.3.1, TypeScript 5.8.3, Drizzle 0.45.4, Vitest 5.0.5, Playwright 1.63 | `package.json` |
| Schema source of truth | `db/schema/*` (Drizzle) → `db/migrations/*.sql` + `db/migrations/meta/_journal.json` | `drizzle.config.ts` |
| Migration count | 19 SQL files, journal has 19 entries (0000–0018) | file count, journal |
| Tests | 74 Vitest test files (`app/**`, `lib/**`, `db/**`), `tests/e2e` Playwright, `tests/migrations` SQL behaviour scripts, `supabase/functions/mcp/*_test.ts` (Deno) | glob |
| CI workflows | `ci.yml` (validate, mcp-edge-validation, migration-contract 16/17, schema-replay, e2e), `mcp-edge.yml` (Deno validate + gated Production smoke, cron every 6 h) | workflow files |
| Deployment config | `vercel.json` — two Hobby-plan crons only: `/api/seo/index-all` 14:00 UTC, `/api/cron/retention` 02:30 UTC | `vercel.json`, Vercel project |
| Open pull requests | 26 (18 Dependabot, 8 security/feature) | GitHub API |
| Open issues | 52 | repository API |
| Repository hardening | public repo; secret scanning **disabled**; Dependabot security updates **disabled**; no license declared | repository API |

### Recently merged work (confirmed, corrected against the previous session's notes)

- PR #131 merged 2026-12-18T09:27Z — 21-tool MCP integration.
- PR #132 merged 2026-12-20T06:38:53Z — project-scoped OAuth issuer/resource, migration 0018, Next.js consent surface.
- PR #133 merged 2026-12-20T06:48:19Z — fix for the Production MCP smoke job.
- `origin/main` therefore **does** contain `9ed4102` (PR #131) and `db/migrations/0018_mcp_project_bound_oauth_resource_audience.sql`. The earlier belief that `main` stopped at `499880e` was caused by a stale remote ref and is **disproven**.

---

## 2. Baseline commands (run in a detached worktree at `main` = `02222d3`)

| Command | Exit | Observed result |
|---|---|---|
| `npm ci --no-audit --no-fund` | 0 | Lockfile install clean; npm reported pending install-scripts review only |
| `npx vitest run` | 0 | **72 test files passed, 2 skipped; 568 tests passed, 11 skipped**, 43.5 s |
| `npm run lint` | 0 | 0 errors, **76 warnings** (`@typescript-eslint/no-explicit-any`) |
| `npm run type-check` | 0 | `tsc --noEmit` clean |
| `npm run build` | 0 | "Compiled successfully in 23.4 s"; static generation logs `DATABASE_URL is not set` for city hubs, feeds, sitemap, announcements, but each failure is handled and the build completes |
| `python3 scripts/mcp_live_smoke.py` | 0 | **failures=0, warnings=3**, 21 tools, 21/21 anonymous denials |

Note: CI runs `npm run test:coverage`, which enforces coverage thresholds; this audit ran plain `vitest run`, so the coverage gate was not re-executed locally. CI on the exact `main` SHA passed it (see §3).

---

## 3. CI and deployment evidence (confirmed)

| Run | Workflow | SHA | Conclusion | Detail |
|---|---|---|---|---|
| [50593032995](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/50593032995) | CI | `02222d3` | success | all jobs |
| [50593033002](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/50593033002) | MCP Edge | `02222d3` | success | Deno validate + Production smoke, both success |
| [50592215367](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/50592215367) | MCP Edge | `e3b7b5c` | **failure** | job "Read-only Production MCP contract smoke" failed at step "Verify public OAuth and MCP protocol contract". The job had **no checkout step** before running `scripts/mcp_live_smoke.py`. Fixed by PR #133 (`39c2e5e`, "checkout source before production MCP smoke") |
| [50583266490](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/50583266490) | MCP Edge (schedule) | `9ed4102` | success | scheduled Production smoke |

**Production deployment:** `dpl_C3Fqm7X8bWeCC4Z5BCGjMv1gsvwc`, target `production`, state `READY` / `PROMOTED`, git ref `main`, SHA `02222d3`, region `icn1`, built with Turbopack. Independently corroborated: `GET https://citiviser.vercel.app/api/health` returned `{"ok":true,"version":"02222d3","checks":{"postgres":{"ok":true,"latencyMs":4}}}`. Deployment identity and live version agree → **confirmed**.

Previous production deployments exist for `e3b7b5c` (PR #132) and `9ed4102` (PR #131), both `READY`.

---

## 4. Live public checks (no-cost HTTP only — not a human visual test)

| Check | Result | Classification |
|---|---|---|
| `GET /` | 200, full security headers (CSP, HSTS, COOP/COEP/CORP, X-Frame-Options DENY) | confirmed (machine check) |
| `GET /api/health` | 200, PostgreSQL healthy, version = `main` SHA | confirmed |
| `GET /oauth/consent` | 200, 33,271 bytes, renders the consent route | confirmed (HTTP only) |
| `GET /settings/connections` | 200, 33,182 bytes, renders "Connected applications" | confirmed (HTTP only) |
| MCP protected-resource metadata `…/functions/v1/mcp/.well-known/oauth-protected-resource` | 200, `resource` = `…/functions/v1/mcp`, `authorization_servers` = `…/auth/v1`, `bearer_methods_supported: ["header"]` | confirmed |
| Authorization-server metadata | 200; issuer `…/auth/v1`; code + refresh grants; `client_secret_basic`; S256 **and `plain`**; advertises `phone` | confirmed |
| JWKS | 200, one **ES256** signing key | confirmed |
| MCP `initialize` | 200, protocol `2025-11-25`, `serverInfo citiviser 0.1.0` | confirmed |
| `mcp_live_smoke.py` | 0 failures, 3 warnings: no DCR, no CIMD, `plain` PKCE advertised; all 21 tools listed; all 21 anonymous calls return one `mcp/www_authenticate` challenge; GET → 405; malformed JSON → 400; invalid JSON-RPC → 400 | confirmed |

**Not verified by these checks:** appearance, layout, accessibility, mobile behaviour, console errors, real sign-in, real ChatGPT connection, any authenticated tool call.

---

## 5. Vercel, Cloudinary and Supabase (read-only, no secrets read or printed)

**Vercel** (project `citiviser`, id `prj_yEpuvv7L6lCZmsYYtpCiryaVZEzG`, team `abhijeet-jains-projects-6ef9200f`)
- Production target: canonical `main` branch, auto-promoted, `citiviser.vercel.app` plus per-deployment hosts.
- Crons live on the project and match `vercel.json` (two entries).
- Function defaults: region `icn1`, 300 s timeout, fluid compute.
- Production-only secrets are configured for AI, cron and media capabilities; several legacy `FIREBASE_*` variables still exist (production only). Values were not read. The `POSTGRES_*` group from the old Neon integration is present but empty.
- **Not inspectable with the connected tools:** the value of `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED`, domain verification records, deployment-protection settings, Vercel plan, and build logs. Do not assume them.

**Cloudinary** (cloud `zobo-lac`, Free plan)
- 83 resources / 138 objects / 207 MB storage; 0.22 of 31 monthly credits used (0.71 %); 55 derived assets; 2 transformations; 28 requests; 35.4 MB bandwidth.
- No asset was listed in detail, transformed, renamed or deleted. No cleanup was performed or recommended here.

**Supabase** (project `ckdcdelruphylesnmwjv`, read-only SQL as `supabase_read_only_user`)
- 15 public base tables, 34 public RLS policies.
- Drizzle ledger: **19 rows / 19 distinct hashes**.
- `public.citiviser_mcp_oauth_resource_clients`: **1 row, 0 enabled**.
- `public.citiviser_mcp_access_token_hook(...)`: present (1 function).
- Business data: venues 0, leads 0, bookings 0.
- Identity: `public.users` 13 rows — 2 canonical (`id = supabase_uid`), 11 non-canonical. `auth.users` 5. `auth.oauth_clients` 1. `auth.oauth_consents` 0.
- Supabase migration history: 24 entries; 0018 `mcp_project_bound_oauth_resource_audience` (20261219141934) present; **0012 appears six times** (`0012`, `0012b`–`0012f`) and includes manual reconciliation rows (`reconcile_drizzle_ledger_0007_0017_retry`).

---

## 6. Issue register

Severity: **S1** blocks a release gate or can corrupt data; **S2** high operational/security risk; **S3** correctness or maintainability; **S4** hygiene.
"Risk" means engineering risk, not a time estimate.

### S1-1 — `mavis` migration numbering collides with `main`; merging it would corrupt the migration lineage
- **Evidence (confirmed):** `origin/mavis` is 411 commits ahead / 355 behind `main`, 466 files differ. It ships **different files under the same numbers**: `0008_content_integrity_fixes.sql` vs main `0008_admin_lead_queue_index.sql`; likewise `0009`, `0010`, `0011`, `0012`, `0013`, `0014`. Main is already applied to Production through `0018` (ledger 19/19).
- **Affected:** `db/migrations/*`, `db/migrations/meta/_journal.json`, PR #22.
- **Repro:** `git diff --name-only origin/main...origin/mavis | grep '^db/migrations/'` → 9 paths, 7 of them reusing existing numbers with different names.
- **Dependency:** none. Do not merge PR #22 as-is.
- **Proposed task:** "Re-number the seven colliding `mavis` migrations above 0018 in a new branch off `main`, regenerate the journal, delete superseded duplicates, then run the full schema replay and both migration-contract jobs."
- **Risk:** high — duplicate timestamps/tags cause Drizzle to skip or double-apply; a partially applied chain on Production cannot be reversed by a later migration.
- **Acceptance:** schema replay applies exactly `N` migrations once (`drizzle.__drizzle_migrations` count = number of SQL files); replay is idempotent on second run; `git diff` shows no reused migration number; PR #22 is closed or replaced.

### S1-2 — Authenticated OAuth is still unproven end to end, and every protected tool fails closed
- **Evidence (confirmed):** `auth.oauth_clients` = 1, but the allowlist row is `enabled = false` (1 row, 0 enabled). `auth.oauth_consents` = 0. The smoke script reports `authenticated_oauth=NOT_TESTED`. Discovery advertises no DCR and no CIMD, so only a manual client works.
- **Partially confirmed:** the runbook (`docs/MCP_CHATGPT_DEPLOYMENT_RUNBOOK.md:21`) states the Production `CITIVISER_MCP_OAUTH_APPROVALS_ENABLED` is `false`; the audit could not read that Vercel value with the connected tools. `/oauth/consent` returning 200 means the route renders, not that approvals are on.
- **Affected:** `supabase/functions/mcp/index.ts` (allowlist gate), migration `0018`, `app/oauth/consent/page.tsx:32`.
- **Repro:** run the smoke script, then attempt `tools/call` with a token for the registered client — it must be refused while the allowlist row is disabled.
- **Dependency:** owner action in Supabase Auth (hook+toggle), Edge secret `MCP_ALLOWED_OAUTH_CLIENT_IDS`, Vercel gate.
- **Proposed task:** "Add a staging-only authenticated smoke: authorize, exchange code, call one read tool, refresh, revoke, and assert each step; record token claims without printing the token."
- **Risk:** high — the first real client attempt is currently the first real test.
- **Acceptance:** an authenticated `search_venues` call returns 200 with data; refresh returns a new access token; revoked token returns the challenge; consent approve and deny both observed; all four results stored as CI evidence.

### S1-3 — Identity crosswalk is unresolved and the profile table has orphan rows
- **Evidence (confirmed):** `public.users` 13 rows, only 2 canonical (`id = supabase_uid`), 11 non-canonical; `auth.users` 5. Therefore at least 8 profiles have no Auth user, and every MCP account-scoped read/write fails closed.
- **Affected:** `supabase/functions/mcp/index.ts` (canonical crosswalk), `lib/auth.ts`, `lib/supabase/mirror.ts`, PR #123.
- **Repro:** `SELECT count(*) FROM public.users WHERE id = supabase_uid` → 2; `SELECT count(*) FROM auth.users` → 5.
- **Dependency:** owner-reviewed identity decisions; no email-only linking.
- **Proposed task:** "Produce an aggregate-only crosswalk report (no PII), classify the 11 rows as live/orphan/duplicate, and add a fail-closed reconciliation script with dry-run output."
- **Risk:** high — a wrong mapping would let one person act on another's bookings.
- **Acceptance:** each active Auth user has exactly one canonical profile; zero profiles reference a non-existent Auth user; reconciliation script is idempotent and prints counts only.

### S2-1 — No encrypted backup / isolated restore evidence exists
- **Evidence (unverified):** the runbook lists backups as an open blocker; no restore artefact, checksum or log was found in the repository. Supabase project organisation is on a plan without managed backups (owner-reported; not inspectable here).
- **Dependency:** owner action (off-site dump + Storage export).
- **Proposed task:** "Document and execute a database + Storage export with checksums into encrypted storage, then restore into an isolated PostgreSQL 17 database and attach the restore log."
- **Risk:** high — irreversible data loss if Production is damaged.
- **Acceptance:** restore log with matching row counts for the 15 tables and a verified object count for Cloudinary/Supabase Storage; artefacts referenced from `docs/BACKUP.md`.

### S2-2 — Migration history has repeated and manual entries, so schema provenance is not reproducible from the repo alone
- **Evidence (confirmed):** Supabase history contains `0012` and `0012b`–`0012f` (six applications) plus `reconcile_drizzle_ledger_0007_0017_retry` and `0014_mcp_venue_claim_requests_retry`. The repository has exactly one `0012` file and one `0014` file. A fresh replay cannot reproduce the record.
- **Affected:** `db/migrations/0012_mcp_rate_limit_and_actions.sql`, `db/migrations/0014_mcp_venue_claim_requests.sql`, `db/bootstrap/supabase-surface.sql`.
- **Repro:** `SUPABASE_LIST_MIGRATION_HISTORY` on `ckdcdelruphylesnmwjv`, compare with `ls db/migrations/*.sql`.
- **Proposed task:** "Add a documented, read-only drift check that compares Supabase migration history names with the repository journal and fails on any extra or missing entry."
- **Risk:** medium-high — future operators cannot tell which SQL actually ran.
- **Acceptance:** CI or a runbook command prints a one-line PASS/FAIL drift report; the six `0012*` entries are explained in `docs/POSTGRES.md`.

### S2-3 — Repository security settings are disabled
- **Evidence (confirmed):** secret scanning, push protection, non-provider pattern scanning and Dependabot security updates are all `disabled`; no license is declared. Branch protection and rulesets could not be read (GitHub returns 401/empty without authentication).
- **Proposed task:** "Enable secret scanning and Dependabot security updates; add a ruleset requiring the CI check on `main`."
- **Risk:** medium — a leaked key or a forced push would not be caught by the platform.
- **Acceptance:** repository API reports `secret_scanning: enabled`, `dependabot_security_updates: enabled`, and a ruleset that requires the CI check.

### S2-4 — Public claim is ahead of the data: 0 venues, 0 leads, 0 bookings
- **Evidence (confirmed):** Production counts are zero. The homepage and README describe "India's AI-verified marketplace" and "AI-verified listings".
- **Affected:** `app/page.tsx`, city routes (intended `noindex` when empty), `lib/blogPublicationPolicy.ts` (claim guard already on `main`).
- **Proposed task:** "Confirm every public surface shows the empty/unavailable state, not a verified-inventory claim, while counts are zero; add one regression test per surface."
- **Risk:** medium — consumer-protection and advertising-accuracy risk, and the ChatGPT listing-verification story cannot be demonstrated on empty data.
- **Acceptance:** with zero venues, no page asserts verified inventory or ratings; tests fail if such copy returns.

### S3-1 — The Production smoke job was broken by a missing checkout step and only runs on `main`/schedule
- **Evidence (confirmed):** run 50592215367 failed at the smoke step with no preceding checkout. Fixed in `39c2e5e`. `.github/workflows/mcp-edge.yml` still limits `live-smoke` to `main` or `schedule` plus a repository variable gate, so a change to `scripts/mcp_live_smoke.py` is never exercised against Production before merge.
- **Proposed task:** "Add a PR-path check that runs the smoke script in `--dry-run`/parse-only mode, and assert the live-smoke job always has a checkout step."
- **Risk:** medium — the same class of failure can merge again silently.
- **Acceptance:** a PR that edits the smoke script fails if the script cannot parse its own arguments; the workflow contains an explicit checkout in the live-smoke job.

### S3-2 — Stale documentation contradicts deployed state
- **Evidence (confirmed):**
  - `README.md:134` — "SQL migrations (0000–0003)"; the repository has 0000–0018.
  - `docs/MCP_CHATGPT_BOOKING.md:1` — "Edge Function `mcp` v15"; `supabase/functions/mcp/README.md` states v16 (both claim to be current).
  - `docs/MCP_CHATGPT_BOOKING.md:221` — "the main Production app still returns 404 for both" consent routes; both return 200 today.
  - `docs/OPERATIONS.md:29` — "Playwright suite (currently 37 tests)"; the Vitest suite alone is 74 files.
  - `README.md` deployment section lists `/api/seo/index-all` and `/api/cron/retention` as crons, which matches `vercel.json`, but the same table also lists routes as "not scheduled" without dating the snapshot.
- **Classification:** stale (both sides recorded; deployed behaviour wins).
- **Proposed task:** "Correct the four stale statements, date each page, and add a check that fails when a doc claims a route status that `/api/health`-style probes contradict."
- **Risk:** low-medium — operators act on wrong runbooks.
- **Acceptance:** no document claims a 404 consent route or v15 Edge version; `README.md` migration range matches the journal; every MCP document carries a date and a "verified by" line.

### S3-3 — 26 open pull requests and 52 open issues, mostly unreviewed Dependabot bumps
- **Evidence (confirmed):** 18 Dependabot PRs dated 2026-12-02..12-18, plus security PRs #117–#123, #99–#105, and draft #22. Several are now superseded by `main` content (for example `lib/oauthConsent.ts`, `app/oauth/consent/page.tsx`, `lib/blogPublicationPolicy.ts` and migration 0018 all exist on `main`).
- **Proposed task:** "Close superseded PRs with a one-line reason, group the Dependabot minors into one reviewed PR, and keep the majors isolated."
- **Risk:** medium — an unread security patch and a legitimate one look the same in the queue.
- **Acceptance:** open PR count ≤ 5 excluding draft #22; each closed PR names the commit on `main` that superseded it.

### S4-1 — Legacy Firebase variables remain in the Production environment
- **Evidence (confirmed):** `FIREBASE_ADMIN_PRIVATE_KEY`, `DISABLED_LEGACY_*` entries exist on the Vercel project (production target). Values were not read. `next.config.mjs` still allows Firebase Storage image hosts for historic rows.
- **Proposed task:** "Confirm no code reads these names, then remove them and the remaining Firebase image hosts in one change."
- **Risk:** low — unused secret surface and reviewer confusion.
- **Acceptance:** `grep -r FIREBASE_` in `app lib db scripts proxy.ts` returns only the legacy backfill comment; Production env lists no `FIREBASE_*` key.

### S4-2 — OAuth discovery advertises weaker options than the client should use
- **Evidence (confirmed):** metadata advertises `plain` PKCE and a `phone` scope; the smoke script warns about both. Neither is a Citiviser defect (Supabase-managed), but a client could negotiate them.
- **Proposed task:** "Record in the runbook that only S256 and email/Google sign-in are accepted, and add the assertion to the smoke script."
- **Risk:** low — depends on the client's choices.
- **Acceptance:** the smoke script fails if `code_challenge_methods_supported` omits S256; the runbook states the client-side restriction.

### S4-3 — Uncommitted audit artefact in the chat branch
- **Evidence (confirmed):** `MCP_CHATGPT_AUDIT_2026-12-19.md` is untracked, and now partly contradicted by this baseline (it predates PRs #132/#133 merging).
- **Proposed task:** "Either commit it as historical evidence with a superseded banner, or delete it."
- **Risk:** low.
- **Acceptance:** `git status` is clean on the chat branch; any committed audit names the SHA it describes.

---

## 7. Branch / PR / deployment matrix

| Branch | PR | State | Commits not in `main` | Files differing from `main` | Release note |
|---|---|---|---|---|---|
| `main` | — | deployed | — | — | Production `dpl_C3Fqm…`, SHA `02222d3` |
| `fix/mcp-live-smoke-checkout-2026-12-20` | #133 | merged 2026-12-20 | 0 | 0 | Fix is live |
| `fix/mcp-env-bound-resource-2026-12-18` | #132 | merged 2026-12-20 | 0 | 0 | 0018 + consent surface live |
| `feat/chatgpt-mcp-guest-host-2026-12-17` | #131 | merged 2026-12-18 | 0 | 0 | 21-tool release live |
| `mavis` | #22 | open, **draft**, last update 2026-10-31 | 411 | **466** | **Blocked: S1-1 migration collision** |
| `fix/auth-mirror-uid-conflict-fail-closed-2026-11-11` | #123 | open draft | 7 | 325 | Relevant to S1-3; rebase needed |
| `fix/public-venue-verification-boundary-2026-11-11` | #120 | open draft | 68 | 336 | Superseded in part by #131; verify before reuse |
| `fix/mcp-resource-audience-client-allowlist-2026-11-10` | #119 | open | 14 | 324 | Superseded by 0017/0018 on `main` |
| `fix/mcp-exact-resource-audience-2026-11-10` | #118 | open | 5 | 324 | Superseded by 0017/0018 |
| `feat/chatgpt-oauth-consent-surface-2026-11-10` | #117 | open | 19 | 321 | Consent files already on `main` |
| `fix/blog-publication-claim-guard-2026-11-10` | #113 | open | 3 | 335 | `lib/blogPublicationPolicy.ts` already on `main` |
| `fix/oauth-data-api-least-privilege-2026-11-03` | #103 | open draft | 89 | 341 | Superseded by 0010/0012 |
| `integration/chatgpt-mcp-authorization-2026-11-04` | #105 | open draft | 186 | 341 | Superseded by #131 |
| `fix/oauth-consent-chatgpt-2026-11-03` | #99 | open | 52 | 334 | Superseded |
| Dependabot branches (18) | #75–#83, #127, #128 | open | varies | varies | S3-3 |
| `fix/auth-canonical-redirect` | — | no PR | 0 | 0 | Already in `main` |

**Deployments (production target only, newest first):** `02222d3` READY/PROMOTED (current) → `e3b7b5c` READY → `9ed4102` READY → `499880e` READY → `900a079` READY.

---

## 8. Proofs that are unavailable (do not infer health)

1. **Supabase Auth dashboard state** — Custom Access Token Hook enabled/disabled, OAuth Server settings, and Edge Function version/`verify_jwt` for `mcp`. Not exposed by the connected tools; the README's "v16, hook enabled" is owner-reported and only partly corroborated (the SQL function exists).
2. **Edge secrets** — `MCP_ALLOWED_OAUTH_CLIENT_IDS`, `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` presence or values.
3. **Vercel env values, domain verification, deployment protection, plan** — tool output shows keys and targets only; values were not read.
4. **Backups and restore** — no backup artefact, checksum or restore log exists anywhere in the repository or in the connected accounts.
5. **RLS effectiveness in production** — 34 policies and 15 tables were counted; no policy was executed as `anon` or `authenticated`.
6. **Real email/SMS delivery** — Resend/Fast2SMS were not exercised (no send permitted).
7. **Authenticated ChatGPT connector** — not attempted; also plan-gated for the owner's current ChatGPT surface.
8. **Browser/visual/accessibility QA** — not performed. Playwright was not run locally (needs a seeded database and the auth stub). No screenshot or viewport check was made.
9. **GitHub branch protection / rulesets** — unauthenticated API returned 401/empty.
10. **CI job logs** — GitHub does not serve logs for this repository without authentication; only job/step conclusions were used, so root-cause text for run 50592215367 is inferred from the missing checkout step, not read from the log.
11. **Cloudinary asset inventory detail** — only account-level usage was read; individual asset metadata, transformations and delivery health are unverified.

---

## 9. Suggested next prompt (single, safe, no production writes)

> "Create a branch off `main` called `audit/baseline-fixes-2026-12-20`. In it: (1) correct the four stale documentation statements listed in S3-2 and date each page; (2) close the superseded PRs identified in §7 with a one-line reason each; (3) add a repository drift check that compares Supabase migration history with `db/migrations/meta/_journal.json` and prints PASS/FAIL; (4) enable secret scanning and Dependabot security updates on the repository. Run lint, type-check, tests and build. Do not touch Production, do not merge, and do not renumber any migration."
