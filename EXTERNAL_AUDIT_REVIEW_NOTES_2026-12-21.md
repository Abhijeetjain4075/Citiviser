# External audit review notes — 21 December 2026

Two external audit reports were saved in this repository:

- `EXTERNAL_REPO_AUDIT_2026-12-21.md` — repository and source-code audit.
- `EXTERNAL_SUPABASE_LIVE_AUDIT_2026-12-21.md` — read-only audit of the live Supabase project.

Nothing was changed to act on them. This file records only what I checked in this repository, so no one has to take the reports on trust.

## Spot-checks against the code

| Claim in the report | Result in this repository |
| --- | --- |
| Changed-file split is 20 added and 18 modified, not 24/14 | **Correct.** `git diff --name-status origin/main...HEAD` gives 20 `A` and 18 `M`, 38 total. My earlier message stated 24/14. That was wrong. |
| `ensureUserRow()` grants bootstrap admin without checking email verification | **Correct.** `lib/supabase/mirror.ts` uses `claims.isAdmin === true \|\| isBootstrapAdmin(claims.email)`. `lib/auth.ts` and `proxy.ts` both add the verified-email condition first. The mirror does not. |
| Raw UID is written to the auth-mirror logs | **Correct.** `uid` appears in three `console.warn` calls in `lib/supabase/mirror.ts`. The threat model says logs carry no UID. |
| The proxy loses a provider `error` when a `code` is also present | **Correct.** `proxy.ts` copies only `code` and `sb_flow_id` to the callback and moves every other parameter into `next`. The callback therefore cannot see `error`. |
| `getServerSession()` still uses `getSession()` | **Correct.** It exists in `lib/supabase/server.ts` and is used only in a documentation table (`R04_DATABASE_PRIVILEGE_RLS_REPORT.md`). No code caller. |
| The E2E session cookie always sets a confirmed email | **Correct.** `tests/e2e/support/authSession.ts` sets `email_confirmed_at` to a fixed timestamp, while the token carries `email_verified: subject.emailVerified ?? true`. |
| Migration `0012` does not need `pgcrypto` | **Correct.** `digest(` does not appear in `db/migrations/0012_mcp_rate_limit_and_actions.sql`. The auditor withdrew that claim, and the withdrawal is right. |
| The backup report says five policy predicates differ but lists six | **Correct.** `BACKUP_RECOVERY_AUDIT_2026-12-20.md` line 126 says five; line 160 names six policies. |
| `MCP_CHATGPT_AUDIT_2026-12-19.md` is a stale snapshot | **Correct.** It records `auth.oauth_clients = 0` and PR #132 as open. Later work records one OAuth client and migration 0018. It needs a "superseded" label. |

## Claims I cannot check from here

- Live production counts (13 profiles, one 12-profile duplicate UID group, 2 canonical profiles, 5 Auth users).
- The 104-branch inventory, branch protection state and CI run history.
- Backup inventory, migration records in the Supabase history, and live index or policy definitions.

To check these I would need the Supabase project and GitHub access that the external agent used. I did not query production.

## What the two reports agree on

- The identity design is sound, and the migration preflight must stay fail-closed.
- The identity migration must not be applied to production now. The live data has one duplicate UID group, so the preflight will abort.
- The two `0019` migrations collide. One branch must renumber to `0020` and update its test, journal and CI count.
- Backup and recovery readiness is not proven. The Free plan has no managed backups.
- Identity reconciliation for the 13 profiles and 5 Auth users is a manual, reviewed step.

## Open items, not started

1. Bootstrap-admin check in `ensureUserRow()`.
2. UID in mirror log fields, and the threat-model wording.
3. Provider error lost through the proxy.
4. `getServerSession()` usage policy.
5. E2E cookie verification state.
6. Migration number collision with PR #134.
7. Stale or inconsistent audit documents.
8. Production backup, restore rehearsal and identity crosswalk.
