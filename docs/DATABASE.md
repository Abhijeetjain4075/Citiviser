# Citiviser Database — Current PostgreSQL / Supabase Reference

> **Architecture:** Supabase Auth owns identities; Supabase PostgreSQL is the application system of record; Drizzle is the application data-access layer. Firebase/Firestore and Neon are historical architecture, not the current production data plane.
>
> **Critical release qualification (30 October 2026):** this branch contains migrations 0000–0012. The last direct production migration-history inspection recorded only migrations through 0007. Do not infer that 0008–0012 are applied in production. Re-read the live Supabase migration history before changing production data or claiming a migration is deployed.

## 1. Source of truth and data access

- Schema declarations: db/schema/
- SQL migrations: db/migrations/
- Migration journal: db/migrations/meta/_journal.json
- Data-access functions: db/repo/
- Postgres connection: db/client.ts
- Atomic transaction helper: db/transaction.ts (re-exported by db/client.ts)
- Auth mirror: lib/supabase/mirror.ts

Application code uses a server-only DATABASE_URL. The browser Supabase client is used for Supabase Auth; business data is intended to be accessed through server actions and API routes. Do not introduce direct browser Data API access to business tables without a reviewed security design and explicit least-privilege grants.

## 2. Canonical identity and authorization

- Canonical application identity: Supabase Auth UUID.
- public.users.id is the canonical UID and must match the verified Auth subject.
- public.users.supabase_uid stores the explicit Supabase UID linkage for migration/reconciliation.
- public.users.firebase_uid is a legacy migration/backfill field only. Do not use it to authorize new requests.
- Email/phone equality is not identity proof. Never merge a Supabase identity into a legacy Firebase profile by email alone.
- If a contact field conflicts with another legacy profile, the current mirror code creates the exact-UID profile without the conflicting contact field and leaves identity reconciliation for a reviewed crosswalk.
- Supabase app_metadata.role is the authorization source for customer/host/admin role claims. Browser-editable user_metadata is not an authorization source.
- The bootstrap ADMIN_EMAIL path is a break-glass mechanism. Protect and monitor its associated inbox and environment configuration.

A profile mirror is not a second identity provider. Authentication can succeed while a public profile requires reconciliation; workflows that depend on the profile must fail safely and provide an actionable support path rather than silently merge accounts.

## 3. Main relational tables

| Table | Purpose | Important relationships / notes |
|---|---|---|
| users | Profile mirror for Supabase Auth | id is the canonical Auth UID; partial unique indexes protect non-null email and phone; firebase_uid is legacy |
| venues | Event venue and stay listings | owner_uid can be null for legacy/unclaimed records; status controls moderation and public visibility |
| venue_reviews | Guest reviews | venue relationship; author may become null while preserving the review record |
| leads | Pre-booking guest inquiries and host quotes | guest_uid, owner_uid, venue_id and lifecycle fields; date-only event/check-in plus optional checkout date |
| bookings | Booking/payment workflow after guest reports an advance payment | guest_uid, owner_uid, venue_id, optional lead_id; stores snapshots used by booking history and operational processing |
| utr_ledger | Durable UTR replay ledger | UTR is the canonical replay key; rejected entries remain recorded |
| blogs | Editorial content and announcements | author and reviewer metadata; publication state is separate from AI moderation |
| notifications | Authenticated in-app inbox | uid is the recipient; optional venue/booking references |
| audit_log | Privileged/security action evidence | actor fields are historical snapshots; retain according to an approved policy |
| moderation_logs | Moderation decision evidence | actor/author fields are historical snapshots; retain according to an approved policy |
| error_logs | Diagnostic telemetry | user_id is nullable; branch retention removes rows older than 30 days |
| rate_limits | Distributed rate-limit counters | caller identifiers are stored as scope + HMAC digest, not raw IP/UID |
| pipeline_saves / pipeline_runs | Legacy discovery and pipeline state | Discovery endpoints are paused; inventory contents and any contact-derived values require separate privacy/retention review |

This table summary is not a substitute for reading the actual SQL and Drizzle declarations before changing a column, constraint or delete behavior.

## 4. Public inventory and claimability

A public bookable venue/stay must satisfy all of these server-side conditions:

1. status is published;
2. owner_uid is not null and points to the approved host identity;
3. deleted_at is null;
4. price and price unit are valid for the listing type;
5. the host account is eligible to accept inquiries.

Legacy rows can have status=published while owner_uid is null. They must not be treated as public bookable inventory. They may be rendered as non-bookable claim pages when the detail-page policy permits it, but they are noindex and do not appear in public list results, city indexing or IndexNow venue feeds.

AI-assisted copy, image inspection, scraped data or a status string do not establish ownership, physical inspection, safety, availability or payment verification.

## 5. Booking, stay and payment invariants

### Lead and booking are separate state machines

A lead is a pre-booking inquiry. A booking is created only after a host has supplied a quote and the guest submits a UTR claim for a direct host-to-guest UPI transfer.

Expected high-level path:

1. Customer submits a verified inquiry against claimed/published inventory.
2. Host submits a quote for the same host-owned listing.
3. Guest accepts the quote and pays the host directly by UPI outside Citiviser.
4. Guest submits the bank reference/UTR into Citiviser.
5. The booking moves to utr_submitted. This state records a guest claim only; it is not evidence that money was received.
6. Host checks their own bank statement and uses the host confirmation action. Only this action can mark the UTR as verified and transition the booking to confirmed.

Citiviser does not hold, settle or independently verify the transfer. The host is responsible for confirming actual receipt. Never describe a submitted UTR as proof of payment, a completed reservation or an escrowed payment.

