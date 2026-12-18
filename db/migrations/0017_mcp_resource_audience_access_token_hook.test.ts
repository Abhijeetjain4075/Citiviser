import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0017_mcp_resource_audience_access_token_hook.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);

describe("MCP resource audience Custom Access Token Hook migration", () => {
  it("is registered after migration 0016 and loaded by the migrator", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0017_mcp_resource_audience_access_token_hook",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 16,
      tag: "0016_mcp_inquiry_verified_owner_gate",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 17 });
    expect(
      migrations.some((entry) => entry.tag === "0017_mcp_resource_audience_access_token_hook"),
    ).toBe(true);
  });

  it("binds only an enabled exact OAuth client to the MCP resource audience", () => {
    expect(migrationSql).toContain("claims ->> 'client_id'");
    expect(migrationSql).toContain("event ->> 'authentication_method'");
    expect(migrationSql).toContain("'oauth_provider/authorization_code'");
    expect(migrationSql).toContain("'token_refresh'");

    expect(migrationSql).toContain("WHERE c.client_id = v_client_id");
    expect(migrationSql).toContain("AND c.enabled IS TRUE");
    expect(migrationSql).toContain("to_jsonb('https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'::text)");
  });

  it("uses an invoker hook with an empty search path and no browser/service access", () => {
    expect(migrationSql).toContain("SECURITY INVOKER");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated, service_role");
    expect(migrationSql).toContain("TO supabase_auth_admin");
  });

  it("creates a constrained, empty-by-default OAuth client allowlist", () => {
    expect(migrationSql).toContain("citiviser_mcp_oauth_resource_clients");
    expect(migrationSql).toContain("enabled boolean NOT NULL DEFAULT false");
    expect(migrationSql).toContain("client_id !~ '[[:cntrl:]]'");
    expect(migrationSql).toContain("allowlist must start empty");
  });
});
