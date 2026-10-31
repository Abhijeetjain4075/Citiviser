# Citiviser — Current Deployment Runbook

> **Applies to the Supabase + Vercel application represented by this branch.**
> This file replaces the older Firebase/Firestore deployment guide below it.
> Do not use Firebase setup instructions for the current application.

## 1. Current production architecture

- **Application:** Next.js App Router / TypeScript, deployed on Vercel.
- **Identity:** Supabase Auth. Server authorization derives from verified session claims; client-supplied UIDs are not authorization evidence.
- **Database:** Supabase PostgreSQL through Drizzle ORM and a server-only `DATABASE_URL`.
- **Media:** Cloudinary. The repository can validate returned URLs, but it cannot inspect or prove Cloudinary account-side upload-preset restrictions.
- **AI:** Groq server-side only.
- **Email/SMS:** Resend and Fast2SMS integrations are optional and must be verified with real provider credentials and sender/domain setup.
- **Discovery:** Legacy OSM/Overpass harvesting and the old lead pipeline are deliberately paused pending provider licensing, data-governance review and an approved replacement provider.

## 2. Runtime requirements

- Use the same Node.js major in local development, CI and Vercel. The repository CI currently targets Node.js 24.
- Install using the lockfile: `npm ci`.
- Required checks before release: dependency audit, all unit tests, lint, TypeScript type-check, production build, disposable-PostgreSQL migration-contract tests, and role-aware end-to-end checks.
- Do not run schema migrations from `postinstall`, application startup, or an ordinary preview build.

## 3. Environment variables

Configure each variable in the correct Vercel environment (Production, Preview, Development) and do not put secret values in this repository.

