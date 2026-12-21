# Findings register

Each finding has an ID, evidence, severity, root cause and a disposition.
Dispositions: CONFIRMED, PARTIALLY CONFIRMED, NOT REPRODUCED, FALSE POSITIVE,
UNKNOWN, BLOCKED, RESOLVED, ACCEPTED LIMITATION, REQUIRES USER DECISION.

Last updated: 21 December 2026.

## Identity (P0)

### F-01 — One UID is claimed by 12 profiles

- **Evidence:** live aggregate query → 1 duplicate group, 12 rows, 11 extra
  claims, 13 profiles, 2 distinct UIDs, 3 Auth users with no canonical profile.
- **Impact:** a canonical lookup can resolve to the wrong person; the identity
  preflight cannot pass; ownership of venues, leads and bookings is ambiguous.
- **Root cause:** legacy Firebase-era rows plus a migration that copied one UID
  onto several rows. No uniqueness constraint was ever installed.
- **Disposition:** CONFIRMED. Production mutation BLOCKED (no verified backup,
  no approved crosswalk). Procedure: `docs/remediation/IDENTITY_RECONCILIATION_PROCEDURE.md`.
- **Guard in source:** `db/migrations/0019_identity_mapping_uniqueness.sql`
  aborts before creating indexes, and `lib/supabase/identity.integration.test.ts`
  proves abort-then-recover behaviour on a disposable database.

### F-02 — 3 Auth users have no canonical profile

- **Evidence:** live query `auth.users` LEFT JOIN `public.users` → 3.
- **Impact:** those users cannot own records under the canonical invariant.
- **Disposition:** CONFIRMED, remediation BLOCKED on the same crosswalk.
  Provisioning is idempotent and concurrency-tested in source, so new sign-ins
  do not add to the count.

## Authorization (P0)

### F-03 — Mirror could grant admin from an unverified bootstrap email

- **Evidence:** `lib/supabase/mirror.ts` computed
  `claims.isAdmin || isBootstrapAdmin(claims.email)` with no verification term,
  while `lib/auth.ts` and `proxy.ts` required one.
- **Impact:** a new account matching the bootstrap address with an unconfirmed
  email could be mirrored with `is_admin`/`is_host` true. `requireAdmin()` still
  failed closed, so no takeover was demonstrated.
- **Root cause:** three copies of one policy that drifted.
- **Disposition:** RESOLVED. `lib/authPolicy.ts` is the only policy now; all
  three call sites use `resolveRoles()`. Regression tests:
  `lib/authPolicy.test.ts` and the new cases in `lib/supabase/mirror.test.ts`.

### F-04 — `getServerSession()` exposed an unverified session

- **Evidence:** `lib/supabase/server.ts` returned `auth.getSession()`, which
  reads the cookie without checking signature, issuer or audience. No code
  caller existed; one documentation table mentioned it.
- **Disposition:** RESOLVED. The wrapper is removed and the reason is recorded
  in the file. `getServerClaims()` (verified) remains.

## Privacy (P1)

### F-05 — Raw UID in mirror warning logs

- **Evidence:** three `console.warn` calls carried `uid`, while the threat model
  said logs contain no UID.
- **Disposition:** RESOLVED. Logs now carry `correlationId()` from
  `lib/logPrivacy.ts`; a test asserts the raw UID never appears.

## OAuth callback (P1)

### F-06 — Provider error is lost when the proxy forwards a code

- **Evidence:** `proxy.ts` copied only `code` and `sb_flow_id` to
  `/auth/callback` and moved every other parameter into `next`. A request with
  `error=access_denied&code=…` reached the callback without its error.
- **Impact:** a code could be exchanged after the provider reported failure.
- **Disposition:** RESOLVED. `error`, `error_code` and `error_description` are
  forwarded to the callback, which already refuses to exchange a code when an
  error is present.

## Test fixtures (P1)

### F-07 — E2E cookie claimed a confirmed email for an unverified subject

- **Evidence:** `tests/e2e/support/authSession.ts` always set
  `email_confirmed_at`, independent of `subject.emailVerified`.
- **Disposition:** RESOLVED. The timestamp is now null when
  `emailVerified === false`.

## Migrations (P0)

### F-08 — Two `0019` migrations collide across branches

- **Evidence:** this branch has `0019_identity_mapping_uniqueness.sql`
  (journal idx 19, when 1797700000000); PR #134 has
  `0019_align_legacy_nullability.sql` (journal idx 19, when 1797600000000).
- **Impact:** the second merge produces a duplicate identifier and a journal
  that no longer matches its files; replay order becomes ambiguous.
