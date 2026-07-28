// drizzle.config.ts — Drizzle Kit migration tool config
//
// Generates / applies SQL migrations against the configured Neon
// database. Run:
//
//   npx drizzle-kit generate      # write SQL files to db/migrations/
//   npx drizzle-kit migrate       # apply them to DATABASE_URL
//   npx drizzle-kit push          # dev-only, push schema directly
//   npx drizzle-kit studio        # open a local DB browser

import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL;

if (!url) {
  // We throw at tool-run time, not at import time, so a Vercel build
  // that never uses the DB (e.g. a marketing page) doesn't fail.
  // But for the CLI tools we want a hard failure.
  if (process.env.npm_lifecycle_event || process.argv[1]?.includes("drizzle-kit")) {
    throw new Error("DATABASE_URL is not set. Add it to .env or your environment.");
  }
}

export default defineConfig({
  schema:        "./db/schema/*",
  out:           "./db/migrations",
  dialect:       "postgresql",
  dbCredentials: {
    url: url || "postgresql://localhost/placeholder",
  },
  verbose: true,
  strict:  true,
});