| Variable | Required use |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase browser client key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged Supabase operations; never expose to the browser |
| `SUPABASE_JWT_SECRET` | Server-side HS256 session verification where configured |
| `DATABASE_URL` | Server-only Postgres connection; use the Supabase transaction pooler for serverless application traffic |
| `ADMIN_EMAIL` | Verified break-glass admin bootstrap identity; restrict and monitor its use |
| `NEXT_PUBLIC_APP_URL` | Canonical application origin |
| `GROQ_API_KEY` | Server-only AI inference |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Cloudinary cloud identifier |
| `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Preset name used by browser uploads; not a secret, but its provider-side policy is security-critical |
| `CRON_SECRET` | Random high-entropy bearer secret for scheduled endpoint authentication |
| `RATE_LIMIT_HMAC_SECRET` | Required independent 32-byte random secret for rate-limit HMAC keys; never derive it from database credentials. Rotation resets existing caller buckets. |
| `ERROR_LOG_IP_HMAC_SECRET` | Independent 32-byte random secret for optional IP pseudonymisation in error telemetry. If absent, telemetry omits IP attribution; never reuse the rate-limit key. |
| `RESEND_API_KEY`, `ADMIN_EMAIL`, `EMAIL_FROM` | All three are required for the contact-email delivery path |
| `FAST2SMS_API_KEY` | Optional SMS delivery |
| `INDEXNOW_API_KEY`, `INDEXNOW_HOST` | Optional IndexNow submission |
| `SENTRY_DSN` | Optional error monitoring |
| `GOOGLE_SHEET_WEBHOOK_URL` | Legacy integration; do not enable the paused lead pipeline without a reviewed replacement and data-processing assessment |

For Vercel Cron, Vercel sends `Authorization: Bearer <CRON_SECRET>` automatically when the project environment variable is configured. The route must still fail closed when the secret is unset or the header does not match.

## 4. Current scheduled jobs

The current branch's `vercel.json` contains exactly these two daily UTC schedules:

| Path | Schedule | Behavior |
|---|---:|---|
| `/api/cron/retention` | `0 4 * * *` | Deletes only `error_logs` older than 30 days. Audit, moderation, booking, lead, UTR and financial evidence are preserved pending an approved retention policy. |
| `/api/seo/index-all` | `0 14 * * *` | Submits explicitly allowlisted public URLs, claimed/published venues, published blogs and cities derived from that same claimed/published inventory. |

These endpoints are protected with `CRON_SECRET`. Check their production invocation logs and last-success timestamp in Vercel after deployment; the presence of a `vercel.json` entry is not proof that a scheduled invocation succeeded.

### Deliberately unscheduled or paused endpoints

- `/api/scraper/fuel-pump`: returns `503 DISCOVERY_PROVIDER_NOT_APPROVED`; does not contact OSM/Overpass, scrape external sites, call Groq or write prospects.
- `/api/cron/runPipeline`: returns a paused `503`; it must not run the old Nominatim/Yahoo/Sheets lead-discovery pipeline.
- `/api/cron/auto-blog`: not in the schedule. If explicitly invoked with the bearer secret, it creates a `pending` editorial draft for human review; it must never auto-publish.

Do not re-enable either discovery endpoint until provider licensing, source attribution, personal-data minimization, retention, rate limits, idempotency, human review and adversarial ingestion tests are approved.

## 5. Database migration release procedure

1. Read the current Supabase migration history from the target project.
2. Compare it with every migration in `db/migrations/`; do not infer production state from Git alone.
3. Take an encrypted logical backup using a connection mode supported by the Supabase CLI/Postgres tooling. Supabase documents direct connection for native `pg_dump`/restore; transaction pooler URLs are for serverless application traffic and are not a substitute for a native backup connection.
4. Restore that backup to a separate scratch project and verify that the restore is usable.
5. Apply the pending migrations to an isolated database first. Run migration-contract tests, FK/delete-action tests, RLS/grant verification, app tests and role-aware E2E tests.
6. Review data impact (orphan rows, legacy Firebase UIDs, users/venues identity relationships, active bookings, UTR ledger, audit/moderation evidence) and prepare a rollback/reconciliation plan.
7. Apply production migrations only through an approved release window with a verified pre-change backup and an operator watching the run.
8. Recheck migration history, effective grants, RLS policies, health/readiness, login, customer inquiry, host quote, UTR submit/host-confirm flows and public inventory after deployment.

**Known audit qualification (30 October 2026):** production migration history was last inspected through `0007`; migrations `0008`–`0012` existed in the remediation branch but had not been applied to production in that audit. Re-query Supabase before any release; never assume this historical observation is still the live state.

## 6. Cloudinary account-side controls

The app validates Cloudinary image URLs and response payloads, but that does not enforce provider-side upload restrictions. Before accepting live host uploads, verify in the Cloudinary console:

- Only the intended unsigned preset is enabled for this app, and it is not shared with unrelated workloads.
- The preset locks upload folder/path, allowed resource type, image formats, size/pixel limits, overwrite behavior, moderation policy and transformation policy.
- Untrusted users cannot upload PDFs, HTML, SVG or arbitrary non-image resources through the image endpoint.
- Delivery/authentication settings and historic assets are reviewed; utility bills, leases, ID documents and private host material must not be publicly deliverable.
- A cleanup/deletion process exists for abandoned uploads and rejected listings.

Do not claim these provider-side controls are verified until the actual Cloudinary account settings and sample uploads have been inspected.

## 7. Email delivery verification

The contact API returns a truthful service-unavailable response when `RESEND_API_KEY`, `ADMIN_EMAIL` or `EMAIL_FROM` is missing, and uses a bounded provider timeout. Before declaring email operational:

- Verify the Resend account, sending domain, sender identity, DNS records and suppression/bounce handling.
- Test a real message to an approved test recipient and inspect provider delivery events.
- Verify that reply-to, recipient, subject and HTML body are correct; do not use a real customer message for initial tests.
- Confirm SPF/DKIM/DMARC and operational ownership of the sending domain.

Repository tests do not prove provider credentials or deliverability.

## 8. Release controls

- Require protected `main`, required CI checks and reviewed pull requests.
- Do not deploy a draft PR as production.
- Verify exact commit SHA across GitHub, Vercel and production runtime before announcing a release.
- Require a successful production build and exact-head Vercel preview/deployment. A build-rate-limit failure is not a code failure, but it is also not a successful preview.
- Complete smoke tests against the deployed URL, including an ordinary customer, an approved host and an admin account.
- Preserve rollback deployment and database recovery plan. Application rollback alone does not reverse an incompatible schema migration.

## 9. Current known release blockers

These must be closed with live evidence before calling the system production-ready:

- Supabase Free-plan backup/export and restore drill has not been evidenced; do not assume daily PITR backups or claim an RPO/RTO until verified.
- Production migration history has to be re-read; migrations `0008`–`0012` were not yet deployed at the last recorded audit.
- Legacy Firebase profile to Supabase Auth identity crosswalk remains unresolved; no email-only account merges are allowed.
- Supabase leaked-password protection was disabled at the last Security Advisor audit and needs an explicit decision and test.
- Cloudinary unsigned preset restrictions and historical private-asset retention have not been inspected in the provider account.
- Resend sender setup and live delivery were not verified; prior environment inspection found missing delivery configuration.
- Production cron invocations and deactivation of any older scheduled jobs must be verified in the Vercel Cron dashboard/runtime logs.
- `RATE_LIMIT_HMAC_SECRET` and `ERROR_LOG_IP_HMAC_SECRET` must be independent production-only Vercel secrets before the new HMAC implementation is promoted. Preview must use different secrets if rate-limited paths are exercised.
- Role-aware end-to-end tests, backup restore drill, and post-deployment smoke tests are release gates, not optional polish.
