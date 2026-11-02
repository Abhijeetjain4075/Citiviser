/**
 * RETIRED — intentionally performs no invitations and no database writes.
 *
 * The previous implementation linked legacy Firebase-keyed profiles to
 * Supabase Auth users by email equality alone. That is not proof that the
 * two identities belong to the same account, and it did not migrate the
 * dependent venue/lead/booking references. The production audit found
 * duplicate supabase_uid assignments, so automatic linking is unsafe.
 *
 * Use docs/IDENTITY_MIGRATION_RUNBOOK.md. Re-enable invitations only after
 * an approved one-to-one identity crosswalk and a tested transactional
 * foreign-key migration exist.
 */
console.error(
  [
    "[identity-migration] Disabled: no invitations were sent and no database changes were made.",
    "Automatic email-based UID linking is unsafe. Follow docs/IDENTITY_MIGRATION_RUNBOOK.md",
    "and require a reviewed one-to-one identity crosswalk before migrating legacy profiles.",
  ].join("\n"),
);
process.exitCode = 1;
