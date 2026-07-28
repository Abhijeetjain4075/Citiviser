// db/client.ts — Postgres connection layer
//
// Uses Neon's serverless HTTP driver. This works on:
//   • Node.js (Vercel serverless functions)
//   • Edge runtime (Vercel edge middleware)
//   • Long-running Node servers (Vercel Node functions)
//
// The HTTP driver makes a single round-trip per query and is HTTP/2
// multiplexed — the connection-pool management is handled by Neon.
//
// For transactions, we swap to the WebSocket driver on demand. See
// db/transaction.ts for the wrapper.

import { neon, neonConfig, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let _sql:     NeonQueryFunction<false, false> | null = null;
let _db:      NeonHttpDatabase<typeof schema> | null = null;
let _initErr: Error | null = null;

function init() {
  if (_db || _initErr) return;
  const url = process.env.DATABASE_URL;
  if (!url) {
    _initErr = new Error(
      "DATABASE_URL is not set. Add it to .env or your environment. " +
      "Get a free Neon Postgres URL at https://neon.tech"
    );
    return;
  }
  // For local dev without HTTPS termination on neon, set wsProxy/webSocketConstructor
  if (process.env.NODE_ENV !== "production" && !neonConfig.wsProxy) {
    // Leave defaults; works in node + edge.
  }
  _sql = neon(url);
  _db  = drizzle(_sql, { schema });
}

/** Returns the Drizzle client or throws if DATABASE_URL is missing. */
export function getDb(): NeonHttpDatabase<typeof schema> {
  init();
  if (_initErr) throw _initErr;
  if (!_db) throw new Error("[db] Drizzle client not initialised");
  return _db;
}

/** Returns the underlying Neon SQL function for advanced queries. */
export function getSql(): NeonQueryFunction<false, false> {
  init();
  if (_initErr) throw _initErr;
  if (!_sql) throw new Error("[db] Neon SQL client not initialised");
  return _sql;
}

export type Db = ReturnType<typeof getDb>;
export { schema };

// Re-export the atomic transaction helper for one-line imports.
export { dbAtomic, pingDb } from "./transaction";
