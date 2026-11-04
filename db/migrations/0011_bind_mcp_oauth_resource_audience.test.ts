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
  it("automatically binds a DCR client after exact resource authorization and user consent", () => {
    expect(migrationSql).toContain("citiviser_mcp_oauth_resource_bindings");
    expect(migrationSql).toContain("REFERENCES auth.oauth_clients(id) ON DELETE CASCADE");
    expect(migrationSql).toContain("registered_client.client_type::text = 'public'");
    expect(migrationSql).toContain("registered_client.token_endpoint_auth_method = 'none'");
    expect(migrationSql).toContain("authz.resource = mcp_resource");
    expect(migrationSql).toContain("authz.status::text = 'approved'");
    expect(migrationSql).toContain("authz.approved_at IS NOT NULL");
    expect(migrationSql).toContain("authz.expires_at > pg_catalog.now()");
    expect(migrationSql).toContain("authz.response_type::text = 'code'");
    expect(migrationSql).toContain("authz.code_challenge_method::text = 's256'");
    expect(migrationSql).toContain("NULLIF(pg_catalog.btrim(authz.code_challenge), '') IS NOT NULL");
    expect(migrationSql).toContain("authz.redirect_uri");
    expect(migrationSql).toContain("requested_scopes <@ consent_scopes");
    expect(migrationSql).toContain("ON CONFLICT (client_id) DO UPDATE");
  });

  it("re-checks user consent and unchanged client registration on refresh", () => {
    expect(migrationSql).toContain("FROM auth.oauth_consents AS consent");
    expect(migrationSql).toContain("consent.user_id = user_uuid");
    expect(migrationSql).toContain("consent.client_id = client_uuid");
    expect(migrationSql).toContain("consent.revoked_at IS NULL");
    expect(migrationSql).toContain("ARRAY['openid', 'offline_access']::text[]");
    expect(migrationSql).toContain("binding.redirect_uris_snapshot = registered_redirect_uris");
    expect(migrationSql).toContain("binding.revoked_at IS NULL");
    expect(migrationSql).toContain("auth_method = 'oauth'");
    expect(migrationSql).toContain("auth_method NOT IN ('oauth', 'token_refresh')");
  });

  it("keeps the binding table private and the token hook invoker-only", () => {
    expect(migrationSql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migrationSql).toContain("FORCE ROW LEVEL SECURITY");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated, service_role");
    expect(migrationSql).toContain("GRANT SELECT, INSERT, UPDATE");
    expect(migrationSql).toContain("TO supabase_auth_admin");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain("VOLATILE");
    expect(migrationSql).not.toMatch(/SECURITY DEFINER/i);
  });

  it("requires the exact MCP resource audience at the Edge Function", () => {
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
