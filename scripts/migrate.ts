// scripts/migrate.ts — Apply pending Drizzle migrations
//
// Usage:
//   npm run db:migrate        # apply all pending migrations
//   npm run db:push           # dev-only: push schema directly
//   npm run db:studio         # open the Drizzle Studio browser
//   npm run db:seed           # seed the database with sample data

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add it to .env or your environment.");
    process.exit(1);
  }

  console.log("→ Connecting to Postgres...");
  const sql = postgres(url, { max: 1 });
  const db  = drizzle(sql);

  console.log("→ Applying migrations from db/migrations...");
  await migrate(db, { migrationsFolder: "./db/migrations" });

  console.log("✓ Migrations applied.");
  await sql.end();
  process.exit(0);
}

run().catch((err) => {
  console.error("✗ Migration failed:", err);
  process.exit(1);
});
