# R-06.1 Owner Actions and Blockers

**Date:** 2026-12-16
**Branch:** `r06.1-corrective-2026-12-16`
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`

No production action is authorized automatically. The following items require the owner, DBA, or platform account holder.

## P0 / Release-blocking owner actions

1. **Protect production database and restore path (F-025, F-026, F-027)**
   - Create a restorable backup or enable PITR on the Supabase project.
   - Re-measure production schema drift with a read-only production DB connection.
   - Review and apply pending migrations `0007`–`0011` only after a backup/restore rehearsal and duplicate-slug cleanup.
   - Apply least-privilege migration `0010` and verify effective privileges.
   - Do not modify production schema from this branch without explicit change approval.

2. **Approve and control release (F-030/F-039 and branch governance)**
   - Enable GitHub branch protection/rulesets on `main` with required CI checks and no direct force-push/deletion.
   - Review the R-06.1 diff and CI results.
   - Explicitly authorize merge and deployment. This run did not merge, deploy, or open a PR.

3. **Preview deployment isolation**
   - Vercel auto-created a Preview for the R-06 branch at `44dd23f` (`dpl_F1HiGbUVbdUFHEcv6vLU6SW4Dsok`).
   - `DATABASE_URL` target was observed as `production` only, but the full env-target audit was truncated and legacy variables exist.
   - Owner must confirm Preview has no production write-capable secrets (DB, service role, admin bootstrap, payment/email) before relying on Preview deployments or opening PRs.

## P1 owner actions

4. **Admin identity policy (F-036, F-022, F-028)**
   - Confirm production `ADMIN_EMAIL` and legacy aliases (`Admin_Email`, `admin_email`, disabled `NEXT_PUBLIC_*`).
   - Remove hard-coded owner fallback/duplicate aliases after confirming verified account policy.
   - Verify Supabase Auth site URL, redirect allowlist, email verification, captcha/providers.
   - After an authorized deployment, verify authenticated owner `/admin` behavior on production.

5. **Database TLS and network controls (F-023, F-024)**
   - Confirm SSL enforcement for Citiviser DB and that `DATABASE_URL` uses `sslmode=require`.
   - Decide network restrictions given Vercel egress constraints.

6. **Cloudinary hardening (F-012, F-021)**
   - Decide signed uploads or server-mediated upload route with `CLOUDINARY_API_SECRET`.
   - Restrict preset formats/size and protect Free-plan quota.

## P2 product/editorial owner actions

7. **Genuine Journal covers (F-029)**
   - Provide/upload rights-cleared genuine covers for the 121 articles lacking them.

8. **Public venue catalogue (F-038)**
   - Confirm whether an empty public venue catalogue is intended; if not, approve genuine claimed venue data.

9. **Residual engineering/product decisions**
   - F-013: explicit CSRF/Origin protection for custom API routes.
   - F-015: CSP nonce vs caching strategy (`'unsafe-inline'` remains).
   - F-020: API error response shape consistency.
   - F-051: decide whether multi-night `checkoutDate` stays unsupported or becomes a planned feature.
   - F-040: provide Vercel runtime error-group access for historical incident attribution.

## Blockers preventing a higher release decision

| Blocker | Effect |
|---|---|
| No production DB credential / mutation authority | Production schema, RLS/grants, and runtime data paths unverified |
| Empty backups + PITR off | No restore rehearsal; rollback cannot be proven |
| No owner authenticated session | Admin production authorization unverified (F-028) |
| Supabase console not owned/connected | Auth/platform settings unverified (F-022–F-024) |
| Preview environment audit incomplete | PR/preview deployment cannot be treated as isolated |
| `main` unprotected | Release governance weak (F-039) |
| No production release authorization | Merge/deploy prohibited this run |
