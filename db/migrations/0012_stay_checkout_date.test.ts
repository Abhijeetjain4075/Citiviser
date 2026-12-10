import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0012_stay_checkout_date.sql", import.meta.url),
  "utf8",
);
const schemaSource = readFileSync(new URL("../schema/leads.ts", import.meta.url), "utf8");
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("stay checkout date migration", () => {
  it("adds an optional lead checkout date without rewriting existing inquiries", () => {
    expect(migrationSql).toContain(
      "ALTER TABLE public.leads\n  ADD COLUMN IF NOT EXISTS checkout_date text",
    );
    expect(migrationSql).not.toMatch(/UPDATE public\.leads/i);
    expect(schemaSource).toContain('checkoutDate: text("checkout_date")');
  });

  it("requires the stored checkout date to follow the check-in date", () => {
    expect(migrationSql).toContain("leads_checkout_date_after_event_date");
    expect(migrationSql).toContain("checkout_date > event_date");
    expect(migrationSql).toContain("VALIDATE CONSTRAINT leads_checkout_date_after_event_date");
  });

  it("registers migration 0012 after the public directory index migration", () => {
    const index = journal.entries.findIndex((entry) => entry.tag === "0012_stay_checkout_date");
    expect(index).toBe(12);
    expect(journal.entries[index]).toMatchObject({
      idx: 12,
      tag: "0012_stay_checkout_date",
      when: 1796904000000,
    });
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 11,
      tag: "0011_public_directory_index",
    });
  });
});
