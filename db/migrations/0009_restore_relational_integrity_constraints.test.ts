import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0009_restore_relational_integrity_constraints.sql", import.meta.url),
  "utf8",
);
const miscSchema = readFileSync(new URL("../schema/misc.ts", import.meta.url), "utf8");
const venuesSchema = readFileSync(new URL("../schema/venues.ts", import.meta.url), "utf8");
const leadsSchema = readFileSync(new URL("../schema/leads.ts", import.meta.url), "utf8");
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("0009 relational integrity migration", () => {
  it("preflights every relationship before changing the schema", () => {
    const preflight = migrationSql.indexOf("DO $preflight$");
    const firstIndex = migrationSql.indexOf("CREATE INDEX");
    const addConstraints = migrationSql.indexOf("DO $add_foreign_keys$");
    expect(preflight).toBeGreaterThanOrEqual(0);
    expect(firstIndex).toBeGreaterThan(preflight);
    expect(addConstraints).toBeGreaterThan(firstIndex);
    expect(migrationSql).toContain("orphan rows referencing");
    expect(migrationSql).toContain("required child column");
    expect(migrationSql).toContain("required parent column");
  });

  it("adds and validates all 18 reviewed foreign keys with explicit delete semantics", () => {
    expect(migrationSql).toContain("expected_count integer := 18");
    expect(migrationSql).toContain("NOT VALID");
    expect(migrationSql).toContain("VALIDATE CONSTRAINT");
    expect(migrationSql).toContain("confdeltype = expected_delete_code");
    for (const action of ["CASCADE", "RESTRICT", "SET NULL"]) {
      expect(migrationSql).toContain("'" + action + "'");
    }
  });

  it("does not force invalid legacy error-log or audit actor snapshots into user FKs", () => {
    expect(migrationSql).toContain("error_logs.user_id is deliberately excluded");
    expect(migrationSql).toContain("audit_log.actor_uid");
    expect(migrationSql).toContain("moderation_logs.author_uid");
  });

  it("aligns optional notification and immutable UTR ledger relationships in Drizzle", () => {
    expect(miscSchema).toContain('text("venue_id").references(() => venues.id, { onDelete: "set null" })');
    expect(miscSchema).toContain('text("booking_id").references(() => bookings.id, { onDelete: "set null" })');
    expect(miscSchema).toContain('text("booking_id").notNull().references(() => bookings.id, { onDelete: "restrict" })');
    expect(miscSchema).toContain('text("lead_id").references(() => leads.id, { onDelete: "set null" })');
    expect(miscSchema).toContain('text("guest_uid").notNull().references(() => users.id, { onDelete: "restrict" })');
    expect(miscSchema).toContain('userId:     text("user_id"),');
    expect(miscSchema).not.toContain('userId:     text("user_id").references');
  });

  it("declares every added child-side index in Drizzle", () => {
    const schema = miscSchema + venuesSchema + leadsSchema;
    for (const name of [
      "venue_reviews_venue_idx",
      "venue_reviews_author_idx",
      "bookings_lead_idx",
      "blogs_verified_by_idx",
      "blogs_author_uid_idx",
      "notifications_venue_id_idx",
      "notifications_booking_id_idx",
      "utr_ledger_booking_id_idx",
      "utr_ledger_lead_id_idx",
      "utr_ledger_guest_uid_idx",
    ]) {
      expect(migrationSql).toContain(name);
      expect(schema).toContain(name);
    }
  });

  it("registers migration 0009 after admin lead queue migration 0008", () => {
    const migration0008 = journal.entries.find((entry) =>
      entry.tag === "0008_admin_lead_queue_index"
    );
    const migration0009 = journal.entries.find((entry) =>
      entry.tag === "0009_restore_relational_integrity_constraints"
    );

    expect(migration0008).toMatchObject({ idx: 8 });
    expect(migration0009).toMatchObject({ idx: 9 });
    expect(journal.entries.indexOf(migration0009!)).toBe(
      journal.entries.indexOf(migration0008!) + 1
    );
  });
});
