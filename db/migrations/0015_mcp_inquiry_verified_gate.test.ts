import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0015_mcp_inquiry_verified_gate.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0015_mcp_inquiry_verified_gate"
);

describe("MCP inquiry verified-listing gate migration", () => {
  it("is registered after migration 0014 and loaded by the migrator", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0015_mcp_inquiry_verified_gate",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 14,
      tag: "0014_mcp_venue_claim_requests",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 15 });
    expect(migration).toBeDefined();
  });

  it("requires the verified flag in mcp_create_inquiry and is idempotent", () => {
    expect(migrationSql).toContain("v_venue.verified IS NOT TRUE");
    expect(migrationSql).toContain("IF position('v_venue.verified IS NOT TRUE' IN v_definition) = 0 THEN");
    expect(migrationSql).toContain("mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)");
  });

  it("keeps the RPC service-role-only and verifies the gate after patching", () => {
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION public.mcp_create_inquiry");
    expect(migrationSql).toContain("GRANT EXECUTE ON FUNCTION public.mcp_create_inquiry");
    expect(migrationSql).toContain("0015 mcp_create_inquiry verified gate missing after patch");
    expect(migrationSql).toContain("0015 mcp_create_inquiry grant verification failed");
  });
});
