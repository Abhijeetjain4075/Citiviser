import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadMigrations } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0014_mcp_venue_claim_requests.sql", import.meta.url),
  "utf8",
);
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };
const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) =>
  entry.tag === "0014_mcp_venue_claim_requests"
);

describe("MCP request-only venue claim migration", () => {
  it("is registered after migration 0013 and loaded by the migrator", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0014_mcp_venue_claim_requests",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 13,
      tag: "0013_mcp_numeric_auth_and_lock_order",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 14 });
    expect(migration).toBeDefined();
  });

  it("requires the canonical active claimant and an explicit legal-owner declaration", () => {
    expect(migrationSql).toContain("u.id = p_actor_uid");
    expect(migrationSql).toContain("u.supabase_uid = p_actor_uid");
    expect(migrationSql).toContain("u.deleted_at IS NULL");
    expect(migrationSql).toContain("p_authority_relationship IS DISTINCT FROM 'owner'");
    expect(migrationSql).toContain("p_declaration_accepted IS DISTINCT FROM true");
  });

  it("serializes claims on the venue and blocks active bookings, leads and pending claims", () => {
    expect(migrationSql).toContain("FROM public.venues");
    expect(migrationSql).toContain("FOR UPDATE");
    expect(migrationSql).toContain("'slot_locked', 'utr_submitted', 'confirmed'");
    expect(migrationSql).toContain("'new', 'pinged', 'quoted', 'pending_utr', 'accepted', 'paid'");
    expect(migrationSql).toContain("venue_claim_request");
    expect(migrationSql).toContain("venue_claim_review");
    expect(migrationSql).toContain("A claim request for this listing is already under review");
  });

  it("writes append-only request and audit events without transferring ownership", () => {
    expect(migrationSql).toContain("INSERT INTO public.moderation_logs");
    expect(migrationSql).toContain("INSERT INTO public.audit_log");
    expect(migrationSql).toContain("'venue.claim.requested'");
    expect(migrationSql).toContain("'ownershipTransferred', false");
    expect(migrationSql).not.toContain("UPDATE public.venues");
    expect(migrationSql).not.toContain("UPDATE public.users");
    expect(migrationSql).not.toContain("promoteHostRole");
  });

  it("keeps the RPC service-role-only with a fixed search path", () => {
    expect(migrationSql).toContain("SECURITY INVOKER");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain("REVOKE ALL ON FUNCTION public.mcp_request_venue_claim");
    expect(migrationSql).toContain("GRANT EXECUTE ON FUNCTION public.mcp_request_venue_claim");
  });
});
