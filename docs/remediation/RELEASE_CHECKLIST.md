# Release checklist

Tick only what has evidence. "Looks fine" is not evidence.

## Repository

- [ ] Branch is up to date with `main` (0 behind).
- [ ] No generated directory (`node_modules`, `.next`, `test-results`) staged.
- [ ] `git status --porcelain` is empty after the final commit.
- [ ] No secret, export or crosswalk in the diff.
- [ ] No applied migration edited.
- [ ] Migration identifiers are unique and journal-aligned
      (`db/migrations/migration-numbering.test.ts`).
- [ ] `main` was not force-pushed.

## Validation

- [ ] Type check passes (`npm run type-check`).
- [ ] Lint passes with no errors (`npm run lint`).
- [ ] Unit tests pass (`npm test`).
- [ ] Production build passes (`npm run build`).
- [ ] Fresh replay applies every migration twice (`npm run db:migrate` ×2).
- [ ] Identity integration tests pass on a disposable database.
- [ ] E2E auth suite passes against the stub.
- [ ] CI green on the exact head SHA (not a parent commit).

## Identity gate

- [ ] Duplicate UID groups: **0**.
- [ ] Every Auth user has a canonical profile, or is listed as pending.
- [ ] Crosswalk approved by the owner, stored outside the repository.
- [ ] No privilege granted from an unverified email.

## Database gate

- [ ] Verified backup with checksum.
- [ ] Restore rehearsed in an isolated PostgreSQL 17 instance.
- [ ] Preflight re-run against the same snapshot as the backup.
- [ ] Lock and downtime expectation written down.

## Security gate

- [ ] RLS still enabled on all 15 public tables.
- [ ] No new grant to `anon` or `authenticated`.
- [ ] No new `SECURITY DEFINER` function without justification.
- [ ] OAuth allowlist row state known and intended.
- [ ] `verify_jwt` unchanged, or the change is justified and tested.

## Approval

- [ ] Owner approved the production change in writing.
- [ ] Rollback owner named.
- [ ] Post-change verification queries agreed.

## Proposed `main` protection (not applied)

Enabling protection changes the development process, so it is proposed here
only:

| Rule | Value |
| --- | --- |
| Require pull request | yes |
| Required checks | `validate`, `Migration contract`, `Full schema replay`, `End-to-end suite` |
| Require review | 1, including the owner |
| Force push | blocked |
| Deletion | blocked |

The protection endpoint returned no data for `main`; the current effective
state is unknown to this tool.
