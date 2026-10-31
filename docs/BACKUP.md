# Citiviser — Backup, Restore and Recovery Runbook

> **Status: unverified operational control.** This document describes the required procedure; it does not assert that backups, retention, or restores are already configured. Do not publish an RPO/RTO commitment until a successful restore drill has been recorded.

## 1. What is and is not backed up

| Asset | System of record | Backup/recovery status |
|---|---|---|
| PostgreSQL business data | Supabase Postgres | Must be exported and independently retained. At the last recorded project audit (30 October 2026), the project was on the Free plan; do not assume daily platform backups or PITR. |
| Auth identities | Supabase Auth | Verify the exact Auth schema/identity restoration behavior during a scratch restore. Never infer ownership from matching email alone. |
| Uploaded media | Cloudinary | Not included in a Postgres dump. Provider-side backup/retention and deletion behavior have not been audited. |
| Application schema | Git migrations in db/migrations/ | Source-controlled schema history only; not a data backup and not proof that production applied every migration. |
| Runtime environment and secrets | Vercel environment settings / secret manager | Store and rotate separately. Never place secret values in Git, a database dump, or an unencrypted incident record. |
| External systems | Resend, Fast2SMS, IndexNow, Google integrations | Their delivery/event history and configuration require provider-specific retention/export procedures. |

Supabase documents that automatic daily database backups are available on Pro, Team and Enterprise plans; Free projects should regularly export data and keep off-site backups. Database backups do not include objects stored through the Storage API. PITR is a separately enabled paid capability and must not be assumed.

References:
- [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase database connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 2. Backup policy to approve

Before production launch, the business owner and operator must approve:

- Required RPO and RTO, based on the business impact of losing a lead, booking, payment reference or host profile.
- Backup frequency, off-site storage location, encryption method, access control and retention period.
- Whether Supabase plan upgrades or a paid backup/PITR add-on are required.
- Cloudinary asset inventory/export/retention and recovery process.
- Auth identity recovery and legacy UID crosswalk procedures.
- Restore authority, incident escalation path and communications owner.

Until approved, RPO/RTO are **not established**. A Git commit, a healthy database status endpoint, or a provider's general plan feature is not proof of a recoverable backup.

## 3. Create a logical database export

Native pg_dump is a single-session operation. Supabase documents direct connection for pg_dump, migrations and restore; the transaction pooler used by serverless application traffic is not the correct default for native backup tooling.

1. Obtain the current connection string from Supabase Dashboard → Connect.
2. Use a direct connection supported by the operator's network (Supabase direct connections are IPv6 unless IPv4 connectivity is separately available). If this is not reachable, follow the current Supabase CLI backup instructions rather than silently substituting the application transaction-pooler URL.
3. Never paste a connection string containing a password into shell history, logs, Git, screenshots or chat.
4. Write the dump to a protected temporary directory, encrypt it immediately, and transfer the encrypted artifact to an access-controlled location outside this repository.

Example using a secret supplied by the operator's secret manager:

```bash
set -euo pipefail
umask 077

: "${DIRECT_DATABASE_URL:?Set a direct Supabase database URL through a secret manager}"
BACKUP_FILE="citiviser-$(date -u +%Y%m%dT%H%M%SZ).dump"

pg_dump \
  --dbname="$DIRECT_DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="$BACKUP_FILE"

pg_restore --list "$BACKUP_FILE" >/dev/null
sha256sum "$BACKUP_FILE" > "$BACKUP_FILE.sha256"
```

Encrypt and upload the file using the organisation's approved encryption and off-site storage process. Do not commit the dump, checksum, secret, or encrypted backup to this repository.

A successful pg_dump and pg_restore --list only prove that the archive can be read; they do not prove that it can be restored into a functioning Citiviser environment.

## 4. Restore to a separate project

Never test a restore by overwriting production.

1. Provision a separate scratch Supabase project with a compatible Postgres major version and extensions.
2. Retrieve the encrypted archive through the approved process; verify its SHA-256 checksum before decrypting.
3. Restore the database using a direct connection and the documented Supabase/Postgres restore process.
4. Reset or recreate custom database-role passwords and connection secrets where required. Do not assume provider-managed passwords are included in a downloadable backup.
5. Verify Auth users, canonical UID/profile mappings, roles, RLS, explicit grants, foreign keys, indexes, triggers and functions.
6. Compare row counts and important invariants for users, venues, leads, bookings, UTR ledger, audit log and moderation log.
7. Check that public browsing returns only claimed/published listings; host and guest access remains tenant-scoped.
8. Run application tests and manual smoke tests against the scratch environment.
9. Record the restore start/end time, source backup timestamp, row counts, errors, data gaps, elapsed recovery time and sign-off.

Only after a successful scratch restore should an operator prepare a separately approved production recovery plan. A point-in-time restore may make the original project temporarily inaccessible; plan the outage and connection-secret cutover in advance.

## 5. Important Citiviser data-retention controls

- The branch retention job purges only diagnostic error_logs older than 30 days.
- audit_log, moderation_logs, leads, bookings, UTR ledger and financial evidence are not deleted by that job.
- Audit/financial retention periods must be approved against legal, contractual, operational and dispute-resolution requirements.
- Rejected UTR ledger rows are retained to prevent replay; do not purge or recycle them.
- Legacy discovery/CRM tables and any historical contact-derived fields require separate inventory and privacy review before a retention job is written.

## 6. Required quarterly restore drill

- [ ] Approved backup schedule and retention exist and are documented.
- [ ] A recent encrypted database export is stored outside the production account.
- [ ] Backup checksum and archive integrity validate.
- [ ] Latest backup restores to a scratch Supabase project.
- [ ] Auth and canonical UID mapping behavior is checked without email-only identity merging.
- [ ] Effective anon/authenticated grants and RLS policies are verified.
- [ ] Migrations are compared against the target database history; no migration is blindly replayed.
- [ ] Venue, lead, booking, UTR, audit and moderation row counts/invariants reconcile.
- [ ] Critical user journeys pass on the restored system.
- [ ] Cloudinary media recovery is checked independently.
- [ ] Measured recovery point, elapsed recovery time, data gaps and operator sign-off are recorded.

**Do not mark this control complete until a real restore has succeeded.**
