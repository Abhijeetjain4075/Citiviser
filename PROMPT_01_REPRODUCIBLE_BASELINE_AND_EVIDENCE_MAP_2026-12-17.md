# Prompt 01 — Reproducible baseline and evidence map

**Observed (UTC):** 2026-12-17T05:48:38Z to 2026-12-17T06:05Z

**Repository:** `Abhijeetjain4075/Citiviser`

**Working branch:** `prompt-pack-corrective-2026-12-17` at `8f0757c4a304166339bb39ae37871c078f61ca2c` (local only, not pushed)

**Mode:** Read-only. No production write, migration, deployment, DNS, billing, secret, Cloudinary asset, or branch-protection change was made.

**Decision:** **CONDITIONAL.** The repository, toolchain, deployment, and live public surface are observable. Release gates are not green: `main` CI fails the dependency audit gate on a critical dev-only Vite advisory, and `main` protection has no required status checks.

## 1. Current truth snapshot

| Item | Observed |
|---|---|
| UTC time | `2026-12-17T05:48:38Z` (start); `2026-12-17T06:05Z` (end) |
| Repository | `Abhijeetjain4075/Citiviser`, public |
| Default branch | `main` |
| Remote `main` HEAD | `499880ebf7a86f2bb2f6c43e36c115d3038cb459` (2026-12-15T16:11:39Z, merge of admin booking delete/homepage refresh) |
| Working branch HEAD | `8f0757c4a304166339bb39ae37871c078f61ca2c` (2026-12-17T05:28:00Z, PDF archive + Prompt 02 report) |
| Working branch vs `main` | 8 ahead, 0 behind; 65 files changed, +5,259 / −340 |
| Local git status | Clean |
| Production URL | `https://citiviser.vercel.app` |
| Production code reported by `/api/health` | `499880e` |
| Repository push time | `2026-12-17T04:13:12Z` (the `r06.1` branch push; `main` itself unchanged) |

## 2. Package manager, runtime, and root scripts

- Package manager: **npm** (`package-lock.json`, lockfileVersion `2`; no yarn/pnpm/bun lockfile).
- Local toolchain: Node `v24.22.1`, npm `11.19.1`, TypeScript `5.9.3`.
- CI Node version: `24` (`.github/workflows/ci.yml:29`, `:182`, `:297`).
- Root scripts (`package.json:5-22`): `dev`, `build`, `start`, `lint`, `type-check`, `test`, `test:watch`, `test:coverage`, `db:generate`, `db:bootstrap`, `db:migrate`, `db:push`, `db:studio`, `db:seed`, `auth:invite:supabase`, `test:e2e`, `audit:identity`.
- Key declared versions: `next` `16.4.6` (`package.json:44`), `vite` `^8.3.5` (`package.json:78`, devDependency), `@playwright/test` `^1.63.0` (`package.json:61`).
- Only two workflows exist: `.github/workflows/ci.yml` and `.github/workflows/mcp-edge.yml`.

### Local baseline checks

| Check | Command | Exit | Result |
|---|---|---:|---|
| Production dependency audit | `npm audit --omit=dev --json` | **0** | 0 vulnerabilities (416 prod dependencies in audit metadata) |
| Full dependency audit | `npm audit --json` | **1** | 1 critical vulnerability: `vite` `8.3.5`, GHSA-p4f5-76q4-ffq7, range `>=8.3.0 <8.3.7`, direct devDependency, `fixAvailable: true` |
| TypeScript | `npm run type-check` | **0** | `tsc --noEmit` clean |
| Unit tests | `npm test` | **0** | 64 test files passed, 2 skipped; 496 tests passed, 11 skipped, 0 failed |

- Production build, lint, coverage, E2E, and migration replays were **not re-run** in this fresh pass. Earlier branch evidence exists in the repository reports; it is not a fresh Prompt 01 observation.
- Advisory detail from `npm audit`: "Vite: Network-exposed development server permits remote code execution", CWE-116, CVSS score field `0` with no vector in the audit payload. The advisory range starts at `8.3.0` and ends before `8.3.7`.

## 3. Branch comparison (release-relevant branches)

Fresh remote refs from `git ls-remote` and GitHub compare API against `main` (`499880e`).

