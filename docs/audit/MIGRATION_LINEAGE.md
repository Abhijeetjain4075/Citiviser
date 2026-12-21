# Migration lineage

## Two ledgers, two shapes

| Ledger | Entries (live) | Source |
| --- | --- | --- |
| Supabase `supabase_migrations.schema_migrations` | 24 | version timestamps |
| Drizzle `drizzle.__drizzle_migrations` | 19 | journal `when` values |

The repository has 20 SQL files on this branch (`0000`–`0019`). The Drizzle
ledger holds 19 because migration `0019` has not been applied anywhere.

## Supabase history versions (live, read-only)

```
20260930051853  20260930051907  20261006133039  20261006151053
20261006151113  20261006151240  20261029174604  20261217034913
20261217034914  20261217035004  20261217040138  20261217151614
20261217151654  20261217151721  20261217151740  20261217151801
20261217151811  20261218044527  20261218044644  20261218044808
20261218104335  20261218104344  20261218104500  20261219141934
```

The extra entries beyond the file count include the `0012` family retries, an
`0014` retry and a reconciliation record. Their existence is evidence, not an
error to delete: an applied migration is immutable.

## File sequence on this branch

| ID | File | Journal idx | Journal `when` | Applied live |
| --- | --- | --- | --- | --- |
| 0018 | `0018_mcp_project_bound_oauth_resource_audience.sql` | 18 | 1797591619052 | yes |
| 0019 | `0019_identity_mapping_uniqueness.sql` | 19 | 1797700000000 | **no** |

## The `0019` collision

| Branch | File | Journal idx | `when` |
| --- | --- | --- | --- |
| PR #134 (`fix/migration-hygiene-2026-12-20`) | `0019_align_legacy_nullability.sql` | 19 | 1797600000000 |
| This branch | `0019_identity_mapping_uniqueness.sql` | 19 | 1797700000000 |

### Options

| Option | Consequence |
| --- | --- |
| **A. Merge #134 first, renumber this to `0020`** | Clean, but this branch's own replay then has a gap at `0019` until #134 lands. The journal idx must become 20 and the migration test updated. |
| **B. Merge this first, renumber #134 to `0020`** | Same shape, opposite order. #134's nullability work is independent of identity, so it can follow. |
| **C. Merge both as-is** | Rejected. Two files with prefix `0019`, one journal idx used twice, and the numbering test now fails. |

### Decision

**Blocked on the owner's merge order** (REQUIRES USER DECISION). No renumbering
was applied, because a renumber here would break this branch's replay until
#134 merges, and a renumber there is not ours to make.

The guard is automatic: `db/migrations/migration-numbering.test.ts` fails on a
duplicate prefix, a gap, a journal index mismatch or non-increasing `when`
values. Whatever merges second turns the build red until it renumbers.

### Procedure for the second branch

1. `git mv db/migrations/0019_x.sql db/migrations/0020_x.sql`
2. Set the journal entry to `{ "idx": 20, "when": <later than 1797700000000>, "tag": "0020_x" }`.
3. Update any test that asserts `0019` or the count `20` (CI asserts 20 applied;
   it becomes 21).
4. Re-run `npm run db:migrate` twice on a disposable database.

## Reproducibility gaps

- Five live columns on `venues` and five elsewhere are not in source
  (`docs/audit/CROSS_SYSTEM_SCHEMA_DIFF.md`).
- `blogs_slug_unique_active` exists live but not in source.
- `venues_slug_idx` is non-unique live but declared unique in source.
- The 24 Supabase entries cannot be regenerated from 20 files.

Therefore: **the live schema is not reproducible from this repository today.**
A fresh replay reaches *the repository's* intended state, which is not the same
as production. This is stated rather than papered over.
