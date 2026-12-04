// scripts/migrate.ts — Apply pending migrations
//
// Usage:
//   npm run db:migrate        # apply all pending migrations
//   npm run db:push           # dev-only: push schema directly
//   npm run db:studio         # open the Drizzle Studio browser
//   npm run db:seed           # seed the database with sample data
//
// The engine lives in db/migrator.ts: it keeps drizzle-orm's
// `drizzle.__drizzle_migrations` bookkeeping but runs each migration in its own
// transaction, except files marked `-- migrate:non-transactional`, whose
// statements run on an autocommit connection so `CREATE INDEX CONCURRENTLY`
// is genuinely concurrent (and does not block writes on a live table).

import postgres from "postgres";
import { applyMigrations, loadMigrations } from "../db/migrator";

const MIGRATIONS_FOLDER = "./db/migrations";

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add it to .env or your environment.");
    process.exit(1);
  }

  console.log("→ Connecting to Postgres...");
  // `prepare: false` matches db/pool.ts: Supabase's transaction pooler cannot
  // reuse named prepared statements across backends.
  const client = postgres(url, { max: 1, prepare: false });

  try {
    const migrations = loadMigrations(MIGRATIONS_FOLDER);
    console.log(`→ ${migrations.length} migration(s) in ${MIGRATIONS_FOLDER}`);
    const report = await applyMigrations(client, migrations, (message) => console.log(message));
    console.log(
      `✓ Migrations applied: ${report.applied.length} applied, ${report.skipped.length} already present.`,
    );
  } finally {
    await client.end();
  }
  process.exit(0);
}

run().catch((err) => {
  console.error("✗ Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