| Branch | Remote HEAD | Compare to `main` | Changed files | Release relevance |
|---|---|---|---|---|
| `main` | `499880e` | baseline | — | Deployed production code |
| `r06.1-corrective-2026-12-16` | `eebb1bd` | ahead 7, behind 0 | 63 | Current corrective work; deployed as preview at `eebb1bd`; CI run `#1047` failed audit gate |
| `r06-final-acceptance-2026-12-16` | `44dd23f` | ahead 2, behind 0 | 23 | Acceptance reports; preview deployment exists |
| `feat/mobile-api-bff-2026-12-10` | `966542d` | diverged: ahead 12, behind 23 (merge-base `665958f`) | 46 | Early Android/mobile BFF work; not release-ready |
| `mavis` | `331d799` | diverged: ahead 411, behind 81 (merge-base `3f30156`) | 183 | Large draft PR #22 bundle; not approved |
| `prompt-pack-corrective-2026-12-17` | local `8f0757c`, not on GitHub | ahead 8, behind 0 | 65 | This prompt-pack branch |
| PR #120 branch `fix/public-venue-verification-boundary-2026-11-11` | remote | diverged: ahead 68, behind 45 | 28 | Public verified-only venue boundary; PR is open, not draft |
| PR #123 branch `fix/auth-mirror-uid-conflict-fail-closed-2026-11-11` | remote | diverged: ahead 7, behind 45 | 4 | Identity fail-closed fix; PR is draft |
| PR #103 branch `fix/oauth-data-api-least-privilege-2026-11-03` | remote | diverged: ahead 89, behind 51 | 17 | OAuth/PostgREST least privilege; PR is draft |
| PR #113 branch `fix/blog-publication-claim-guard-2026-11-10` | remote | diverged: ahead 3, behind 49 | 3 | Unsupported-claim guard; PR is open |

- 26 open pull requests exist in total. Relevant status: #120 open (not draft), #123 draft, #103 draft, #113 open, #22 draft (`mavis`), plus a batch of Dependabot PRs.
- The prompt-pack PDF's "before you run" facts are stale on some points: it cited `main` at `665958f4…` and mobile branch at `966542d0…`; current `main` is `499880e`, and mobile is 12 ahead / 23 behind, not simply 12 ahead.

## 4. GitHub Actions and branch governance

### `main`

Latest CI run is **#1045**, id `49585957171`, event `push`, head `499880e`, created `2026-12-15T16:11:45Z`, **failure**.

Jobs:
- `Full schema replay (PostgreSQL 16)` — success
- `Migration contract (PostgreSQL 16)` — success
- `Migration contract (PostgreSQL 17)` — success
- `End-to-end suite (seeded PostgreSQL, auth stub, lead + booking)` — success
- `validate` — failure at step 12, `Enforce dependency audit gates`

Main CI runs `#1038` through `#1045` (observed series from 2026-12-14 onward) all concluded failure. Scheduled `MCP Edge Function` runs succeed, most recently #315 id `49986715188` at `2026-12-17T05:49:00Z` on `499880e`.

### `r06.1-corrective-2026-12-16`

- **#1047**, id `49973916380`, event `push`, head `eebb1bd`, created `2026-12-17T04:13:14Z`, **failure**: same four jobs pass, `validate` fails step 12 `Enforce dependency audit gates`.
- Earlier **#1046**, id `49828447680`, head `fb8bb9c`, `2026-12-16T15:07:44Z`, **success**.

### Branch protection

`GITHUB_GET_A_BRANCH` for `main` returned:
- `protected: true`
- `protection.enabled: true`
- `required_status_checks.checks: []`
- `required_status_checks.contexts: []`
- `required_status_checks.enforcement_level: "off"`

So `main` has a protection record, but **no required status checks are enforced**. The prompt-pack branch is not pushed and has no GitHub CI run.

## 5. Vercel metadata (read-only, no secrets decrypted)