### Money

- The current application calculation uses a 20% advance against the host's quote.
- platform_fee is stored as zero under the current zero-commission policy.
- total_amount should reconcile to advance_amount + balance_amount.
- The guest pays the host directly; no processor or escrow account is represented by these rows.
- These product/payment terms must remain aligned across application code, customer terms, host terms and support messaging.

### Inventory conflicts

- Venue bookings use date/slot conflict protection.
- Stay bookings use half-open check-in/check-out ranges: [check-in, check-out). A checkout date is required and must be later than check-in.
- Application-level row locking and database-level constraints are both required; neither alone is sufficient.
- Rejected/cancelled UTR entries remain in the replay ledger and must not be made reusable.

## 6. Migration history and release state

The branch currently contains this migration sequence:

| Migration | Purpose |
|---|---|
| 0000_initial | Initial application schema |
| 0001_audit_log | Privileged-action audit storage |
| 0002_supabase_auth | Supabase identity linkage and related schema updates |
| 0003_booking_integrity | Booking/UTR integrity and booking constraints |
| 0004_security_hardening | Security and RLS changes |
| 0005_production_contract_reconciliation | Reconcile production schema contracts |
| 0006_rls_performance_and_explicit_denies | RLS policy and performance corrections |
| 0007_revoke_unsafe_client_grants | Restrict unsafe browser-facing grants |
| 0008_content_integrity_fixes | Content integrity updates |
| 0009_financial_and_verification_copy | Financial and verification semantics |
| 0010_stay_range_booking_integrity | Stay date-range conflict integrity |
| 0011_revoke_unneeded_postgrest_privileges | Revoke browser-role privileges and install restrictive deny policies |
| 0012_restore_relational_integrity_constraints | Preflight, install and validate 18 foreign keys plus 10 supporting indexes |

**Production state:** the last inspected live migration history was through 0007. This is a dated observation, not a statement about the current live database. Check the Supabase migration history immediately before every release.

Do not apply 0011/0012 to production until:
- a fresh schema/migration history export is taken;
- a verified backup exists and has been restored to a scratch project;
- the 0012 orphan preflight is run against live production data;
- the migration-contract suite passes on a production-shaped copy;
- the operator reviews locks, FK delete semantics, query plans, storage requirements and rollback implications;
- the release owner approves the production migration window.

The migration runner must stop on a failed preflight. Do not delete orphan rows or infer identity relationships simply to make a migration pass.

## 7. RLS and explicit database grants

The application is designed as a server-mediated data plane.

- RLS is defense in depth, not a substitute for PostgreSQL GRANT/REVOKE.
- Migration 0011 enables RLS on public tables, installs a restrictive deny policy for anon/authenticated roles and revokes their table, column, sequence and function privileges.
- The migration preserves intended service_role privileges and changes default privileges for objects created by the postgres migration role.
- Supabase's platform-managed Data API exposure settings and any Supabase-managed default ACLs must also be checked in the dashboard; project SQL cannot replace that operational check.
- The 0011 implementation is in this branch. Until it appears in production migration history and live effective-privilege queries pass, production must be treated as not yet having this control.

Required post-migration checks should inspect:
- has_table_privilege and has_any_column_privilege for anon/authenticated;
- has_sequence_privilege for anon/authenticated;
- has_function_privilege for anon/authenticated;
- RLS enabled on every public table;
- restrictive deny policy present on each public table;
- intended server-role privileges preserved;
- new object default privileges remain least-privilege.

## 8. Foreign-key and deletion semantics

Migration 0012 preflights orphan references before creating constraints. It deliberately excludes:
- error_logs.user_id: legacy orphan values require separate resolution/retention;
- audit_log actor UID and moderation_logs author UID: historical actor snapshots must not block profile lifecycle operations.

The migration defines explicit delete behavior for the verified relations. Important examples include:
- bookings reference venues and users with restrictive delete semantics;
- lead references to users can be set null, while its venue relation follows the reviewed cascade policy;
- UTR ledger booking references are restricted to preserve payment evidence;
- notification references are set null or cascade according to their purpose.

Read migration 0012 itself before changing any delete action. A foreign-key delete policy is a data-retention decision, not just a TypeScript convenience.

## 9. Connections and transaction behavior

- db/client.ts uses postgres-js with a small connection pool and prepare=false for the Supabase transaction pooler.
- Supabase documents transaction mode for serverless application traffic; native pg_dump/restore and migration tooling should use an appropriate direct connection method.
- dbAtomic() supplies explicit BEGIN/COMMIT behavior for multi-table business transitions.
- Row locks serialize booking/lead/UTR transitions. The database constraints are a second safety layer against concurrency and application regressions.
- Never run long exports, native pg_dump, or a migration from a serverless application connection pool.

## 10. Data retention and legacy discovery

- The branch retention job deletes only diagnostic error_logs older than 30 days.
- It does not delete audit_log, moderation_logs, leads, bookings, UTR ledger or financial evidence.
- Other records require approved legal/contractual/operational retention periods.
- The OSM/Overpass fuel-pump route and old pipeline are paused. Do not restart contact harvesting or create new discovery prospect records without provider licensing, attribution, privacy assessment, data minimization, retention design, idempotency and human review.

## 11. Operational references

- Deployment and release gates: docs/DEPLOYMENT.md
- Backup and restore: docs/BACKUP.md
- Migration-contract tests: .github/workflows and scripts/ci/
- Authoritative implementation: db/schema/, db/repo/, db/migrations/
