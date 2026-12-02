// db/client.ts — Postgres connection layer
//
// Drizzle wraps the ONE shared postgres-js pool defined in db/pool.ts
// (`max: 5`, `prepare: false`, `idle_timeout: 10`). Both ordinary queries and
// explicit transactions draw from that pool — there is no second client.
//
// `prepare: false` is required by Supabase's transaction pooler (PgBouncer in
// transaction mode), which cannot reuse named prepared statements across
// backend connections. `idle_timeout: 10` closes sockets the pooler would drop
// anyway while a serverless instance stays warm.

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { getSql } from "./pool";

/** Returns the Drizzle client. Throws if DATABASE_URL is missing. */
export function getDb(): PostgresJsDatabase<typeof schema> {
  return drizzle(getSql(), { schema });
}

/** Returns the underlying shared postgres-js client for raw statements. */
export { getSql } from "./pool";

export type Db = ReturnType<typeof getDb>;
export { schema };

// Re-export the atomic transaction helper for one-line imports.
export { dbAtomic, pingDb } from "./transaction";
