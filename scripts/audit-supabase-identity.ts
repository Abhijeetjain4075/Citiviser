/**
 * Read-only identity and production-data integrity audit.
 * Emits aggregate counts only; it never prints emails, phone numbers or UIDs.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required.");
}

const sql = postgres(databaseUrl, { max: 1, prepare: false });

try {
  const query = await readFile(
    resolve(process.cwd(), "scripts/audit-supabase-identity.sql"),
    "utf8",
  );
  const rows = await sql.unsafe(query);
  const row = rows[0] as Record<string, number> | undefined;
  if (!row) throw new Error("Identity audit returned no aggregate result.");

  const blockers: string[] = [];
  if (row.duplicate_supabase_uid_groups > 0) blockers.push("duplicate Supabase UID crosswalks");
  if (row.noncanonical_supabase_uid_rows > 0) blockers.push("legacy profiles linked to non-canonical Supabase UIDs");
  if (row.auth_users_without_canonical_profile > 0) blockers.push("Auth users without canonical application profiles");
  if (row.public_tables_without_rls > 0) blockers.push("public tables without RLS");
  if (row.public_foreign_keys === 0) blockers.push("missing relational foreign keys");
  if (row.public_check_constraints === 0) blockers.push("missing database CHECK constraints");
  if (row.published_ownerless_venues > 0) blockers.push("published venues without owners");
  if (row.published_unverified_venues > 0) blockers.push("published venues without verification");
  if (row.published_articles_with_legacy_claim_patterns > 0) blockers.push("published articles with legacy verification/payment claims");
  if (row.published_payment_articles_missing_clarification > 0) blockers.push("published payment articles without direct-payment clarification");

  console.log(JSON.stringify({
    audit: "citiviser-production-integrity",
    generatedAt: new Date().toISOString(),
    readOnly: true,
    metrics: row,
    blockers,
    verdict: blockers.length === 0 ? "PASS" : "BLOCKED",
  }, null, 2));

  if (blockers.length > 0) process.exitCode = 2;
} finally {
  await sql.end({ timeout: 5 });
}
