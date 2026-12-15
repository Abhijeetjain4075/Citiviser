# R-03 — Production schema reconciliation and migration integrity

Date: 2026-12-14. Project: Citiviser, Supabase ref `ckdcdelruphylesnmwjv`
(region `ap-northeast-2`, PostgreSQL 17.6). Repository `Abhijeetjain4075/Citiviser`.

**No production change was made.** Every production query was a read-only
`SELECT`. No DDL, no DML, no migration, no role change, no migration-history
write, no setting change, no deployment.

---

## A. Current repository baseline

| Item | Value |
|---|---|
| Branch inspected | `main` = `7e570228fe055d58f73bd73af9d74b2574a3c9ba` (origin/main, fetched) |
| Working tree | clean on the audit branch; `main` not merged or modified |
| Journal | `db/migrations/meta/_journal.json`, 12 entries, idx 0–11 |
| Duplicate tags / missing files / numbering collisions | none |
| `drizzle.config.ts` | `schema: ./db/schema/*`, `out: ./db/migrations`, dialect postgresql |
| Runner | `db/migrator.ts` — one transaction per file, except files marked `-- migrate:non-transactional`; bookkeeping is `drizzle.__drizzle_migrations (id, hash, created_at)`; skip rule = newest `created_at` ≥ journal `when`; `hash` = SHA-256 of the file |

Migration table (journal `when`, SHA-256 of file, replay mode):

| idx | tag | journal when | SHA-256 | mode |
|---|---|---|---|---|
| 0 | `0000_initial` | 1750000000000 | `3750518b83830a9c0dffc47b30afebb1d5ca44a501b1e85e9b3e40d81d0ccefc` | transactional |
| 1 | `0001_audit_log` | 1751000000000 | `13ea54efb812e5029e34e76f487059566b9108dc945f7b69112111d383a0f23c` | transactional |
| 2 | `0002_supabase_auth` | 1752000000000 | `7ee3bc54ee7b99ead290c74731db5b0dead68430c59f5e8b856f30318ce1671d` | transactional |
| 3 | `0003_booking_integrity` | 1785989235771 | `98ea11bd834b894ab2df4849c8b08f63ecb52f1cc1e7d24fd1acb94c33e421fb` | transactional |
| 4 | `0004_security_hardening` | 1787000000000 | `3ee3ea7c3867f5aebcaaa9834e57a070e0f1bc0c38a754db14dfb58d30242440` | transactional |
| 5 | `0005_production_contract_reconciliation` | 1791293400000 | `af0b79ece6d0994f545e95ae7f5000d9850ac34dcb5aec7bbd7c7af468ee39e5` | transactional (guarded DROP/CREATE, aborts if 3 tables non-empty) |
| 6 | `0006_rls_performance_and_explicit_denies` | 1791300000000 | `a04b32b322e834bfea5a9abcc3719887a7296c1204e0d9f370128bc771cfb138` | transactional |
| 7 | `0007_revoke_unsafe_client_grants` | 1793292000000 | `a8dc2e65c32030fb01794376cdd5ebfadea88cee6f4711d5462619a49b914577` | transactional |
| 8 | `0008_admin_lead_queue_index` | 1793561600000 | `85fffbdfaa57dffdbc4f3ae6bd5d869e98e02be4c3426856bd3df710771a3a36` | transactional |
| 9 | `0009_restore_relational_integrity_constraints` | 1793684140000 | `98f3ad7d9904baaafcd6311aeefebb756b43e201ecaa3e2bdccaefeb9ef15d9a` | transactional |
| 10 | `0010_revoke_unneeded_postgrest_privileges` | 1793726000000 | `282bdf9ae8efbf7a91da62cac011b7b01110e4a49204cce4d859bb36b1792830` | transactional |
| 11 | `0011_public_directory_index` | 1796256000000 | `75872514485c565fee850072cee55507fa6447b850be6c435eee2c53ef58755f` | **non-transactional** (`CREATE INDEX CONCURRENTLY`) |

