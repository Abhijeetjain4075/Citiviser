> **Provenance:** External audit report produced by an AI agent on 21 December 2026 and supplied by the project owner. Saved here unchanged for the record. It is not an approval and not a source of truth. See `EXTERNAL_AUDIT_REVIEW_NOTES_2026-12-21.md` for the spot-check results against this repository.

# Citiviser repository audit — 21 December 2026

The agent's report is partially accurate, but it is not sufficient evidence to approve the branch. The Git history and changed-file total are correct. However, the added-versus-modified count is incorrect, the branch has no GitHub Actions validation run, and I identified several issues in the new authentication implementation and its supporting audit reports.

I also found a migration-number collision with an existing open PR. That needs resolving before either migration is merged.

## 1. Independent verification of the agent's response

Repository: AbhijeetJain4075/Citiviser

| Agent statement | Independent finding |
| --- | --- |
| Working branch is at bddb9c2 | Confirmed |
| main remains at 02222d3 | Confirmed |
| Working branch is 14 commits ahead | Confirmed |
| Working branch is 0 commits behind | Confirmed |
| 38 changed paths | Confirmed |
| 24 new and 14 modified files | **Incorrect — actual is 20 added and 18 modified** |
| Five generated paths are ignored | Confirmed |
| Nothing is unstaged, stashed or lost | Partly verifiable |
| Production was not touched | Not provable from Git |

The actual GitHub comparison is:

- 14 commits ahead of main
- 0 commits behind main
- 20 added files
- 18 modified files
- Total changed files 38
- Lines added: 3,245
- Lines deleted: 171

Compared against the current remote main branch.

The five generated paths should remain uncommitted: `node_modules/`, `.next/`, `test-results/`, `tsconfig.tsbuildinfo`, and `next-env.d.ts`. The repository's `.gitignore` excludes them. Do not force-add them. They are rebuildable output, not necessary source or migration evidence.

The agent's clean local Git status, stash state and claim that nothing was lost cannot be established from GitHub's remote branch data. Likewise, the remote commit history cannot prove that no production action happened outside Git.

## 2. Repository-wide branch audit

I independently retrieved the repository's branch inventory and compared all 104 branch tips against `main`.

- 104 branches
- Diverged: 84
- Behind main: 16
- Ahead only: 3
- Identical to main: 1
- Branches marked protected: 0 of 104

The three branches that are ahead without being behind are:

- `fix/auth-identity-lifecycle-2026-12-20` — 14 commits ahead.
- `fix/migration-hygiene-2026-12-20` — 1 commit ahead.
- `dependabot/npm_and_yarn/npm-production-patch-minor-409853eee0` — 1 commit ahead.

The most significant divergent branches include:

| Branch | Ahead | Behind | Changed paths |
| --- | --- | --- | --- |
| mavis | 411 | 355 | 183 |
| integration/chatgpt-mcp-authorization-2026-11-04 | 186 | 325 | 26 |
| fix/host-claim-request-workflow-2026-11-01 | 117 | 348 | 33 |
| fix/oauth-data-api-least-privilege-2026-11-03 | 89 | 325 | 17 |
| fix/public-venue-verification-boundary-2026-11-11 | 68 | 319 | 28 |
| feat/chatgpt-mcp-booking-2026-11-03 | 56 | 330 | 11 |
| fix/oauth-chatgpt-discovery-scopes-2026-11-04 | 47 | 325 | 9 |
| fix/verified-venue-publish-2026-11-10 | 40 | 320 | 26 |

The `mavis` branch is particularly important. It contains a different migration lineage, including differently named migrations using numbers already used on `main`. Do not merge it as-is. Its release audit also says 466 paths differ, whereas the GitHub comparison returned 183. That discrepancy needs reconciliation using an exact local merge-base diff before anyone relies on its reported file count.

### Branch protection

Every branch object returned `protected: false`. The repository rulesets endpoint returned no repository rulesets. The classic protection endpoint was not accessible to the connected integration, so I cannot inspect every classic protection detail, but the available evidence does not show effective protection on `main`.