| Item | Observed |
|---|---|
| Account | `therealabhijeetjain@gmail.com`, username `abhijeetjain4075` |
| Plan | `hobby` (billing plan `hobby`, status `active`) |
| Team | `Abhijeet Jain's projects`, id `team_sZFpcYjSuzfcIK9DpF1kTAYu` |
| Project | `citiviser`, id `prj_yEpuvv7L6lCZmsYYtpCiryaVZEzG` |
| Production deployment | `dpl_A6Lv8E3scoQGDGm4fHrByJuktvpP`, git ref `main`, SHA `499880e`, state READY, substate PROMOTED, target `production` |
| Latest preview deployment | `dpl_4CruVmh3pW91mgDckGMnmYYxv1iG`, git ref `r06.1-corrective-2026-12-16`, SHA `eebb1bd`, state READY, substate STAGED, target `null` |
| Function region | `icn1` |
| Function timeout / memory | 300 s default, standard memory, fluid true |
| Crons on project | `/api/cron/retention` at `30 2 * * *`; `/api/seo/index-all` at `0 14 * * *` |
| Git integration | GitHub repo id `1169036691`, Vercel project `citiviser` |

- Environment metadata was inspected without decryption. Sensitive keys are masked (`value: ""` or `sensitive`/`encrypted`), including `GROQ_API_KEY`, `CRON_SECRET`, `POLLINATIONS_API_KEY`, `FIREBASE_ADMIN_PRIVATE_KEY`, `POSTGRES_URL`, `POSTGRES_PASSWORD`, and Cloudinary settings. Several legacy Firebase variables remain present with `DISABLED_LEGACY_` names; no runtime use was tested here.
- Full env listing was truncated, so a complete target-by-target preview/production isolation proof was not obtained. Do not treat preview isolation as approved.
- No deployment was created, promoted, rolled back, or changed.

## 6. Cloudinary read-only usage

Observed `2026-12-17` (`CLOUDINARY_GET_USAGE`, last updated `2026-12-16`):

| Metric | Value |
|---|---:|
| Plan | Free |
| Credits used / limit | 0.22 / 31 (0.71%) |
| Storage | 207,198,365 bytes (0.19 credits) |
| Bandwidth | 35,359,717 bytes (0.03 credits) |
| Requests | 28 |
| Resources | 83 |
| Objects | 138 |
| Derived resources | 55 |
| Transformations | 2 |
| Seconds delivered | 0 |

- Asset metadata search returned `total_count: 83`. It includes 11 temporary venue folders under `citiviser/venues/temp_*` (most recent `temp_1797349211293`, `2026-12-15T15:40:15Z`; oldest `temp_1775648941524`, `2026-04-08T11:49:04Z`), the asset `citiviser/base-transparent`, and Cloudinary sample/demo assets.
- The search included `resource_type:image OR resource_type:raw OR resource_type:video`; no raw/PDF host-document resources appeared in the returned 83 assets. No deletion, rename, re-tag, upload, preset, or secret change was made.
- Usage is well below the Free plan limit. Retention/rights review belongs to Prompt 19; do not delete assets from this snapshot.

## 7. Public site (no-cost HTTP checks)

| Request | Result |
|---|---|
| `GET /` | 200, `text/html; charset=utf-8`, 109,346 bytes, HTTP/2, `server: Vercel` |
| `GET /venues` | 200, 43,458 bytes |
| `GET /blog` | 200, 243,406 bytes |
| `GET /blog/citiviser-png-transition-advisory` | 200, 93,951 bytes |
| `GET /api/venues?limit=1` | 200, `application/json`, 13 bytes (empty catalogue) |
| `GET /api/health` | 200, `{"ok":true,"uptime":0,"version":"499880e","checks":{"postgres":{"ok":true,"latencyMs":4}}}` |
| `GET /robots.txt` | 200, `text/plain`, 4,664 bytes |
| `GET /sitemap.xml` | 200, `application/xml`, 24,944 bytes, 131 `<loc>` entries |
| `GET /feed.xml` | 200, `application/rss+xml`, 107,525 bytes |
| `GET /atom.xml` | 200, `application/atom+xml`, 58,897 bytes |
| `GET /admin` (anonymous) | 307 redirect |
| `GET /guest` (anonymous) | 307 redirect |
| `GET /journal/venue-guide-0.png` | 200, `image/png`, 16,021 bytes |

