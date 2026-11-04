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
  it("requires an explicitly enabled client registration bound to the exact resource", () => {
    expect(migrationSql).toContain("citiviser_mcp_oauth_client_allowlist");
    expect(migrationSql).toContain("REFERENCES auth.oauth_clients(id) ON DELETE CASCADE");
    expect(migrationSql).toContain("resource_uri = mcp_resource");
    expect(migrationSql).toContain("allowed_client.enabled IS TRUE");
    expect(migrationSql).toContain("registered_client.deleted_at IS NULL");
    expect(migrationSql).toContain("approved_redirect_uris = registered_client.redirect_uris");
    expect(migrationSql).toContain("FROM auth.oauth_authorizations AS authorization");
    expect(migrationSql).toContain("authorization.status::text = 'approved'");
    expect(migrationSql).toContain("authorization.resource = mcp_resource");
    expect(migrationSql).toContain("authorization.expires_at > pg_catalog.now()");
  });

  it("requires current user consent with identity and refresh scopes for every issuance", () => {
    expect(migrationSql).toContain("FROM auth.oauth_consents AS consent");
    expect(migrationSql).toContain("consent.user_id = user_uuid");
    expect(migrationSql).toContain("consent.client_id = client_uuid");
    expect(migrationSql).toContain("consent.revoked_at IS NULL");
    expect(migrationSql).toContain("ARRAY['openid', 'offline_access']::text[]");
    expect(migrationSql).toContain("auth_method = 'oauth'");
    expect(migrationSql).toContain("auth_method NOT IN ('oauth', 'token_refresh')");
  });

  it("fails closed for malformed/missing IDs and does not accept an arbitrary client_id", () => {
    expect(migrationSql).toContain("client_id_text !~*");
    expect(migrationSql).toContain("user_id_text !~*");
    expect(migrationSql).toContain("RETURN pg_catalog.jsonb_build_object('claims', token_claims)");
  });

  it("keeps the allowlist private and the token hook invoker-only", () => {
    expect(migrationSql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migrationSql).toContain("FORCE ROW LEVEL SECURITY");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated, service_role");
    expect(migrationSql).toContain("GRANT SELECT ON TABLE public.citiviser_mcp_oauth_client_allowlist");
    expect(migrationSql).toContain("TO supabase_auth_admin");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).not.toMatch(/SECURITY DEFINER/i);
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