This is a serious governance weakness. `main` should require pull requests, successful required checks, and appropriate review. Old feature branches do not all need protection, but the release branch certainly does.

## 3. Critical migration collision — do not merge yet

**Release-blocking**

There is already an open pull request:

PR #134 — Harden migration replay: schema parity, nullability, silent-skip guard.

It adds:

`db/migrations/0019_align_legacy_nullability.sql`

The identity branch independently adds:

`db/migrations/0019_identity_mapping_uniqueness.sql`

Both migrations are assigned:

- Journal index: `19`
- Migration sequence position: immediately after `0018`
- Different journal timestamps

| PR / branch | Migration | Journal index | Timestamp |
| --- | --- | --- | --- |
| PR #134 | 0019_align_legacy_nullability | 19 | 1797600000000 |
| Identity branch | 0019_identity_mapping_uniqueness | 19 | 1797700000000 |

This is not just a filename conflict. Both branches independently alter the migration journal and its assumptions. The identity migration test expects `0018` to be its immediate predecessor and expects no following entry.

PR #134 also introduces a useful protection in `db/migrator.ts`: it detects pending migrations whose timestamps would cause them to be silently skipped. However, that protection does not eliminate the duplicated journal indices or the test and CI conflicts.

Required resolution: establish one canonical migration sequence, rebase the other branch, and renumber its migration. For example, if PR #134 is accepted first, the identity migration should become `0020_identity_mapping_uniqueness.sql`, with journal index 20 and an appropriately later timestamp. Update its tests, journal and CI replay expectations accordingly.

Do not merge one branch and assume the second will automatically work.

## 4. Authentication and identity implementation audit

This is the most important source-code area of the new branch.

### What is implemented well

The following controls are substantive improvements:

**JWT boundary.** `lib/supabase/claims.ts` checks a non-empty subject, the configured Supabase project issuer, the `authenticated` audience, and a numeric unexpired token with a five-second clock allowance.

`lib/auth.ts` then obtains the authoritative Auth user and requires its ID to match the token subject. Email and email verification are taken from the Auth record rather than trusting stale token claims.

**Identity mapping.** `lib/supabase/mirror.ts` no longer merges identities just because their emails or phone numbers match. It looks for an exact canonical UID mapping, rejects ambiguous mappings, and treats deleted profiles separately.

Conflicting email and phone fields are detached independently. The application does not silently pick a legacy profile to become the canonical user.

**Database constraints.** The new `0019` migration has a preflight for duplicate trimmed UIDs and normalized emails. It aborts before index creation if it finds ambiguity. The two partial unique indexes are aligned with the application's normalized matching rules.

**Error handling.** The Auth layer distinguishes identity review, deleted account and transient profile-sync failures. It fails closed instead of returning an authenticated caller when profile synchronization fails.

**OAuth callback.** The callback now prioritizes provider errors, uses a configured origin rather than the incoming hostname, restricts the `next` destination, and exchanges the PKCE code server-side.

These are good architectural decisions. The identity runbook is also appropriately conservative about email-only matching and automatic legacy UID backfills.

### Finding 1 — Bootstrap-admin verification inconsistency

**Must fix**

Files: `lib/auth.ts`, `lib/supabase/mirror.ts`, `lib/authCookies.ts`.

`lib/auth.ts` correctly calculates bootstrap-admin status with an email-verification condition:

```ts
const isAdmin =
  payload.app_metadata?.role === "admin" ||
  (emailVerified && isBootstrapAdmin(email));
```

But `ensureUserRow()` independently calculates it as:

```ts
const isAdmin =
  claims.isAdmin === true ||
  isBootstrapAdmin(claims.email);
```

The second calculation omits the verification check.

Consequently, a new Auth user matching the configured bootstrap email but with an unverified email can be written to `public.users` with `is_admin=true` and `is_host=true`, even though the caller was not granted admin status by `lib/auth.ts`.

