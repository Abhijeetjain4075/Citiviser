import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0013_mcp_production_hardening.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0013_mcp_production_hardening"
);

describe("MCP production schema hardening migration", () => {
  it("is registered in the journal after migration 0012", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0013_mcp_production_hardening",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 12,
      tag: "0012_mcp_rate_limit_and_actions",
    });
    expect(journal.entries[index]).toMatchObject({
      idx: 13,
      when: 1796500000000,
    });
    expect(migration).toBeDefined();
  });

  it("casts production text money columns before numeric math", () => {
    expect(migrationSql).toContain(
      "v_quote := btrim(v_lead.host_quote_amount::text)::numeric",
    );
    expect(migrationSql).toContain(
      "v_advance := btrim(COALESCE(v_booking.advance_amount::text, '0'))::numeric",
    );
    expect(migrationSql).toContain("round(v_quote, 2)::numeric(12,2)");
    expect(migrationSql).toContain("round(v_advance * 0.50, 0)::numeric(12,2)");
  });

  it("requires a published, verified listing for a new inquiry", () => {
    expect(migrationSql).toContain("v_venue.verified IS NOT TRUE");
    expect(migrationSql).toContain("v_venue.status <> 'published'");
  });

  it("keeps corrected functions SECURITY INVOKER with empty search_path", () => {
    for (const name of [
      "mcp_create_inquiry",
      "mcp_submit_utr",
      "mcp_cancel_booking",
    ]) {
      expect(migrationSql).toMatch(
        new RegExp(
          `CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?SECURITY INVOKER\\s+SET search_path = ''`,
        ),
      );
    }
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("GRANT EXECUTE ON FUNCTION %s TO service_role");
  });
});
