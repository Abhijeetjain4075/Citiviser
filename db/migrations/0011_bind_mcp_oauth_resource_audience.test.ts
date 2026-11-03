import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0011_bind_mcp_oauth_resource_audience.sql", import.meta.url),
  "utf8",
);
const indexSource = readFileSync(
  new URL("../../supabase/functions/mcp/index.ts", import.meta.url),
  "utf8",
);
const domainSource = readFileSync(
  new URL("../../supabase/functions/mcp/domain.ts", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("0011 resource-bound MCP OAuth audience", () => {
  it("adds the exact MCP resource audience while preserving Supabase's original audience", () => {
    expect(migrationSql).toContain(
      "https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp",
    );
    expect(migrationSql).toContain("jsonb_build_array(");
    expect(migrationSql).toContain("original_audience #>> '{}'");
    expect(migrationSql).toContain("jsonb_array_elements_text");
    expect(migrationSql).toContain("client_id");
    expect(migrationSql).toContain("COALESCE(event ->> 'authentication_method', '') NOT IN ('oauth', 'token_refresh')");
  });

  it("leaves browser sessions without OAuth client_id unchanged", () => {
    expect(migrationSql).toContain("IF client_id IS NULL THEN");
    expect(migrationSql).toContain("('oauth', 'token_refresh')");
    expect(migrationSql).toContain("RETURN pg_catalog.jsonb_build_object('claims', token_claims)");
  });

  it("keeps the hook invoker-only, private to Supabase Auth, and non-RPC", () => {
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).not.toMatch(/SECURITY DEFINER/i);
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated");
    expect(migrationSql).toContain("TO supabase_auth_admin");
  });

  it("requires the token's MCP resource audience at the Edge Function", () => {
    expect(domainSource).toMatch(
      /CITIVISER_MCP_RESOURCE_URI\s*=\s*"https:\/\/ckdcdelruphylesnmwjv\.supabase\.co\/functions\/v1\/mcp"/,
    );
    expect(indexSource).toContain("audience: CITIVISER_MCP_RESOURCE_URI");
  });

  it("registers migration 0011 immediately after PostgREST lockdown 0010", () => {
    const migrationIndex = journal.entries.findIndex(
      (entry) => entry.tag === "0011_bind_mcp_oauth_resource_audience",
    );
    expect(migrationIndex).toBe(11);
    expect(journal.entries[migrationIndex]).toMatchObject({
      idx: 11,
      tag: "0011_bind_mcp_oauth_resource_audience",
      when: 1793726100000,
    });
    expect(journal.entries[migrationIndex - 1]).toMatchObject({
      idx: 10,
      tag: "0010_revoke_unneeded_postgrest_privileges",
    });
  });
});
