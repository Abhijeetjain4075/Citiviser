// db/pool.ts — The single postgres-js connection pool for the process.
//
// Every caller (Drizzle queries and explicit transactions alike) shares this
// one pool. Previously db/transaction.ts opened a SECOND pool with `max: 1`,
// which meant up to 6 sockets per warm instance against the Supabase pooler
// and funnelled every booking/claim transaction through a single connection so
// concurrent writes queued behind each other. One pool, one budget.
//
// `prepare: false` is required by Supabase's transaction pooler (PgBouncer in
// transaction mode). `idle_timeout: 10` releases sockets that the pooler would
// otherwise drop while a serverless instance is warm-but-idle.

import postgres from "postgres";

const POOL_MAX = 5;

let _client: ReturnType<typeof postgres> | null = null;

function init(): ReturnType<typeof postgres> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env or your environment. " +
      "For Supabase, use the Transaction pooler URL from " +
      "Project Settings → Database → Connection string."
    );
  }
  return postgres(url, { max: POOL_MAX, prepare: false, idle_timeout: 10 });
}

/** Returns the process-wide postgres-js client, creating it on first use. */
export function getSql(): ReturnType<typeof postgres> {
  if (!_client) _client = init();
  return _client;
}