Destructive statements exist only in 0005 (`DROP TABLE rate_limits / pipeline_saves /
pipeline_runs`, guarded by a row-count preflight) and 0011 (drops an *invalid*
`venues_public_directory_idx` shell only). No pending migration deletes data,
renames columns, or rewrites rows.

---

## B. Production migration reconciliation

### Actual production rows (7), matched by hash, not by row count

| # | `created_at` | hash | matches journal | conclusion |
|---|---|---|---|---|
| 1 | 1752000000000 | `7ee3bc54…` | idx 2 `0002_supabase_auth` | applied |
| 2 | 1784949920434 | `3750518b…` | idx 0 `0000_initial` | applied (timestamp is not the journal `when`) |
| 3 | 1785335205007 | `13ea54ef…` | idx 1 `0001_audit_log` | applied (timestamp is not the journal `when`) |
| 4 | 1785989235771 | `98ea11bd…` | idx 3 `0003_booking_integrity` | applied |
| 5 | 1787000000000 | `3ee3ea7c…` | idx 4 `0004_security_hardening` | applied |
| 6 | 1791293400000 | `af0b79ec…` | idx 5 `0005_production_contract_reconciliation` | applied |
| 7 | 1791300000000 | `a04b32b3…` | idx 6 `0006_rls_performance_and_explicit_denies` | applied |

Newest `created_at` = **1791300000000 = `0006`**. All seven hashes equal the
current files byte-for-byte, so no applied file was edited after application.

### A. Applied (conclusively)

`0000`, `0001`, `0002`, `0003`, `0004`, `0005`, `0006` — seven identities, seven rows.

### B. Pending (conclusively absent from history)

`0007_revoke_unsafe_client_grants`, `0008_admin_lead_queue_index`,
`0009_restore_relational_integrity_constraints`,
`0010_revoke_unneeded_postgrest_privileges`, `0011_public_directory_index` — **five**.

Nuance: `0007`'s *effects* are already present in production although its history
row is absent. `public.users` and `public.venues` carry
`{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` (no `anon`,
no `authenticated`) and the restrictive policies `users_deny_direct_data_api`
and `venues_deny_direct_data_api` exist. Both are created only by 0007. So 0007
was executed outside the migration runner and never recorded. Its SQL is
idempotent, and replaying it was proven twice on both test majors. Effective
schema work remaining is therefore four migrations; recorded history work
remaining is five.

### C. Unknown or divergent identities

None at the history level: zero production hashes are unaccounted for, zero are
missing, zero mismatch the repository.

Two anomalies are recorded instead of hidden:

1. `0000_initial` (1784949920434) and `0001_audit_log` (1785335205007) were
   recorded with real insertion timestamps, after `0002` (1752000000000). They
   were back-filled/out-of-order. The runner's newest-`created_at` skip rule is
   unaffected because `0006` is still the maximum, so exactly `0007`–`0011`
   apply.
2. The production **schema** is not the product of `0000`–`0006`, even though
   those files are recorded as applied. Measured with a full replay of
   `0000`–`0006` on PostgreSQL 16/17 versus the live catalog:
   - 10 columns exist only in production: `audit_log.entity_type`,
     `audit_log.entity_id`, `blogs.metadata`, `bookings.metadata`,
     `leads.metadata`, `venues.metadata`, `venues.house_rules`,
     `venues.view_count`, `venues.ai_enhanced`, `venues.ai_enhanced_at`;
   - 20 type/default differences: `bookings.total_amount`,
     `bookings.advance_amount`, `bookings.balance_amount` are `text` in
     production and `numeric` in the repository; `venues.price` is `text` with
     default `'0'`; `venues.lat/lng` are `double precision`; `venues.seo_keywords`
     is `jsonb`; several `boolean`/`integer` columns lost `NOT NULL`;
   - 13 indexes exist only in a replay, 13 only in production, and 9 shared
     names have different definitions; `venues_slug_idx` is **non-unique** in
     production while the repository declares it unique (2 duplicate slug groups
     exist among live venues), and 13 repository-declared indexes are absent
     (`venues_status_city_idx`, `venues_status_type_idx`, `venues_owner_idx`,
     `venues_featured_idx`, `bookings_conflict_idx`, `leads_expires_idx`, …).

   Conclusion: the production public schema was largely built outside the
   migration journal (direct schema push and later manual DDL). This is a real
   divergence and it is why the two validation paths do not converge.

