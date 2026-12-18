import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0012_mcp_rate_limit_and_actions.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0012_mcp_rate_limit_and_actions"
);

const signatures = [
  "public.consume_citiviser_mcp_rate_limit(text,text,integer,integer,integer)",
  "public.mcp_create_inquiry(text,text,text,text,text,text,integer,text,text)",
  "public.mcp_submit_quote(text,text,text,numeric,text,text)",
  "public.mcp_submit_utr(text,text,text,text,text)",
  "public.mcp_cancel_booking(text,text,text,text)",
  "public.mcp_confirm_booking(text,text,text)",
  "public.mcp_reject_utr(text,text,text,text)",
  "public.mcp_save_preferences(text,text,jsonb)",
];

describe("MCP rate limit and guest/host actions migration", () => {
  it("is registered in the journal after migration 0011", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0012_mcp_rate_limit_and_actions",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 11,
      tag: "0011_public_directory_index",
    });
    expect(journal.entries[index]).toMatchObject({
      idx: 12,
      when: 1796400000000,
    });
    expect(migration).toBeDefined();
  });

  it("defines every server-only function as SECURITY INVOKER with empty search_path", () => {
    for (const name of [
      "consume_citiviser_mcp_rate_limit",
      "mcp_create_inquiry",
      "mcp_submit_quote",
      "mcp_submit_utr",
      "mcp_cancel_booking",
      "mcp_confirm_booking",
      "mcp_reject_utr",
      "mcp_save_preferences",
    ]) {
      expect(migrationSql).toMatch(
        new RegExp(
          `CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?SECURITY INVOKER\\s+SET search_path = ''`,
        ),
      );
    }
  });

  it("revokes PUBLIC, anon and authenticated execution and grants service_role", () => {
    expect(migrationSql).toMatch(
      /REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated/,
    );
    expect(migrationSql).toMatch(
      /GRANT EXECUTE ON FUNCTION %s TO service_role/,
    );
    expect(migrationSql).toContain("0012 verification failed: service_role cannot execute");
    expect(migrationSql).toContain("0012 verification failed: browser role can execute");
    expect(migrationSql).toContain("must be SECURITY INVOKER");
  });

  it("preserves the exact function signatures granted and verified", () => {
    for (const signature of signatures) {
      expect(migrationSql).toContain(`'${signature}'`);
    }
  });

  it("uses venue-first locks and atomic audit rows", () => {
    expect(migrationSql).toMatch(
      /SELECT \* INTO v_venue\s+FROM public\.venues\s+WHERE id = v_venue_id\s+FOR UPDATE;\s+IF NOT FOUND THEN\s+RETURN jsonb_build_object\('ok', false, 'error', 'Venue not found\.'\);/,
    );
    expect(migrationSql).toContain("INSERT INTO public.audit_log");
    expect(migrationSql).toContain("INSERT INTO public.notifications");
  });

  it("keeps UTR replay protection and the active booking conflict check", () => {
    expect(migrationSql).toContain("IF EXISTS (SELECT 1 FROM public.utr_ledger WHERE utr = v_utr)");
    expect(migrationSql).toContain(
      "AND b.status IN ('slot_locked'::public.booking_status, 'utr_submitted'::public.booking_status, 'confirmed'::public.booking_status)",
    );
    expect(migrationSql).toContain("INSERT INTO public.utr_ledger");
  });
});
