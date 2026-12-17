import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0013_mcp_numeric_auth_and_lock_order.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0013_mcp_numeric_auth_and_lock_order"
);

describe("MCP numeric, host authorization and lock-order migration", () => {
  it("is registered after migration 0012 and is loaded by the migrator", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0013_mcp_numeric_auth_and_lock_order",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 12,
      tag: "0012_mcp_rate_limit_and_actions",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 13 });
    expect(migration).toBeDefined();
  });

  it("defines a strict, bounded parser with no dynamic search path", () => {
    expect(migrationSql).toContain("RETURNS numeric(12,2)");
    expect(migrationSql).toContain("IMMUTABLE");
    expect(migrationSql).toContain("STRICT");
    expect(migrationSql).toContain("SECURITY INVOKER");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain("10000000");
    expect(migrationSql).toContain("([.][0-9]{1,2})?");
  });

  it("patches legacy TEXT amount conversions before numeric arithmetic", () => {
    expect(migrationSql).toContain("citiviser_mcp_parse_amount(v_lead.host_quote_amount)");
    expect(migrationSql).toContain("citiviser_mcp_parse_amount(v_booking.advance_amount)");
    expect(migrationSql).toContain("round(v_advance_amount * 0.50, 0)");
    expect(migrationSql).toContain("round(v_advance_amount * 0.25, 0)");
  });

  it("adds defense-in-depth host role and verified-email checks", () => {
    expect(migrationSql).toContain("u.role::text = ''host''");
    expect(migrationSql).toContain("u.is_host IS TRUE");
    expect(migrationSql).toContain("u.email_verified IS TRUE");
  });

  it("standardizes cancellation and host booking decisions on venue -> lead -> booking", () => {
    expect(migrationSql).toContain("PERFORM 1 FROM public.venues v WHERE v.id = v_venue_id FOR UPDATE");
    expect(migrationSql).toContain("PERFORM 1 FROM public.leads l WHERE l.id = v_lead_id FOR UPDATE");
    expect(migrationSql).toContain("Booking changed during this request");
    expect(migrationSql).toContain("cancel booking revalidation anchor not found");
  });

  it("revokes client execution and grants only the Edge Function service role", () => {
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION public.citiviser_mcp_parse_amount(text) FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("GRANT EXECUTE ON FUNCTION public.citiviser_mcp_parse_amount(text) TO service_role");
  });
});
