import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0007_revoke_unsafe_client_grants.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as {
  entries: Array<{ idx: number; tag: string; when: number }>;
};

describe("0007 direct Data API grant hardening migration", () => {
  it("revokes table and column grants from PUBLIC, anon and authenticated on users and venues", () => {
    expect(migrationSql).toContain("public.users'::regclass");
    expect(migrationSql).toContain("public.venues'::regclass");
    expect(migrationSql).toMatch(/REVOKE ALL \(%s\) ON TABLE %s FROM PUBLIC, anon, authenticated/);
    expect(migrationSql).toMatch(/REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated/);
  });

  it("keeps restrictive deny policies as an independent defense layer", () => {
    expect(migrationSql).toContain("users_deny_direct_data_api");
    expect(migrationSql).toContain("venues_deny_direct_data_api");
    expect(migrationSql).toContain("AS RESTRICTIVE");
    expect(migrationSql).toContain("USING (false)");
    expect(migrationSql).toContain("WITH CHECK (false)");
  });

  it("fails closed when sensitive columns or table privileges remain", () => {
    for (const column of ["role", "is_admin", "is_host", "kyc_doc_url", "supabase_uid"]) {
      expect(migrationSql).toContain(`'${column}'`);
    }
    for (const column of ["owner_email", "owner_phone", "host_upi_id", "owner_uid"]) {
      expect(migrationSql).toContain(`'${column}'`);
    }
    expect(migrationSql).toContain("has_table_privilege");
    expect(migrationSql).toContain("has_column_privilege");
    expect(migrationSql).toContain("RAISE EXCEPTION");
  });

  it("is registered immediately after migration 0006", () => {
    const migrationIndex = journal.entries.findIndex(
      (entry) => entry.tag === "0007_revoke_unsafe_client_grants",
    );
    expect(migrationIndex).toBe(7);
    expect(journal.entries[migrationIndex - 1]).toMatchObject({
      idx: 6,
      tag: "0006_rls_performance_and_explicit_denies",
    });
    expect(journal.entries[migrationIndex]).toMatchObject({
      idx: 7,
      tag: "0007_revoke_unsafe_client_grants",
      when: 1793292000000,
    });
  });
});
