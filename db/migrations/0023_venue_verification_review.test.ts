import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0023_venue_verification_review.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0023_venue_verification_review",
);

describe("venue verification review migration", () => {
  it("is registered after migration 0022 and loaded by the migrator", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0023_venue_verification_review",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 22,
      tag: "0022_payment_evidence_and_refund_state",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 23 });
    expect(migration).toBeDefined();
  });

  it("keeps the eight verification facts separate and refuses payment/email approval", () => {
    expect(migrationSql).toContain("'account_email', 'property_existence', 'listing_information'");
    expect(migrationSql).toContain("'ownership_authority', 'delegated_authority', 'physical_inspection'");
    expect(migrationSql).toContain("'image_rights', 'payment_verification'");
    expect(migrationSql).toContain("status <> 'approved' OR fact NOT IN ('account_email', 'payment_verification')");
  });

  it("requires reviewer, date, rationale, evidence type, case reference and recheck date", () => {
    expect(migrationSql).toContain("evidence_type IS NOT NULL");
    expect(migrationSql).toContain("case_reference IS NOT NULL");
    expect(migrationSql).toContain("reviewer_uid IS NOT NULL");
    expect(migrationSql).toContain("reviewed_at IS NOT NULL");
    expect(migrationSql).toContain("recheck_at IS NOT NULL");
    expect(migrationSql).toContain("char_length(btrim(decision_reason)) >= 20");
    expect(migrationSql).toContain("second_reviewer_uid <> reviewer_uid");
    expect(migrationSql).toContain("case_reference NOT LIKE '%://%'");
  });

  it("allows only one current approval per fact and keeps case references restricted", () => {
    expect(migrationSql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS venue_verifications_one_current_idx");
    expect(migrationSql).toContain("WHERE status = 'approved'");
    expect(migrationSql).toContain("REVOKE ALL ON TABLE public.venue_verifications FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("REVOKE ALL ON TABLE public.venue_trust_cases FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("ENABLE ROW LEVEL SECURITY");
  });

  it("keeps suspension and appeal cases without deleting evidence", () => {
    expect(migrationSql).toContain("kind IN ('appeal', 'dispute', 'suspension')");
    expect(migrationSql).toContain("'open', 'under_review', 'upheld', 'rejected', 'withdrawn'");
    expect(migrationSql).toContain("Evidence is preserved when a listing");
    expect(migrationSql).not.toMatch(/DELETE FROM public\.venue_verifications/i);
  });
});
