# R-05 Workstream C — R-03A Data Restore and Script Readiness

**Verdict: BLOCKED — EXPORT NOT AUTHORIZED**

Branch: `freebuff/09ff0a730e71fab52c0318a2`
Implementation commit: `dff10126f53b890527daf9f052be5d8b190f8afc`

## C1 approval gate and secret scope

Explicit approval for production-data export was **not received**. The production connection string is not available in this environment. No production connection was made for row-level export. No credential was requested, printed, committed or placed in Vercel variables.

If approved later, proposed scope:

- Secret store: Freebuff project secret named `CITIVISER_R03_SOURCE_DATABASE_URL` (use `DATABASE_URL` only if an isolated tool requires it).
- Access: only the single approved backup runner/operator; not available to general app runtime, Vercel production vars, shared workflows, logs or Git.
- Dump location: encrypted file outside the repository in an approved private artifact store; never a public repo or shared artifact directory.
- Protection: encryption at rest, restricted access, checksum recorded, plaintext temporary files deleted after verified restore, restored database on loopback with separate credentials.
- Approval needed before using the secret: written approval for read-only production export, backup encryption/key custody, local restore location, and later migration rehearsal.

## C2/C3/C5 status

- Production backup: **NOT RUN — export not approved**.
- Encrypted dump, checksum, size, tool versions: **not produced**.
- Restore into PostgreSQL 17: **NOT RUN**. Local `psql`/`pg_dump`/`pg_restore` are not installed in this environment; no PostgreSQL 17 instance is available.
- Row-count/object-count restore verification: **NOT RUN**.
- Data-bearing migration rehearsal (0007–0011 individually and in order, three independent runs): **NOT RUN** because no authorized restore exists.
- No claim is made that schema-only replay proves data recovery. Supabase Storage objects are outside a database dump; Auth users require Auth-aware backup/restore review.
- Existing R-03 evidence (preserved in `R03_MIGRATION_INTEGRITY_REPORT.md`): history 0000–0006, pending 0007–0011, 0007 effects present without a history row, 20 type/default differences, 10 extra columns, 13 unique indexes each side, 9 changed index definitions, `bookings.total_amount` and `venues.price` text, 2 duplicate venue-slug groups / 4 rows, 2 orphan `error_logs.user_id` rows. These were not repaired or modified.

## Prepared scripts (ready to review, not run on production)

- `scripts/r03a/policy.mjs`: fail-closed URL validation, project identity (`ckdcdelruphylesnmwjv`), TLS requirement, rejection of transaction pooler port 6543, local-only restore target (`citiviser_r03a_*`), approval tokens, backup SHA-256 plus restore-evidence checks, and rollback risk metadata.
- `scripts/r03a/preflight.mjs` + `preflight.sql`: read-only preflight; checks PostgreSQL 17, database identity, 14 tables, 48 indexes, 7 migrations through 0006, text columns, duplicate/orphan preconditions, RLS and required roles. Refuses without `--execute-approved-preflight`, approval token, backup checksum and matching restore evidence. Default invocation exited **2** (`REFUSED`).
- `scripts/r03a/rollback.mjs` + `rollbacks/*.sql`: operation-specific rollback. Default invocation exited **2** (`REFUSED`). Production needs explicit `--target production --allow-production-rollback --execute-approved-rollback` plus token; isolated restore needs local target and token. Credentials pass only through `PG*` env vars, never argv.
- `0007` and `0010`: marked **not SQL-reversible** / **backup required** because reversing privilege hardening by re-granting broad access is unsafe. `0008` and `0011`: reversible no-data-loss index operations. `0009`: drops 18 constraints and 10 indexes; no row deletion, but backup-first and integrity-loss warning.

## Automated checks

- `lib/r03aPolicy.test.ts`: 7 tests passed. It checks source/target validation, TLS, default refusal, approval tokens, backup/restore evidence, coercion of secrets out of logs, and rollback classification.
- Scripts default-refusal smoke checks exited 2. No SQL was executed against production.
- Full regression suite (see admin report): 462 passed, 7 skipped; typecheck, lint, coverage and build passed.

## Required next approval and steps

1. Approve production-data export and secret storage. Save `CITIVISER_R03_SOURCE_DATABASE_URL` as a project secret; do not paste it into chat.
2. On an approved host with PostgreSQL 17 tools, run `pg_dump` using a direct or session connection (not 6543), encrypt, record SHA-256, and delete plaintext.
3. Restore only to an isolated local PostgreSQL 17 database named `citiviser_r03a_*`. Verify counts, objects, constraints, indexes, sequences, history and RLS.
4. Record restore evidence JSON (`restoreVerified: true`, `dumpSha256`). Run preflight with approval.
5. Run `0007` compatibility test, then each 0007–0011 separately and in order, at least three clean restore runs. Record each result; do not repair rows or alter production history without separate approval.
