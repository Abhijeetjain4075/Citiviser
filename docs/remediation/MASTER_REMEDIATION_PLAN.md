# Master remediation plan

Ordered by dependency. Each row states what is done, what is blocked, and the
evidence. Findings refer to `docs/audit/FINDINGS_REGISTER.md`.

## Stage 0 — Reconnaissance — DONE

- Baseline captured: `docs/audit/BASELINE.md`.
- Capability inventory: GitHub (read/write repository), Supabase (read-only SQL,
  schema, logs), Vercel (read deployments). No Supabase write capability was
  used; no dashboard access.
- Live state re-read instead of trusting the 21 December audits. Two external
  claims changed: 1 admin row (not 2), and the branch is 15 commits ahead (not
  14) after the audit reports were committed.

## Stage 1 — Safety preparation — PARTIAL

| Item | State |
| --- | --- |
| Recovery plan | `docs/operations/BACKUP_AND_RESTORE.md` (procedure only; no export) |
| Identity reconciliation design | `docs/remediation/IDENTITY_RECONCILIATION_PROCEDURE.md` |
| Canonical schema decisions | `docs/audit/CROSS_SYSTEM_SCHEMA_DIFF.md` |
| Migration dependency graph | `docs/audit/MIGRATION_LINEAGE.md` |
| Test environment | disposable local PostgreSQL 16/17 from the committed chain |
| Verified production backup | **BLOCKED** — operator action |

## Stage 2 — Source remediation — DONE in this branch

| # | Change | Files | Test |
| --- | --- | --- | --- |
| 1 | One authorization policy | `lib/authPolicy.ts`, `lib/auth.ts`, `lib/supabase/mirror.ts`, `proxy.ts` | `lib/authPolicy.test.ts` |
| 2 | Verified-email bootstrap in the mirror | `lib/supabase/mirror.ts` | new mirror cases |
| 3 | Log redaction | `lib/logPrivacy.ts`, `lib/supabase/mirror.ts` | mirror log test |
| 4 | Callback error preservation through the proxy | `proxy.ts` | existing callback tests + reasoning |
| 5 | Remove unverified session wrapper | `lib/supabase/server.ts` | build + type check |
| 6 | E2E fixture verification state | `tests/e2e/support/authSession.ts` | auth E2E suite |
| 7 | CI on every branch | `.github/workflows/ci.yml` | first push run |
| 8 | Migration identifier guard | `db/migrations/migration-numbering.test.ts` | unit suite |

## Stage 3 — Identity reconciliation preparation — BLOCKED

Requires a reviewer per row. No production mutation. The 12-row group, the 3
Auth users without a canonical profile and the non-canonical admin all need an
ownership decision that only the owner can make.

## Stage 4 — Canonical migration integration — BLOCKED

The `0019` collision needs a merge-order decision (options A/B/C in
`docs/audit/MIGRATION_LINEAGE.md`). The guard test is in place.

## CI evidence on this branch (21 December 2026)

Run [50734939700](https://github.com/Abhijeetjain4075/Citiviser/actions/runs/50734939700) on `6e5e0f5`:

| Job | Result |
| --- | --- |
| `validate` (unit, lint, type check, build, audits) | success |
| `MCP Edge validation (Deno)` | success |
| `Migration contract` PostgreSQL 16 / 17 | success |
| `Full schema replay` (20 migrations, identity integration) | success |
| `End-to-end suite` | **failure** — one `lead-booking` navigation, `ERR_NAME_NOT_RESOLVED`; see F-21 |

Required checks are therefore **not** all green. Do not treat the branch as mergeable.

## Stage 5 — Unified integration — NOT STARTED

One integration branch, full CI, final diff review. Depends on Stage 4.

## Stage 6 — Pre-production validation — PARTIAL

Provable locally: fresh replay, idempotent replay, preflight abort and recovery,
identity uniqueness and concurrency, RLS/grants replay.
Not provable locally: Supabase Auth hooks, OAuth exchange, dashboard settings,
production data cardinality.

## Stage 7 — Production approval gate — BLOCKED

Needs: verified backup, restore evidence, approved crosswalk, merge order, and
explicit approval to run a migration.

## Stage 8 — Production execution — NOT AUTHORIZED

## Stage 9 — Final verification — NOT STARTED

## Stage 10 — Closeout — this report

## Rules applied

- No production schema or data change.
- No applied migration edited.
- No preflight disabled.
- No RLS or grant weakened.
- No secret read.
- No commit to `main`, no force push.