Important qualification: I have not established an admin takeover. `requireAdmin()` still checks the authoritative caller state, so this is not a demonstrated route around the central server authorization guard. It is nevertheless a privilege-mirroring defect and could cause inconsistent behavior in consumers that trust the profile flags.

The existing tests miss it:

- The mirror test setup explicitly blanks `ADMIN_EMAIL`.
- The Auth tests mock `ensureUserRow()`, so they do not exercise the combination of an unverified bootstrap email and the actual database mirror.

Fix: the mirror must never independently elevate privileges from an email match that has not been verified. Add a test that configures the bootstrap email, calls `ensureUserRow()` with `emailVerified: false`, and asserts that `isAdmin` and `isHost` remain false.

### Finding 2 — UID appears in logs despite the threat-model claim

**Privacy hardening**

`mirror.ts` includes the raw `uid` in two warning paths:

- Verified email collision.
- Concurrent email ownership race.

The threat model says logs contain no UID, email, phone or SQL.

Those statements contradict each other. A stable Supabase UID is a persistent user identifier, even without an email address.

Remove the raw UID from these log fields, or use an appropriately protected correlation identifier. Update the threat model to reflect the actual implementation and test the log output.

### Finding 3 — Provider-error precedence is not preserved through the proxy

**Edge-case correctness defect**

The callback route correctly refuses to exchange a code when the same callback request contains a provider error and a code.

However, `proxy.ts` intercepts requests containing `code` on paths other than `/auth/callback`. It forwards the code to the callback and places the other query parameters inside `next`.

That means a request to the root or another page containing both `error=access_denied` and `code=...` can reach the callback without its original `error` parameter. The callback may then exchange the code.

The direct callback test does not exercise the proxy forwarding path.

Fix: preserve the provider error as a callback parameter or refuse code exchange when the original request contains a provider error. Add an end-to-end test through the proxy.

### Finding 4 — Unverified `getServerSession()` remains available

`lib/supabase/server.ts` still exposes a helper using `supabase.auth.getSession()`.

Unlike `getServerClaims()`, that function does not independently verify the signature, issuer and audience. Repository-wide code search found no callers, so I do not classify it as an active authorization bypass.

Nevertheless, it is an unsafe future-use footgun. Remove it if unnecessary, or explicitly document that its returned session is not authorization evidence.

### Finding 5 — E2E fixture does not fully model unverified email

`tests/e2e/support/authSession.ts` always sets the cookie's `email_confirmed_at` to a non-null timestamp, even when the test subject has `emailVerified: false`.

The Auth stub returns the correct unverified state, but the cached session fixture is inconsistent. Make the cookie's confirmation timestamp conditional and test the unverified client/session path explicitly.

## 5. Production, database and recovery findings

**Do not run the identity migration in Production yet**

The identity branch introduces a database uniqueness migration, but the supporting reports themselves say the production identity crosswalk is unresolved.

The new health report records:

| Production metric reported in the audit | Value |
| --- | --- |
| public.users profiles | 13 |
| Canonical profiles (id = supabase_uid) | 2 |
| Non-canonical profiles | 11 |
| Auth users | 5 |
| Auth users without a canonical profile | 3 |
| Venues | 0 |
| Leads | 0 |
| Bookings | 0 |

These are figures from the branch's read-only audit documentation; I did not independently re-query the live production database during this repository review.

The identity runbook correctly says the legacy identities must be reconciled through a reviewed crosswalk. It prohibits bulk email joins, silent profile selection, destructive deduplication and automatic invitations.

That is the right approach.

The new migration's preflight may reject the production dataset if duplicate normalized UID or email claims remain. It must not be bypassed by removing the checks or dropping the indexes.

### Recovery parity is not established

The backup and recovery report records differences between production and a disposable local restore, including missing columns, differing indexes, differing policy predicates, function differences and extension differences.

It also states that the approval gate currently fails because a verified production backup and restore evidence are unavailable and the parity discrepancies remain unresolved.

The report describes a schema-level restore exercise, not proof of a complete recovery of real production customer and business data.

Two documentation corrections are necessary:

- The backup report's summary says five policy predicates differ, while its detailed list names six.
- It claims migration `0012` requires PostgreSQL `digest()` and therefore `pgcrypto`. I inspected the committed `db/migrations/0012_mcp_rate_limit_and_actions.sql`: `consume_citiviser_mcp_rate_limit` receives the SHA-256 hashes already generated by the Edge Function and validates their format. It does not call PostgreSQL `digest()`.

I therefore withdraw my earlier claim that migration 0012 has a confirmed `pgcrypto` runtime dependency. The extension difference in the restore remains a parity item to investigate, but that particular dependency assertion is not supported by the committed SQL.

The recovery gap SQL is explicitly marked draft-only. It is not a complete production-parity repair.

Production decision: do not apply the new identity migration or enable further OAuth capabilities until a real encrypted backup, an isolated restore rehearsal, and a reviewed identity reconciliation are complete.

## 6. Audit-documentation quality

The branch contains five main audit documents and nine files in `dr/`. Adding reproducible evidence is useful, but the documents need stronger version and status control.

The file `MCP_CHATGPT_AUDIT_2026-12-19.md` is now a historical snapshot. It says no OAuth client exists and treats PR #132 as open. The newer 20 December reports describe one registered OAuth client with a disabled allowlist entry and migration 0018 already present.

Keep the 19 December report if it is useful historical evidence, but label it explicitly as superseded and link to the latest audit. Do not let operators treat its state as current.

The recovery and health reports should also reconcile their different extension conclusions and policy-difference counts. Audit reports are operational evidence; inconsistencies in them can lead to unsafe migrations.

## 7. CI and release governance

The target branch has no pull request and I found no GitHub Actions workflow run for its head SHA. The combined commit status showed a Vercel check, but that is not equivalent to the complete CI suite.

There is an additional reason: `.github/workflows/ci.yml` has a `pull_request` trigger, but its direct push branch list does not include `fix/auth-identity-lifecycle-2026-12-20`.

Therefore, the branch's locally reported test results—590 Vitest tests, nine identity DB integration tests, 17 Auth E2E tests, migration replay, type-check, lint and build—remain agent-reported results, not independently reproduced GitHub Actions evidence.

Open a PR only after resolving the migration collision and fixing the defects above. Then require the full CI suite to run on the exact proposed merge commit.

## 8. Overall disposition

| Area | Assessment |
| --- | --- |
| Git history and preservation claims | Mostly correct |
| Changed-file accounting | One numerical error |
| Identity architecture | Strong overall design |
| Bootstrap-admin mirror | Needs correction |
| UID log minimisation | Inconsistent with threat model |
| OAuth callback flow | One untested proxy edge case |
| Identity migration | Good fail-closed design, but collides with PR #134 |
| Production identity reconciliation | Blocked |
| Backup and restore readiness | Not demonstrated |
| Branch governance | Inadequate |
| CI evidence for this branch | Missing |
| Audit documentation | Useful, but needs reconciliation |

### Recommended order of work

- Resolve the two competing migration 0019 changes and rebase onto the chosen canonical sequence.
- Fix the bootstrap-admin verification inconsistency and add direct mirror regression tests.
- Fix proxy handling of provider errors and code forwarding.
- Remove raw UID logging and correct the threat model.
- Correct the stale and contradictory audit documentation.
- Complete and independently verify the production backup/restore and identity-reconciliation gates.
- Create the PR and obtain successful CI evidence on the exact proposed merge commit.
- Establish required branch protection for `main`.

Final verdict: the identity-lifecycle work is a worthwhile improvement, and much of its design is sound. But I would not merge this branch or apply its migration yet. The migration collision, the bootstrap-admin inconsistency, missing CI evidence, and unresolved production recovery/identity gates must be addressed first.

Scope note: I compared all 104 branch tips, retrieved the target branch's complete 534-file tree and all 38 changed-path metadata, and examined the critical authentication, migration, CI, MCP, test and audit/recovery code. I have not read every line of every file in all 104 divergent branch histories; claiming that would be inaccurate.