- `https://www.citiviser.com` did not resolve (`curl` error 6, could not resolve host). The canonical deployed host is `https://citiviser.vercel.app` per repository config and live response.
- Public script chunk `/_next/static/immutable/chunks/1zqe2hqx-ys0k.js` contains `ckdcdelruphylesnmwjv`, matching the repository's configured Supabase project.
- Observed security headers on `/`: CSP, HSTS `max-age=63072000; includeSubDomains; preload`, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy`, COOP/COEP/CORP.
- No authenticated browser journey, form submission, admin flow, or payment flow was attempted.

## 8. What could not be inspected or proven here

- Authenticated owner/admin/host/guest flows on production (no credentials were available or used).
- Decrypted Vercel secret values (intentionally not decrypted).
- Complete Vercel environment target isolation across every variable (listing was truncated).
- Production write paths, booking/payment mutations, and admin authorization in a live session.
- Legal ownership/rights of 83 Cloudinary assets from metadata alone.
- Browser visual and accessibility review (no browser automation used in this pass; HTTP checks only).
- Supabase backup/restore capability is recorded in the Prompt 02 report and remains unavailable (`backups: []`, PITR disabled).

## 9. Issue register

| ID | Severity | Finding | Evidence | Affected area / next prompt |
|---|---|---|---|---|
| P01-01 | **P1** | `main` CI is red because the full dependency audit gate fails on critical `vite` `8.3.5` (GHSA-p4f5-76q4-ffq7). Production audit is clean; the failing package is a direct devDependency. | `package.json:78`; `npm audit --json` exit 1; `.github/workflows/ci.yml:36,40,46,70`; run `#1045` / `#1047` step 12 | CI/release gate; Prompt 08. Fix has `fixAvailable: true`; do not weaken the gate. |
| P01-02 | **P1** | `main` protection has required status checks disabled (`enforcement_level: off`, empty checks/contexts). | `GITHUB_GET_A_BRANCH main` output; `.github/workflows/ci.yml` | Branch governance; Prompt 08. |
| P01-03 | **P1** | Production serves `499880e`; the corrective branch `r06.1` (`eebb1bd`) and prompt-pack branch (`8f0757c`) are not deployed. | `/api/health` version `499880e`; Vercel deployment `dpl_A6Lv8E...` | Release management; do not merge/deploy without approval. |
| P01-04 | **P1** | Production catalogue is empty: `/api/venues?limit=1` returns an empty JSON payload and the sitemap has 0 venue detail URLs; Supabase `venues` has 0 rows. | HTTP checks; Prompt 02 query | Data/product blocker; owner confirmation. |
| P01-05 | **P1** | Public repository has 26 open PRs, including diverged release-relevant branches (`feat/mobile-api-bff-2026-12-10` 12 ahead/23 behind; `mavis` 411 ahead/81 behind; public-visibility PR #120 68 ahead/45 behind). | GitHub compare API; open PR list | Branch governance, review; Prompt 08 and later dependent prompts. |
| P01-06 | **P2** | README still claims "AI-verified marketplace" and "AI-verified listings" even though the listing AI only enhances text and does not establish ownership, existence, inspection, image authenticity, or payment. | `README.md:3,35,45,54-57`; prior audit findings | Truthful claims; Prompt 13. |
| P01-07 | **P2** | Local full audit reports a critical dev-only vulnerability while prod audit is clean; CI's gate behavior and developer environment risk differ. | Audit outputs above | Dependency management; Prompt 08. |
| P01-08 | **P2** | Live public checks cover public 200/307 routes only; authenticated and mutating journeys remain unproven. | Evidence boundary above | Verification gap; later prompts / owner session. |

## 10. Evidence boundary and verdict

- **Proven:** default branch and exact SHAs, branch divergence, current CI conclusions, dependency audit results, local type-check/unit tests, Vercel production/preview/account metadata, Cloudinary usage/assets metadata, public HTTP surface, and `main` protection configuration.
- **Not proven:** production write/auth flows, full preview isolation, Cloudinary asset rights, and E2E browser behavior from this fresh pass.
- **Verdict:** baseline established and reproducible; release gate remains blocked by P01-01 and P01-02. Stop after Prompt 01 review before starting Prompt 02.
