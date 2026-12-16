# R-06 Main Branch Governance Report

**Date:** 2026-12-16
**Repository:** `AbhijeetJain4075/Citiviser`
**Mode:** Read-only GitHub inspection. No settings were changed.

## 1. Current settings (observed)

Read-only GitHub integration results for `main`:

| Check | Evidence | Conclusion |
|---|---|---|
| Branch protection | `GITHUB_GET_A_BRANCH main` → `protected: false`; protection disabled, no required checks | `main` is **not protected** |
| Repository rulesets for `main` | `GITHUB_GET_RULES_FOR_A_BRANCH main` → `rules: []` | No rulesets |
| Branch protection detail endpoint | `GITHUB_GET_BRANCH_PROTECTION` → "No branch protection data available" | Consistent with disabled protection |
| Pull-request requirement | None configured | Direct pushes are possible |
| Force-push / deletion controls | No protection rule | Force pushes/deletion are not blocked by GitHub settings |
| Required status checks | None configured | Failed/absent CI does not block merge |
| Administrator bypass | No rules exist | All actors are effectively unrestricted by governance settings |

## 2. CI workflows and release controls

- `.github/workflows/ci.yml` contains:
  - `validate`: locked install, production audit (`--omit=dev --audit-level=moderate`), full audit (`--audit-level=high` via `continue-on-error` consumed by final enforcement step), tests/coverage, lint, type-check, build, final "Enforce dependency audit gates".
  - migration-contract jobs on PostgreSQL 16 and 17.
  - schema-replay job on PostgreSQL 16 (12 migrations, 14 tables, RLS/policies/index/privileges assertions).
  - E2E job with PostgreSQL 16 service, local auth stub, seeded DB, Playwright Chromium, full browser suite.
- Latest `main` run `#1045` (ID `49585957171`) at `499880e` proved the jobs execute: migration contracts, schema replay, and E2E passed; `validate` failed only at the dependency-audit enforcement step (now fixed locally on the R-06 branch, not yet run in CI).
- Inspected action steps use pinned commit SHAs (e.g. `actions/checkout@3d3c42e...`, `actions/setup-node@949feb2...`, `actions/upload-artifact@cf430e0...`). E2E uses local stub values, not production secrets, in the inspected job.
- Vercel deploys production directly from the repository integration. No GitHub deployment approval workflow was observed in the inspected workflows; Vercel project/deployment approval settings were not changed or fully audited.
- Workflow trigger permissions/secrets exposure to untrusted PRs were not exhaustively verified in this read-only pass; recommendation below covers least-privilege review.

## 3. Risk of current state

- A direct push to `main` can deploy unreviewed code to production through Vercel.
- CI failure at `499880e` did not prevent that commit from being merged/deployed.
- R-06 branch cannot be required-checked until protection/rulesets are enabled.

## 4. Recommended minimal branch protection (owner action)

Do not enable under this prompt; recommend the owner apply:

1. Protect `main` with a ruleset/branch protection:
   - Require pull request before merging (at least 1 approval; require re-review on new commits).
   - Require status checks: `validate` (including audit enforcement), migration contract PG16/PG17, schema replay PG16, and E2E. Mark them required and require branches to be up to date.
   - Block force pushes and branch deletion.
   - Include administrators (or document an explicit break-glass procedure).
   - Optionally require linear history/conversation resolution.
2. Require CI to pass before merge; do not bypass the audit gate. Keep `continue-on-error` only as a structured reporting mechanism because the final enforcement step must fail the `validate` job when either audit step fails.
3. Ensure GitHub Actions workflow permissions are least-privilege (`contents: read`) and production secrets are not exposed to untrusted pull-request code.
4. Add deployment protection for production (Vercel deployment checks/approval or tag-based release) if available on the plan.
5. After enabling protection, re-open a PR from the R-06 branch and verify all required checks are reported and enforced.

## 5. Verdict

**BLOCKED — GOVERNANCE NOT ENABLED.** `main` is unprotected, no rulesets/required checks exist, and a failing CI run did not block merge/deploy. Governance requires owner action (F-039).