### Why the earlier report said five but listed four

Two independent errors compounded:

1. The endpoint was read as `0007`. The row at the top is `0006`
   (`1791300000`, hash `a04b32b3…`); there is no `0007` row at all.
2. `12 − 7 = 5` was then interpreted as "the last five files", i.e.
   `0008`–`0011`, which is four files.

The subtraction was right; the enumeration was off by one because the true
endpoint is `0006`. The pending set is `0007`–`0011` (five files, four of them
with new effects).

The earlier claims of zero FKs and zero CHECK constraints are confirmed
(0 `contype='f'`, 0 `contype='c'`, 14 primary keys). The claims that the
directory index and the admin lead-queue index are absent are also confirmed.

---

## C. Backup and restore evidence

### Existing platform backup: none

`SUPABASE_LIST_BACKUPS` → `backups: []`, `physical_backup_data: {}`,
`pitr_enabled: false`, `walg_enabled: true`. `SUPABASE_GET_BACKUP_SCHEDULE` →
HTTP 402 (paid feature). A free-plan project therefore has **no restorable
backup today**. A row in a dashboard would not be proof anyway; here there is
not even a row.

### Backup created at ₹0 (schema + security + history, not rows)

| Item | Value |
|---|---|
| Source | project `ckdcdelruphylesnmwjv`, database `postgres`, PG 17.6, region `ap-northeast-2` |
| Time (UTC) | 2026-12-14T19:25Z |
| Format | SQL DDL snapshot, tar.gz, AES-256-CBC (PBKDF2), SHA-256 of ciphertext |
| Contents | 14 tables, 226 columns, 10 enum types, 48 index definitions, 19 policies, RLS flags, table ACLs, default ACLs, 7 migration-history rows |
| Contains row data | no |
| Location | `/tmp/r03/` mode 0700 (`production_snapshot.tar.gz.enc`, `backup.key` mode 0600, `manifest.json`, `SHA256SUMS`) |
| Integrity | decrypt + `tar -tzf` succeeded; `sha256sum -c` passes |
| Catalog fingerprint | tables 14, indexes 48, policies 19, FKs 0, CHECKs 0, PKs 14, enums 10, columns 226, `md5(indexdef)` = `b699bc9b2b66f5ac9b326fead2c8c7d1` |

**Row-level backup is blocked and was not attempted.** `pg_dump`/`psql` are not
installed and cannot be installed (no root, no matching apt package), there is
no `DATABASE_URL` for production, the platform offers no backup on this plan,
and rotating the database password to obtain one is prohibited. Exporting
`users`, `leads`, `bookings` or `blogs` rows through the SQL API would copy
personal data into a chat transcript, which R-03 forbids. This is the one
material gap in R-03.

### Restore proof (from the encrypted artifact)

Restored into a fresh, isolated local PostgreSQL 16.16 and 17.12 (loopback only,
trust auth, no production connection). After restore:

| Check | PG16 | PG17 |
|---|---|---|
| tables / columns | 14 / 226 | 14 / 226 |
| indexes + identical definitions (`md5` of `indexdef`) | 48 / `b699bc9b…` | 48 / `b699bc9b…` |
| policies | 19 | 19 |
| FKs / CHECKs | 0 / 0 | 0 / 0 |
| primary keys / enum types | 14 / 10 | 14 / 10 |
| migration rows | 7 | 7 |

Every measured catalog value equals live production, including the index-definition
hash. Data rows are not part of the snapshot, so **row-level restore is unproven**.

---

## D. Migration audit (pending set)

