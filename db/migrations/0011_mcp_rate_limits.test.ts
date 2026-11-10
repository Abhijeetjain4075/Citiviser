import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0011_mcp_rate_limits.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("0011 server-only atomic MCP rate limits", () => {
  it("uses two PostgreSQL-backed buckets and validates SHA-256 digests", () => {
    expect(migrationSql).toContain("public.consume_citiviser_mcp_rate_limit");
    expect(migrationSql).toContain("'mcp:v1:user:' || p_user_key_hash");
    expect(migrationSql).toContain("'mcp:v1:client:' || p_client_key_hash");
    expect(migrationSql).toContain("p_user_key_hash !~ '^[0-9a-f]{64}$'");
    expect(migrationSql).toContain("p_client_key_hash !~ '^[0-9a-f]{64}$'");
    expect(migrationSql).toContain("ON CONFLICT (key) DO UPDATE");
    expect(migrationSql).toContain("mcp:v1:cleanup");
    expect(migrationSql).toContain("pg_try_advisory_xact_lock");
    expect(migrationSql).toMatch(/Contending requests skip\s+--\s+cleanup immediately/);
    expect(migrationSql).toContain("DELETE FROM public.rate_limits");
    expect(migrationSql).toContain("interval '24 hours'");
    expect(migrationSql).toContain("rate_limits_mcp_expiry_idx");
    expect(migrationSql).toContain("current_window.count < p_user_limit + 1");
    expect(migrationSql).toContain("current_window.count < p_client_limit + 1");
  });

  it("is invoker-only and grants the RPC only to service_role", () => {
    expect(migrationSql).toContain("SECURITY INVOKER");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("TO service_role");
    expect(migrationSql).not.toMatch(/SECURITY DEFINER/i);
    expect(migrationSql).toContain("service_role must bypass RLS");
    expect(migrationSql).toContain("has_table_privilege('service_role', 'public.rate_limits', 'DELETE') IS FALSE");
  });

  it("registers after the PostgREST privilege lockdown", () => {
    const idx = journal.entries.findIndex(
      (entry) => entry.tag === "0011_mcp_rate_limits",
    );
    expect(idx).toBe(11);
    expect(journal.entries[idx]).toMatchObject({
      idx: 11,
      tag: "0011_mcp_rate_limits",
      when: 1793779370786,
    });
    expect(journal.entries[idx - 1]).toMatchObject({
      idx: 10,
      tag: "0010_revoke_unneeded_postgrest_privileges",
    });
  });
});
