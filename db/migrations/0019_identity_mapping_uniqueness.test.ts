import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; when: number; tag: string }> };

const sql = readFileSync(
  new URL("./0019_identity_mapping_uniqueness.sql", import.meta.url),
  "utf8",
);

describe("identity mapping uniqueness migration", () => {
  it("is the next contiguous journal entry", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0019_identity_mapping_uniqueness",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index]).toMatchObject({
      idx: 19,
      tag: "0019_identity_mapping_uniqueness",
    });
    expect(journal.entries[index - 1]?.tag).toBe(
      "0018_mcp_project_bound_oauth_resource_audience",
    );
    expect(journal.entries[index + 1]).toBeUndefined();
    expect(journal.entries[index]!.when).toBeGreaterThan(
      journal.entries[index - 1]!.when,
    );
  });

  it("aborts before changing anything when duplicate UID or email claims exist", () => {
    expect(sql).toContain("identity preflight");
    expect(sql).toContain("GROUP BY BTRIM(supabase_uid)");
    expect(sql).toContain("GROUP BY lower(BTRIM(email))");
    expect(sql.indexOf("RAISE EXCEPTION")).toBeLessThan(
      sql.indexOf("CREATE UNIQUE INDEX"),
    );
  });

  it("creates normalized partial unique indexes idempotently", () => {
    expect(sql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS users_supabase_uid_unique_idx");
    expect(sql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_unique_idx");
    expect(sql).toContain("ON public.users (BTRIM(supabase_uid))");
    expect(sql).toContain("ON public.users (lower(BTRIM(email)))");
    expect(sql).toContain("WHERE supabase_uid IS NOT NULL");
    expect(sql).toContain("WHERE email IS NOT NULL");
  });

  it("contains no destructive statement or down migration", () => {
    expect(sql).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX)/i);
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
    expect(sql).not.toMatch(/UPDATE\s+public\.users/i);
  });
});
