// db/client.ts — Postgres connection layer
//
// Uses postgres-js (TCP, port 5432/6543) — works on:
//   • Node.js (Vercel serverless functions)
//   • Long-running Node servers
//
// We previously used the Neon HTTP driver, but it couldn't
// reliably reach Supabase's connection pooler
// (aws-0-ap-northeast-2.pooler.supabase.com:6543). The
// postgres-js driver uses plain TCP, which is fully compatible
// with Supabase's pooler and works on every Vercel region.
//
// The HTTP/2 driver is faster on true Neon endpoints; for
// Supabase, postgres-js is the right call.

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let _sql: ReturnType<typeof postgres> | null = null;
let _db:  PostgresJsDatabase<typeof schema> | null = null;
let _initErr: Error | null = null;

function init() {
  if (_db || _initErr) return;
  const url = process.env.DATABASE_URL;
  if (!url) {
    _initErr = new Error(
      "DATABASE_URL is not set. Add it to .env or your environment. " +
      "For Supabase, use the Transaction pooler URL from " +
      "Project Settings → Database → Connection string."
    );
    return;
  }
  try {
    _sql = postgres(url, { max: 5, prepare: false });
    _db  = drizzle(_sql, { schema });
  } catch (err: any) {
    _initErr = err;
  }
}

/** Returns the Drizzle client or throws if DATABASE_URL is missing. */
export function getDb(): PostgresJsDatabase<typeof schema> {
  init();
  if (_initErr) throw _initErr;
  if (!_db) throw new Error("[db] Drizzle client not initialised");
  return _db;
}

/** Returns the underlying postgres-js client for advanced queries. */
export function getSql(): ReturnType<typeof postgres> {
  init();
  if (_initErr) throw _initErr;
  if (!_sql) throw new Error("[db] postgres-js client not initialised");
  return _sql;
}

export type Db = ReturnType<typeof getDb>;
export { schema };

// Re-export the atomic transaction helper for one-line imports.
export { dbAtomic, pingDb } from "./transaction";
