import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0018_mcp_project_bound_oauth_resource_audience.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);

describe("MCP project-bound resource audience hook migration", () => {
  it("is registered immediately after migration 0017", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0018_mcp_project_bound_oauth_resource_audience",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 17,
      tag: "0017_mcp_resource_audience_access_token_hook",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 18 });
    expect(
      migrations.some(
        (entry) => entry.tag === "0018_mcp_project_bound_oauth_resource_audience",
      ),
    ).toBe(true);
  });

  it("derives the MCP audience from the signed Supabase issuer", () => {
    expect(migrationSql).toContain("v_issuer := v_claims ->> 'iss'");
    expect(migrationSql).toContain(
      "'^https://[a-z0-9-]+[.]supabase[.]co/auth/v1$'",
    );
    expect(migrationSql).toContain("'/auth/v1$'");
    expect(migrationSql).toContain("'/functions/v1/mcp'");
    expect(migrationSql).not.toContain(
      "to_jsonb('https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp'::text)",
    );
  });

  it("preserves the client-scoped OAuth and refresh-only gates", () => {
    expect(migrationSql).toContain("claims ->> 'client_id'");
    expect(migrationSql).toContain("event ->> 'authentication_method'");
    expect(migrationSql).toContain("'oauth_provider/authorization_code'");
    expect(migrationSql).toContain("'token_refresh'");
    expect(migrationSql).toContain("WHERE c.client_id = v_client_id");
    expect(migrationSql).toContain("AND c.enabled IS TRUE");
    expect(migrationSql).toContain("jsonb_set(");
  });

  it("keeps the hook invoker-only with an empty search path and strict grants", () => {
    expect(migrationSql).toContain("SECURITY INVOKER");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain("FROM PUBLIC, anon, authenticated, service_role");
    expect(migrationSql).toContain("TO supabase_auth_admin");
    expect(migrationSql).toContain(
      "project-bound MCP Custom Access Token Hook verification failed",
    );
  });
});
