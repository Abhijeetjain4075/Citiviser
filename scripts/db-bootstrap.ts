// scripts/db-bootstrap.ts — prepare a plain PostgreSQL instance for migration
// replay.
//
// Usage:
//   npm run db:bootstrap      # apply db/bootstrap/supabase-surface.sql
//
// The migrations target Supabase, whose platform provides the `anon`,
// `authenticated` and `service_role` roles plus the `auth` schema. A CI
// container, a local cluster, or a restore drill has none of that, so replay
// previously failed before the first table was created. This script installs
// that surface idempotently.
//
// Safe to run against a real Supabase database: every statement is guarded, so
// it is a no-op there.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

const BOOTSTRAP_FILE = resolve(process.cwd(), "db/bootstrap/supabase-surface.sql");

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add it to .env or your environment.");
    process.exit(1);
  }

  const sql = readFileSync(BOOTSTRAP_FILE, "utf8");
  console.log(`→ Applying ${BOOTSTRAP_FILE} ...`);

  // Single connection: the bootstrap is a handful of idempotent DDL statements.
  const client = postgres(url, { max: 1, prepare: false });
  try {
    await client.unsafe(sql);
    console.log("✓ Supabase-compatible surface present.");
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error("✗ Bootstrap failed:", err);
  process.exit(1);
});