### `0007_revoke_unsafe_client_grants`
Purpose: remove every table-level and column-level privilege from `anon`/
`authenticated` on `public.users` and `public.venues`, enable RLS, add restrictive
deny policies, then fail closed if any privilege or policy is wrong.
Operations: dynamic `REVOKE ALL (columns)`, `REVOKE ALL PRIVILEGES`,
`ENABLE ROW LEVEL SECURITY`, `DROP POLICY IF EXISTS` + `CREATE POLICY … AS
RESTRICTIVE … USING (false)`, verification block using `has_table_privilege`
(`MAINTAIN` gated to PG17+), `has_column_privilege`, `pg_policies`.
Data impact: none. Locks: `ACCESS EXCLUSIVE` on two small tables for the ACL
change only. Rollback: re-grant; no data loss. Verified idempotent (2 runs).

### `0008_admin_lead_queue_index`
Purpose: index for `GET /api/admin/leads` keyset pagination.
`CREATE INDEX IF NOT EXISTS leads_admin_queue_idx ON leads (created_at DESC, id DESC) WHERE deleted_at IS NULL`.
Data impact: none. Lock: `SHARE` on `leads` during build (inside a transaction).
Rollback: `DROP INDEX`. Verified idempotent.

### `0009_restore_relational_integrity_constraints`
Purpose: restore 18 foreign keys that 0000 declared but production never got,
plus 10 child-side support indexes.
Operations: preflight that aborts on any orphan or missing column; `CREATE INDEX
IF NOT EXISTS` (10); `ADD CONSTRAINT … FOREIGN KEY … NOT VALID`; `VALIDATE
CONSTRAINT`; verification of name, columns, parent, `ON DELETE` action and
`convalidated`; verification that the 10 indexes are valid/ready/live.
Data impact: none. `error_logs.user_id` is deliberately excluded (2 live rows,
both orphaned). Locks: `ADD CONSTRAINT … NOT VALID` takes `SHARE ROW EXCLUSIVE`
briefly; `VALIDATE CONSTRAINT` takes `SHARE UPDATE EXCLUSIVE` per table.
Rollback: `DROP CONSTRAINT`; no data loss. Verified idempotent.

### `0010_revoke_unneeded_postgrest_privileges`
Purpose: remove the Data API as a business-data surface.
Operations: enable RLS on every `public` table; add restrictive
`citiviser_deny_direct_data_api` policy everywhere; revoke table, column,
sequence and function privileges from `PUBLIC`, `anon`, `authenticated`;
`ALTER DEFAULT PRIVILEGES FOR ROLE postgres` for tables/sequences/functions,
including `REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`; verify no client table,
column, sequence or function privilege remains, that `service_role` keeps
`SELECT users`, `UPDATE venues`, `INSERT bookings/leads/utr_ledger`, and that
`service_role` default privileges survive.
Data impact: none. Locks: `ACCESS EXCLUSIVE` per table while the ACL is rewritten;
brief on 14 small tables. Requires running as `postgres` (owner) — the app’s
migration URL does. Rollback: re-grant (scripted); no data loss. Verified
idempotent (2 runs).

### `0011_public_directory_index`
Purpose: partial index matching the public directory predicate.
Operations: drop an **invalid** `venues_public_directory_idx` if present;
`CREATE INDEX CONCURRENTLY IF NOT EXISTS venues_public_directory_idx ON venues
(created_at DESC) WHERE status='published' AND deleted_at IS NULL AND owner_uid
IS NOT NULL`. Non-transactional by design.
Data impact: none. Lock: `SHARE UPDATE EXCLUSIVE` only; writes continue.
Failure leaves an invalid index, which the next run removes (proven).
Rollback: `DROP INDEX`. Verified valid and used by the planner.

---

## E. Precondition analysis (production, aggregates only)

Orphans — all 18 relationships, 0 everywhere:

