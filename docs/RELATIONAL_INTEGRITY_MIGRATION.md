# Relational integrity migration 0009

**Release gate: not applied to production.** Migration 0009_restore_relational_integrity_constraints.sql is designed to restore database-enforced relationships that are declared by the application model but absent from the live production schema.

## Why this migration exists

The current production schema has Row Level Security enabled on all 14 public tables, but it has no foreign-key constraints or CHECK constraints. RLS protects row visibility and writes under its policies; it does not enforce that a booking references a real venue or that a payment-evidence row remains attached to a real booking.

The migration establishes 18 foreign keys with explicit deletion semantics and 10 supporting indexes.

## Relationship policy

| Relationship group | Count | Delete behavior | Reason |
|---|---:|---|---|
| Venue reviews to venues | 1 | CASCADE | A hard-deleted venue cannot retain its reviews |
| Venue review authors to users | 1 | SET NULL | Preserve review content without a live author account |
| Venue owner to users | 1 | SET NULL | Preserve the listing when an account is removed |
| Bookings to venues and host/guest users | 3 | RESTRICT | Preserve reservation records and accountability |
| Booking to originating lead | 1 | SET NULL | A booking remains useful after the inquiry is removed |
| Leads to venues | 1 | CASCADE | A hard-deleted venue has no active inquiry target |
| Lead owner/guest to users | 2 | SET NULL | Preserve inquiry history without stale account pointers |
| Blog verifier/author to users | 2 | SET NULL | Preserve published content and audit attribution fields |
| Notifications to users | 1 | CASCADE | Notifications are user-scoped records |
| Notification venue/booking references | 2 | SET NULL | Preserve notification history if related objects are removed |
| UTR ledger to bookings and guest users | 2 | RESTRICT | Never orphan or remove payment evidence |
| UTR ledger to leads | 1 | SET NULL | Preserve payment evidence when its originating inquiry is removed |

The migration refuses to run if any required child reference is orphaned. It checks that every child and parent column exists, installs constraints as NOT VALID, validates them explicitly, and verifies the intended delete action and supporting indexes.

## Deliberate exclusions

- error_logs.user_id is not constrained yet. Three current production log rows contain unmatched user IDs. Operational logs should remain readable; this field can be reconciled or allowed to expire before adding a foreign key.
- audit_log.actor_uid and moderation_logs.author_uid remain historical actor snapshots. They should not block retention or erasure of the profile.
- The migration does not rewrite user IDs, infer account ownership, change venue owners, or set verification flags.

## Test evidence

The disposable PostgreSQL 18.2 rehearsal in Termux exercised:

1. A deliberately orphaned venue_reviews.venue_id row; migration preflight rejected it before DDL.
2. The valid data fixture; migration created and validated all 18 constraints.
3. A second execution; migration replay succeeded without duplicate constraints/indexes.
4. RESTRICT, SET NULL, and CASCADE operations, with the fixture transaction rolled back.
5. Retention of the unmatched error_logs.user_id snapshot.

GitHub Actions repeats these checks against PostgreSQL 17 and runs the schema static contract tests. The local rehearsal does not replace the exact-head CI run.

## Production execution conditions

Do not run this migration against production until all of the following exist:

- a fresh encrypted PostgreSQL backup and separate Storage backup;
- an isolated restore with a successful integrity and application smoke test;
- the exact production migration history reconciled against the Drizzle journal;
- a current orphan preflight returning zero for every relationship;
- an approved maintenance window and rollback plan;
- independent review of the migration and the post-migration integrity report.

Run it through the repository's reviewed migration runner, not drizzle-kit push. Re-run the integrity audit, validate all 18 constraints are validated, check index validity, and exercise customer, host and admin journeys after applying it. A successful SQL migration alone does not make booking or payment flows production-ready.
