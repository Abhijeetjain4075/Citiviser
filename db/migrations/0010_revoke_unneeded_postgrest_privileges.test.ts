import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0010_revoke_unneeded_postgrest_privileges.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("0010 direct PostgREST data-plane lockdown", () => {
  it("revokes table, sequence and function access from PUBLIC and browser roles", () => {
    expect(migrationSql).toContain(
      "REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public",
    );
    expect(migrationSql).toContain(
      "REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public",
    );
    expect(migrationSql).toContain(
      "REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public",
    );
    expect(migrationSql).toMatch(/FROM PUBLIC, anon, authenticated/);
  });

  it("revokes explicit column ACLs before table-level ACLs", () => {
    const columnRevoke = migrationSql.indexOf("DO $revoke_column_acl$");
    const tableRevoke = migrationSql.indexOf(
      "REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public",
    );
    expect(columnRevoke).toBeGreaterThanOrEqual(0);
    expect(tableRevoke).toBeGreaterThan(columnRevoke);
    expect(migrationSql).toContain(
      "REVOKE ALL (%s) ON TABLE %s FROM PUBLIC, anon, authenticated",
    );
    expect(migrationSql).toContain("has_any_column_privilege");
    expect(migrationSql).toContain("c.relkind IN ('r', 'p', 'v', 'm', 'f')");
  });

  it("installs restrictive deny policies on every public base table", () => {
    expect(migrationSql).toContain(
      "CREATE POLICY %I ON %I.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)",
    );
    expect(migrationSql).toContain("ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY");
    expect(migrationSql).toContain("citiviser_deny_direct_data_api");
  });

  it("removes postgres future-object client grants and PUBLIC function execution", () => {
    expect(migrationSql).toContain(
      "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public",
    );
    expect(migrationSql).toContain(
      "REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC",
    );
    expect(migrationSql).toContain("pg_default_acl");
    expect(migrationSql).toContain("a.grantee IN ('anon'::regrole, 'authenticated'::regrole)");
    expect(migrationSql).toContain("d.defaclnamespace = 0");
  });

  it("keeps trusted server-role privileges and default grants", () => {
    for (const table of [
      "public.users",
      "public.venues",
      "public.bookings",
      "public.leads",
      "public.utr_ledger",
    ]) {
      expect(migrationSql).toContain(table);
    }
    expect(migrationSql).toContain("service_role");
    expect(migrationSql).toContain(
      "Trusted service_role default privileges were unexpectedly removed",
    );
  });

  it("does not revoke privileges outside the public schema or modify Auth settings", () => {
    expect(migrationSql).not.toMatch(/REVOKE .* IN SCHEMA auth/i);
    expect(migrationSql).not.toMatch(/ALTER ROLE|ALTER SYSTEM|DROP ROLE/i);
    expect(migrationSql).not.toMatch(/DROP TABLE|TRUNCATE TABLE|DELETE FROM/i);
  });

  it("is registered after migration 0009", () => {
    const migrationIndex = journal.entries.findIndex(
      (entry) => entry.tag === "0010_revoke_unneeded_postgrest_privileges",
    );
    expect(migrationIndex).toBe(10);
    expect(journal.entries[migrationIndex]).toMatchObject({
      idx: 10,
      tag: "0010_revoke_unneeded_postgrest_privileges",
      when: 1793726000000,
    });
    expect(journal.entries[migrationIndex - 1]).toMatchObject({
      idx: 9,
      tag: "0009_restore_relational_integrity_constraints",
    });
  });
});