| relationship | rows | nulls | orphans |
|---|---|---|---|
| venues.owner_uid → users.id | 90 | 89 | 0 |
| leads.venue_id → venues.id | 2 | 0 | 0 |
| leads.owner_uid / leads.guest_uid → users.id | 2 / 2 | 2 / 2 | 0 / 0 |
| blogs.verified_by / blogs.author_uid → users.id | 122 / 122 | 122 / 122 | 0 / 0 |
| notifications.uid → users.id | 1 | 0 | 0 |
| notifications.venue_id / booking_id | 1 / 1 | 1 / 1 | 0 / 0 |
| venue_reviews (0 rows), bookings (0 rows), utr_ledger (0 rows) | 0 | 0 | 0 |

Duplicates: user emails 0 groups, phones 0 groups, blog slugs 0 groups, active
booking slots 0 groups, **venue slugs 2 groups** (not touched by any pending
migration; `venues_slug_idx` is non-unique in production).

Nulls/values: no pending migration adds `NOT NULL` or `CHECK`, so no null or
invalid-value precondition exists.

Missing/conflicting objects: no pending index name exists in production; no
migration-required column or table is missing; `error_logs.user_id` orphans
(2/2) are the documented reason that FK stays out.

Row inventory used for sizing: users 12, venues 90, blogs 122, leads 2,
notifications 1, error_logs 2, rate_limits 43, everything else 0 (272 rows total).

---

## F. Staging execution results

Isolated servers: real PostgreSQL **16.16** and **17.12** binaries
(`@embedded-postgres/linux-x64`), loopback only, separate clusters for replay and
for the repository’s contract fixtures. Repository SHA `7e57022...`; file hashes
as in section A.

Path A — clean replay (`bootstrap` twice, then all 12 migrations):

| run | PG | applied | duration | history | FKs | invalid idx | client grants | directory idx valid |
|---|---|---|---|---|---|---|---|---|
| 1 | 16 | 12 | 463 ms | 12 | 19 | 0 | 0 | yes |
| 2 | 16 | 12 | 482 ms | 12 | 19 | 0 | 0 | yes |
| 3 | 16 | 12 | 464 ms | 12 | 19 | 0 | 0 | yes |
| 1 | 17 | 12 | 329 ms | 12 | 19 | 0 | 0 | yes |
| 2 | 17 | 12 | 383 ms | 12 | 19 | 0 | 0 | yes |
| 3 | 17 | 12 | 396 ms | 12 | 19 | 0 | 0 | yes |

Second `migrate` on an already migrated database applies nothing and exits 0 on
both majors (checked on each replay).

Path B — restore production state (schema snapshot + synthetic rows), then apply
only pending migrations:

| run | PG | applied | skipped | duration | FKs validated | invalid idx | client grants |
|---|---|---|---|---|---|---|---|
| 1 | 16 | 5 (`0007`–`0011`) | 7 | 282 ms | 18 | 0 | 0 |
| 2 | 16 | 5 | 7 | 284 ms | 18 | 0 | 0 |
| 3 | 16 | 5 | 7 | 286 ms | 18 | 0 | 0 |
| 1 | 17 | 5 | 7 | 250 ms | 18 | 0 | 0 |
| 2 | 17 | 5 | 7 | 247 ms | 18 | 0 | 0 |
| 3 | 17 | 5 | 7 | 261 ms | 18 | 0 | 0 |

Functional and negative tests, all green on PG16 and PG17 in all three runs:

| test | result |
|---|---|
| orphan `venue_reviews.venue_id` rejected | 23503 |
| orphan `bookings.venue_id` rejected | 23503 |
| orphan `notifications.uid` rejected | 23503 |
| duplicate `users.email` rejected | 23505 |
| valid review / booking accepted | pass |
| duplicate active slot rejected | 23505 |
| cancelled booking frees the slot | pass |
| delete venue with booking refused (`RESTRICT`) | 23503 |
| delete guest user with booking refused (`RESTRICT`) | 23503 |
| delete owner / reviewer clears `owner_uid` / `author_uid` (`SET NULL`) | pass |
| delete venue cascades its leads and reviews (`CASCADE`) | pass |
| `anon` / `authenticated` blocked from `users` | 42501 |
| directory plan uses `venues_public_directory_idx` | `Index Scan using venues_public_directory_idx` |
| lead-queue plan uses `leads_admin_queue_idx` | `Index Only Scan using leads_admin_queue_idx` |

