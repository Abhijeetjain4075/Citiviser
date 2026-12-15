import { describe, expect, it } from "vitest";
import {
  parseDatabaseUrl,
  assertProductionSource,
  assertIsolatedRestore,
  requireApproval,
  requireBackupEvidence,
  rollbackFor,
  redactConnection,
} from "../scripts/r03a/policy.mjs";

const PROD = "postgresql://postgres:secret@db.ckdcdelruphylesnmwjv.supabase.co:5432/postgres?sslmode=require";
const POOLER = "postgresql://postgres.ckdcdelruphylesnmwjv:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require";
const TRANSACTION_POOLER = "postgresql://postgres.ckdcdelruphylesnmwjv:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require";
const LOCAL = "postgresql://postgres:secret@127.0.0.1:5432/citiviser_r03a_rehearsal?sslmode=require";

describe("R03A fail-closed policy", () => {
  it("accepts only the approved production project source", () => {
    expect(assertProductionSource(parseDatabaseUrl(PROD)).isProduction).toBe(true);
    expect(assertProductionSource(parseDatabaseUrl(POOLER)).isProduction).toBe(true);
    expect(() => assertProductionSource(parseDatabaseUrl(TRANSACTION_POOLER))).toThrow(/6543/);
    expect(() => assertProductionSource(parseDatabaseUrl(LOCAL))).toThrow(/does not identify/);
  });

  it("rejects HTTP/insecure or malformed database URLs", () => {
    expect(() => parseDatabaseUrl("https://example.test")).toThrow(/postgres/);
    expect(() => parseDatabaseUrl("postgresql://postgres:secret@db.ckdcdelruphylesnmwjv.supabase.co:5432/postgres?sslmode=disable")).toThrow(/sslmode/);
    expect(() => parseDatabaseUrl("" )).toThrow(/missing/);
  });

  it("restricts restore targets to local citiviser_r03a_* databases", () => {
    expect(assertIsolatedRestore(parseDatabaseUrl(LOCAL)).database).toBe("citiviser_r03a_rehearsal");
    expect(() => assertIsolatedRestore(parseDatabaseUrl(PROD))).toThrow(/production/);
    expect(() => assertIsolatedRestore(parseDatabaseUrl(LOCAL.replace("citiviser_r03a_", "postgres_")))).toThrow(/citiviser_r03a_/);
  });

  it("redacts passwords from logged connection metadata", () => {
    const redacted = redactConnection(parseDatabaseUrl(PROD));
    expect(JSON.stringify(redacted)).not.toContain("secret");
    expect((redacted as Record<string, unknown>).password).toBeUndefined();
  });

  it("refuses execution without an exact approval token", () => {
    expect(() => requireApproval({}, "preflight")).toThrow(/Refusing preflight/);
    expect(() => requireApproval({ CITIVISER_R03_PREFLIGHT_APPROVAL: "yes" }, "preflight")).toThrow(/Refusing preflight/);
    expect(() => requireApproval({ CITIVISER_R03_PREFLIGHT_APPROVAL: "R03A-PREFLIGHT-APPROVED" }, "preflight")).not.toThrow();
  });

  it("requires both backup checksum and matching restore evidence", () => {
    const sha = "a".repeat(64);
    const files: Record<string, string> = {
      "/tmp/evidence.json": JSON.stringify({ restoreVerified: true, dumpSha256: sha }),
    };
    const read = (p: string) => files[p];
    expect(() => requireBackupEvidence({}, () => false, read)).toThrow(/SHA-256/);
    expect(() => requireBackupEvidence({ CITIVISER_R03_BACKUP_SHA256: sha, CITIVISER_R03_RESTORE_EVIDENCE: "/tmp/missing.json" }, () => false, read)).toThrow(/missing/);
    expect(() => requireBackupEvidence({ CITIVISER_R03_BACKUP_SHA256: "b".repeat(64), CITIVISER_R03_RESTORE_EVIDENCE: "/tmp/evidence.json" }, (p: string) => p in files, read)).toThrow(/does not confirm/);
    expect(requireBackupEvidence({ CITIVISER_R03_BACKUP_SHA256: sha, CITIVISER_R03_RESTORE_EVIDENCE: "/tmp/evidence.json" }, (p: string) => p in files, read).dumpSha256).toBe(sha);
  });

  it("marks destructive/privilege migrations as backup-required, not SQL-reversible", () => {
    expect(rollbackFor("0007_revoke_unsafe_client_grants")).toMatchObject({ reversible: false, backupRequired: true, sqlFile: null });
    expect(rollbackFor("0010_revoke_unneeded_postgrest_privileges")).toMatchObject({ reversible: false, backupRequired: true, sqlFile: null });
    expect(rollbackFor("0008_admin_lead_queue_index")).toMatchObject({ transactional: true, reversible: true, dataLossPossible: false });
    expect(rollbackFor("0011_public_directory_index")).toMatchObject({ transactional: false, reversible: true, backupRequired: false });
    expect(() => rollbackFor("unknown")).toThrow(/Unknown migration/);
  });
});
