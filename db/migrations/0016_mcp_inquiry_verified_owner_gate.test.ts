import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0016_mcp_inquiry_verified_owner_gate.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0016_mcp_inquiry_verified_owner_gate"
);

describe("MCP inquiry canonical verified-owner gate migration", () => {
  it("is registered after migration 0015 and loaded by the migrator", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0016_mcp_inquiry_verified_owner_gate",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 15,
      tag: "0015_mcp_inquiry_verified_gate",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 16 });
    expect(migration).toBeDefined();
  });

  it("requires canonical active host identity and verified email", () => {
    expect(migrationSql).toContain("AND supabase_uid = v_venue.owner_uid");
    expect(migrationSql).toContain("AND role = ''host''");
    expect(migrationSql).toContain("AND is_host IS TRUE");
    expect(migrationSql).toContain("AND email_verified IS TRUE");
    expect(migrationSql).toContain("AND deleted_at IS NULL");
  });

  it("fails closed on an unexpected or partially patched function definition", () => {
    expect(migrationSql).toContain("partially applied mcp_create_inquiry owner gate");
    expect(migrationSql).toContain("expected mcp_create_inquiry owner eligibility fragment not found");
    expect(migrationSql).toContain("canonical verified-owner gate missing after patch");
  });

  it("reapplies only the exact server-only grants", () => {
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION public.mcp_create_inquiry");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("GRANT EXECUTE ON FUNCTION public.mcp_create_inquiry");
    expect(migrationSql).toContain("TO service_role");
    expect(migrationSql).toContain("mcp_create_inquiry grant verification failed");
  });
});