Repository contract suite (`tests/migrations/*.sql`, same order as CI:
fixture → 0007 ×2 → 0008 ×2 → verify → 0009 fixture → orphan abort → 0009 ×2 →
verify → behaviour → 0010 ×2 → verify): **all pass on PG16 and PG17**, including
the required abort with message `orphan rows referencing`.

Repository integration test `db/schema.integration.test.ts` (7 invariants):
7/7 pass on Path A and Path B, on PG16 and PG17.

PostgreSQL compatibility: identical outcome on 16.16 and 17.12; the `MAINTAIN`
privilege branches in 0007/0010 executed only on 17, as designed.

Path A and Path B do **not** converge: 20 type/default differences, 10
Path-B-only columns, 13 vs 13 index sets and 9 differing index definitions
(section B, anomaly 2).

---

## G. Final schema verification (Path B, after pending migrations)

- 18 foreign keys, every one `convalidated = true`, exact definitions listed in
  `verify` output: `venue_reviews→venues CASCADE`, `venue_reviews→users SET NULL`,
  `venues→users SET NULL`, `bookings→venues/owner/guest RESTRICT`,
  `bookings→leads SET NULL`, `leads→venues CASCADE`, `leads→users SET NULL`,
  `blogs→users SET NULL`, `notifications→users CASCADE`,
  `notifications→venues/bookings SET NULL`,
  `utr_ledger→bookings/guest RESTRICT`, `utr_ledger→leads SET NULL`.
- CHECK constraints: 0 (none are defined by any migration).
- Primary keys 14; unique indexes retained (`users_email_idx`, `users_phone_idx`,
  `blogs_slug_unique_active`, `bookings_active_slot_unique`).
- Indexes created or asserted by pending migrations, all
  `indisvalid = true`, `indisready = true`, `indislive = true`:
  `leads_admin_queue_idx`, `venues_public_directory_idx`,
  `venue_reviews_venue_idx`, `venue_reviews_author_idx`, `bookings_lead_idx`,
  `blogs_verified_by_idx`, `blogs_author_uid_idx`, `notifications_venue_id_idx`,
  `notifications_booking_id_idx`, `utr_ledger_booking_id_idx`,
  `utr_ledger_lead_id_idx`, `utr_ledger_guest_uid_idx`. No invalid index remains.
- RLS enabled on all 14 public tables; forced RLS on none (deliberate; the
  server connects as owner).
- Policies 33: the 19 pre-existing plus `citiviser_deny_direct_data_api` on all
  14 tables. Restrictive browser-role denies present on every table.
- Grants: `anon` and `authenticated` hold **0** table privileges and **0** column
  privileges on every public table; `service_role` keeps `SELECT users`,
  `UPDATE venues`, `INSERT bookings/leads/utr_ledger`.
- Default ACLs for `postgres` in `public`: tables/sequences/functions → only
  `service_role`; function default for `PUBLIC` revoked.
- Migration history: 12 rows, `0000`–`0011`, hashes identical to the files, and
  the seven pre-existing `created_at` values preserved unchanged.

Expected versus actual: every object asserted by 0007–0011 matches the migration
source. The residual differences are the pre-existing production/repository
schema drift described in B, which no pending migration addresses.

---

## H. Production migration plan (not executed)

1. Identities and hashes: exactly `0007`–`0011` above, in that order, from
   `main` `7e57022`.
2. Precondition: obtain a restorable backup first (Supabase PITR on a paid plan,
   or a `pg_dump` by a key-holder). R-03 could not do this; see C.
3. Run `npm run db:migrate` (or `psql -v ON_ERROR_STOP=1 -f` per file in order,
   with 0011 outside a transaction) as the `postgres` owner over the **session**
   connection (port 5432), not the transaction pooler.
4. Preflight assertions before starting (all verified today): 18 orphan counts
   = 0; `error_logs` 2 orphan rows accepted; no conflicting index names;
   `service_role` privileges present.
