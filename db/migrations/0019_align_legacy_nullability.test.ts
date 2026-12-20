import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0019_align_legacy_nullability.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("0019 legacy nullability alignment", () => {
  it("preflights every column before any ALTER runs", () => {
    const preflight = migrationSql.indexOf("$preflight$");
    const firstAlter = migrationSql.indexOf("ALTER TABLE public.blogs ALTER COLUMN");
    expect(preflight).toBeGreaterThan(-1);
    expect(firstAlter).toBeGreaterThan(preflight);
    expect(migrationSql).toMatch(/ai_generated IS NULL/);
    expect(migrationSql).toMatch(/platform_fee IS NULL/);
    expect(migrationSql).toMatch(/read_by_host IS NULL/);
    expect(migrationSql).toMatch(/RAISE EXCEPTION/);
  });

  it("guards each ALTER so a second execution is a no-op", () => {
    expect(migrationSql.match(/is_nullable = 'YES'/g)).toHaveLength(4);
    expect(migrationSql).not.toMatch(/\bDROP\s+(TABLE|COLUMN)\b/i);
    expect(migrationSql).not.toMatch(/\bUPDATE\b/);
  });

  it("sits at the end of the journal after 0018", () => {
    const last = journal.entries[journal.entries.length - 1];
    expect(last).toMatchObject({ idx: 19, tag: "0019_align_legacy_nullability" });
    expect(last.when).toBeGreaterThan(journal.entries[18].when);
  });
});
