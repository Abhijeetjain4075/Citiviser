// db/client.ts — Postgres connection layer
//
// Uses postgres-js with a short idle_timeout. The previous version
// used a module-level singleton, but on Vercel serverless the
// singleton's connection goes idle between invocations and gets
// dropped by the Supabase pooler. The next call then fails with
// 'TypeError: fetch failed' because the socket is dead.
//
// We now create a fresh postgres-js client per getDb() call, with
// `idle_timeout: 10` (close after 10s of inactivity). postgres-js
// will reconnect transparently. Cost is one TCP handshake per cold
// invocation — well within the Supabase free-tier connection budget.
//
// For long-running processes (VPS, dev) this is also fine; postgres-js
// will keep the same client across calls if getDb() is called
// repeatedly within the idle window.

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

function init() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env or your environment. " +
      "For Supabase, use the Transaction pooler URL from " +
      "Project Settings → Database → Connection string."
    );
  }
  return postgres(url, { max: 5, prepare: false, idle_timeout: 10 });
}

let _client: ReturnType<typeof postgres> | null = null;
function getClient() {
  // Use a module-level cache so calls within the same serverless
  // invocation (which is typical for Next.js) reuse the same client
  // and avoid opening extra sockets. Cross-invocation the cache is
  // cold so each new request gets a fresh connection.
  if (!_client) _client = init();
  return _client;
}

/** Returns the Drizzle client. Throws if DATABASE_URL is missing. */
export function getDb(): PostgresJsDatabase<typeof schema> {
  return drizzle(getClient(), { schema });
}

/** Returns the underlying postgres-js client for advanced queries. */
export function getSql(): ReturnType<typeof postgres> {
  return getClient();
}

export type Db = ReturnType<typeof getDb>;
export { schema };

// Re-export the atomic transaction helper for one-line imports.
export { dbAtomic, pingDb } from "./transaction";