5. Expected schema changes: 18 validated FKs, 10 child indexes, 2 query indexes,
   RLS denies on all tables, browser grants removed, default ACL hardening.
   Expected data change: none. Expected history change: +5 rows.
6. Locking: `ACCESS EXCLUSIVE` on `users`/`venues` (0007) and briefly per table
   (0010); `SHARE ROW EXCLUSIVE` + `SHARE UPDATE EXCLUSIVE` (0009); `SHARE`
   during the 0008 build; `SHARE UPDATE EXCLUSIVE` only for 0011.
7. Duration estimate: staging measured 0.25–0.29 s end-to-end for all five on
   empty/synthetic tables; with 272 production rows expect a few seconds,
   dominated by lock acquisition, not work. This is an estimate, not a
   production measurement.
8. Before/after validation: the section G queries (`pg_constraint`,
   `pg_index`, `pg_policies`, `has_table_privilege`, history count/hashes).
9. Failure handling: each file is atomic except 0011; a failure aborts and leaves
   history unchanged for that file. 0011 failure leaves an invalid index that the
   next run drops and rebuilds.
10. Recovery: no pending migration deletes or rewrites data, so structural
    rollback is possible (`DROP CONSTRAINT`, `DROP INDEX`, re-grant). There is no
    automatic rollback; the only guaranteed recovery is a restore, which is why
    a restorable backup must exist before execution.
11. Application compatibility: the current application reads these tables
    through Drizzle and wraps `price` in `Number(...)`, so the production `text`
    price does not break reads; no application change is required by 0007–0011.
    No coordinated release window is needed for schema reasons, but re-granting
    after a 0010 rollback would need a script.
12. Post-migration smoke tests: `/`, `/venues`, a venue page, `/admin/leads`,
    booking creation, host listing edit, and one denied Data-API call.

**Production changes were not performed.**

---

## I. Unresolved issues

1. **No restorable backup exists.** Free plan: no backups, PITR off, schedule 402.
   R-03 produced an encrypted schema/security/history snapshot but could not
   dump rows: no `pg_dump`/`psql`, no production `DATABASE_URL`, no credential
   rotation allowed, and row export through the SQL API would expose personal
   data in the chat log.
2. **Row-level restore is unproven.** Only schema/catalog parity was proven.
3. **Schema drift is real and unexplained by history.** Production differs from a
   `0000`–`0006` replay in 20 type/defaults, 10 columns, 13+13 index sets and 9
   definitions; `venues_slug_idx` is non-unique with 2 duplicate slug groups.
   Path A and Path B therefore do not converge. Root cause is out-of-band DDL
   (schema push/manual edits), which cannot be reconstructed from the journal.
4. `0000`/`0001` carry back-filled `created_at` values, out of order. Harmless for
   the skip rule today; a hazard for any tool that assumes monotonic history.
5. `0007`’s effects exist without a history row — an unrecorded application.
6. `error_logs` has 2 orphan `user_id` values; that FK remains intentionally
   unadded. No repair was attempted.
7. Locking on a real Supabase instance (connection pooler, autovacuum,
   concurrent API traffic) was not exercised; durations are local measurements.
8. The event trigger `public.rls_auto_enable()` is Supabase-managed and was not
   reproduced in the local clusters; it does not affect the tested objects.

---

## J. Final verdict

**PARTIAL**

Migration identity is proven: production history reconciles exactly to
`0000`–`0006` by hash, the pending set is `0007`–`0011`, and the five-versus-four
discrepancy is explained. Pending migrations were audited, replayed from a clean
state and applied to a faithful production-state replica on PostgreSQL 16 and 17,
three times each, with constraints, indexes, RLS, grants, functional and negative
tests all passing, and the repository’s own contract and integration suites
green. A production plan is written and ready for separate approval.

It is not PASS because two acceptance criteria are unmet: no **row-level**
backup could be produced or restored (no platform backup, no direct connection,
no credential rotation), and the two paths do not converge because production
carries out-of-band schema drift that the journal does not describe.

This verdict does not authorize or imply that any production migration has been
applied.
