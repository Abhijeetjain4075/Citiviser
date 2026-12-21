# Cross-system schema diff

Comparison: live `ckdcdelruphylesnmwjv` catalog vs repository Drizzle schema on
`fix/auth-identity-lifecycle-2026-12-20`. Read-only. No change was made.

## Extra live columns (absent from repository schema)

| Table | Column | Live type | Decision |
| --- | --- | --- | --- |
| `venues` | `house_rules` | `jsonb` | Keep. Product field; must be added to the schema source. |
| `venues` | `view_count` | `integer`, default 0 | Keep. Add to schema. |
| `venues` | `metadata` | `jsonb` | Keep. Add to schema. |
| `venues` | `ai_enhanced` | `boolean`, default false | Keep. Add to schema. |
| `venues` | `ai_enhanced_at` | `timestamptz` | Keep. Add to schema. |
| `leads` | `metadata` | `jsonb` | Keep. Add to schema. |
| `bookings` | `metadata` | `jsonb` | Keep. Add to schema. |
| `blogs` | `metadata` | `jsonb` | Keep. Add to schema. |
| `audit_log` | `entity_type` | `text` | Keep. Add to schema. |
| `audit_log` | `entity_id` | `text` | Keep. Add to schema. |

None of these is dropped. Dropping a column because a source file omits it
would destroy production history, and all tables except `blogs`, `audit_log`
and `users` currently hold zero rows anyway.

## Type differences

| Column | Live | Repository | Note |
| --- | --- | --- | --- |
| `venues.price` | `text`, default `'0'` | `numeric(12,2)` | Text today. A conversion needs a value audit and a preflight. |
| `venues.rules` | `text[]`, default `{}` | `text` | Live is an array. The product meaning must be fixed before any change. |
| `leads.host_quote_amount` | `text` | `numeric` | Same conversion issue. |
| `bookings.total_amount` | `text` | `numeric` | Same. |
| `bookings.advance_amount` | `text` | `numeric` | Same. |
| `bookings.balance_amount` | `text` | `numeric` | Same. |

Value inspection is possible without personal data:
`SELECT count(*), count(*) FILTER (WHERE col !~ '^[0-9]+(\.[0-9]{1,2})?$')`.
All three money tables are empty, so the answer today is 0 rows; the check must
be re-run at migration time, not assumed.

## Nullability differences

| Column | Live | Repository |
| --- | --- | --- |
| `leads.read_by_host` | nullable, default false | NOT NULL |
| `bookings.platform_fee` | nullable, default 0 | NOT NULL |
| `blogs.ai_generated` | nullable, default false | NOT NULL |
| `blogs.view_count` | nullable, default 0 | NOT NULL |

`blogs` holds 122 rows, so these need a real backfill (`UPDATE … SET col = 0
WHERE col IS NULL`) inside the migration before `SET NOT NULL`. PR #134 owns
this change. Do not duplicate it here.

## Index differences

| Index | Live | Repository |
| --- | --- | --- |
| `venues_slug_idx` | non-unique btree on `slug` | unique partial index expected |
| `blogs_slug_unique_active` | unique partial on `slug` WHERE `deleted_at IS NULL` | absent |
| `venues_public_directory_idx` | not confirmed in this pass | declared and asserted by CI replay |

## Tables with no drift found

`users`, `venues` (apart from the columns above), `leads`, `bookings`,
`venue_reviews`, `notifications`, `error_logs`, `moderation_logs`,
`utr_ledger`, `rate_limits`, `pipeline_runs`, `pipeline_saves`,
`citiviser_mcp_oauth_resource_clients` all matched by column name where
checked. Column-by-column verification of every table is incomplete: the schema
tool truncated its response, so only `users`, `venues`, `leads` were read in
full.

## Consequence

The repository is not yet a complete description of the live database. A fresh
replay cannot reproduce production, and a schema-only restore cannot rebuild it.
Until this diff is closed in source, the canonical model claim is **not** met.
