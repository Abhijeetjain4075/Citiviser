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
//
// The pool size is per process, and the number that actually matters is
// instances x DB_POOL_MAX, because that product is what must fit inside the
// database's connection budget. Default 5 fits a Vercel function against a
// Supabase pooler (default 15 client connections on the free tier). Raise it
// only after raising the pooler budget, and keep the product below it — a pool
// larger than the server allows converts a queue into connection errors.

import postgres from "postgres";

const parsedMax = Number.parseInt(process.env.DB_POOL_MAX ?? "", 10);
const POOL_MAX = Number.isFinite(parsedMax) && parsedMax > 0
  ? Math.min(parsedMax, 50)
  : 5;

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
  return postgres(url, {
    max: POOL_MAX,
    prepare: false,
    idle_timeout: 10,
    // A socket that never answers must fail the request, not hold a pool slot
    // until the platform timeout. Without this, one unreachable database
    // endpoint can pin every connection in the pool and the whole instance
    // stops serving, which looks exactly like a crash to the user.
    connect_timeout: 10,
  });
}

/** Returns the process-wide postgres-js client, creating it on first use. */
export function getSql(): ReturnType<typeof postgres> {
  if (!_client) _client = init();
  return _client;
}