- **Disposition:** BLOCKED on merge order (REQUIRES USER DECISION). Guard:
  `db/migrations/migration-numbering.test.ts` fails on any duplicate prefix,
  gap, or journal mismatch in a merged tree.

### F-09 — Migration history is not fully reproducible

- **Evidence:** 19 Drizzle entries vs 24 Supabase history entries; six `0012`
  family entries, an `0014` retry and a ledger reconciliation entry.
- **Impact:** the live schema cannot be derived from the filenames alone.
- **Disposition:** CONFIRMED. Documented in `docs/audit/MIGRATION_LINEAGE.md`.
  Not silently "fixed"; applied migrations are immutable.

## Schema drift (P1)

### F-10 — Live columns absent from the repository schema

- **Evidence:** `venues.house_rules`, `venues.view_count`, `venues.metadata`,
  `venues.ai_enhanced`, `venues.ai_enhanced_at`, `leads.metadata`,
  `blogs.metadata`, `bookings.metadata`, `audit_log.entity_type`,
  `audit_log.entity_id`.
- **Disposition:** CONFIRMED, remediation BLOCKED for production. Repository
  schema decisions are recorded in `docs/audit/CROSS_SYSTEM_SCHEMA_DIFF.md`.

### F-11 — Money and rule columns have different types live vs source

- **Evidence:** live `venues.price`, `leads.host_quote_amount`,
  `bookings.total_amount`, `bookings.advance_amount`,
  `bookings.balance_amount` are `text`; `venues.rules` is `text[]`.
- **Disposition:** CONFIRMED. No conversion attempted: all five tables are
  empty today, but a conversion rule must still be defined and preflighted.

### F-12 — `venues_slug_idx` is not unique live

- **Evidence:** live definition is
  `CREATE INDEX venues_slug_idx ON public.venues USING btree (slug)`.
  Repository schema expects a unique partial index. `blogs` has the opposite
  drift: live `blogs_slug_unique_active` exists but is absent from the schema.
- **Disposition:** CONFIRMED. With 0 venues there is no duplicate yet; a
  preflighted uniqueness migration is required before launch.

## CI and governance (P1)

### F-13 — No CI run existed for this branch

- **Evidence:** workflow-runs query for the branch returned `total_count: 0`.
  The push trigger listed three explicit branches.
- **Disposition:** RESOLVED in source. The push trigger is now `["**"]`. The
  first real run still depends on the next push.

### F-14 — `main` has no readable protection

- **Evidence:** branch-protection endpoint returned no protection data.
- **Disposition:** BLOCKED (REQUIRES USER DECISION). Enabling protection changes
  the development process, so it is proposed, not applied:
  `docs/remediation/RELEASE_CHECKLIST.md`.

## Backup and recovery (P0)

### F-15 — No proven recovery point

- **Evidence:** Free plan; no managed backup inventory readable; no restore
  performed. The earlier local drill restored schema only and reported parity
  gaps.
- **Disposition:** BLOCKED on an operator-supplied export and an isolated
  restore run. Procedure: `docs/operations/BACKUP_AND_RESTORE.md`.

### F-16 — Backup report summary and detail disagree

- **Evidence:** `BACKUP_RECOVERY_AUDIT_2026-12-20.md` says five policy
  predicates differ (line 126) and lists six policies (line 160).
- **Disposition:** CONFIRMED documentation defect. Corrected in
  `docs/operations/BACKUP_AND_RESTORE.md`; the historical report is kept as an
  artefact and is not edited.

## MCP / OAuth (P1)

### F-17 — OAuth usability is unproven

- **Evidence:** one confidential client, one resource-client row that is
  disabled, zero consents. Dashboard hook state and Edge secrets are not
  readable through the connected tools.
- **Disposition:** BLOCKED (dashboard-only steps). See
  `docs/audit/MCP_OAUTH_VERIFICATION.md`.

## Advisories (P2)

### F-18 — 18 unused-index advisories

- **Evidence:** Supabase performance advisor. All 62 live indexes are valid.
- **Disposition:** ACCEPTED LIMITATION for now. The tables are nearly empty, so
  usage statistics cannot prove disuse. No index was dropped.

### F-19 — Leaked-password protection disabled

- **Evidence:** Supabase security advisor, one warning.
- **Disposition:** ACCEPTED LIMITATION on the Free plan. No compensating claim
  is made; MFA factors are also 0. Recorded in `docs/audit/SECURITY_MODEL.md`.

### F-20 — One PostgreSQL `syntax error` log event

- **Evidence:** earlier 24-hour log query, unchanged since. The statement text
  was not available.
- **Disposition:** UNKNOWN. No impact proven. Listed in
  `docs/operations/OBSERVABILITY.md` for correlation.
