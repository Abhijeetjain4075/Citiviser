// db/migrator.ts — the migration runner's engine.
//
// Why this exists instead of drizzle-orm's `migrate()`: that helper executes
// every pending migration inside ONE transaction (see
// drizzle-orm/pg-core/dialect.js `migrate`), so a `CREATE INDEX CONCURRENTLY`
// — which PostgreSQL refuses inside a transaction block — can never be part of
// a migration. This module keeps Drizzle's bookkeeping byte-for-byte
// compatible (`drizzle.__drizzle_migrations`, SHA-256 of the file, `created_at`
// = the journal's `when`) while giving each migration its own execution mode:
//
//   • default            — one transaction per migration file
//   • `-- migrate:non-transactional` — each `--> statement-breakpoint` chunk on
//                                       its own autocommit round trip, so
//                                       CONCURRENTLY statements really are
//                                       concurrent
//
// Existing databases were migrated by drizzle-orm's runner, so the hash and the
// `created_at`-based skip rule MUST stay identical. `db/migrator.test.ts`
// asserts both against `readMigrationFiles()` and fails if they drift.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "postgres";

/**
 * Opt a migration out of the per-file transaction. Every statement in such a
 * file must be separated by `--> statement-breakpoint`: PostgreSQL wraps
 * multiple statements sent in one query in an implicit transaction, which would
 * put CONCURRENTLY straight back inside a transaction block.
 */
export const NON_TRANSACTIONAL_DIRECTIVE = "-- migrate:non-transactional";

const STATEMENT_BREAKPOINT = "--> statement-breakpoint";

const MIGRATIONS_SCHEMA = "drizzle";
const MIGRATIONS_TABLE = "__drizzle_migrations";

export interface MigrationFile {
  tag: string;
  /** Journal `when`, used as `created_at` exactly like drizzle-orm does. */
  when: number;
  /** SHA-256 of the file contents, identical to drizzle-orm's hash. */
  hash: string;
  statements: string[];
  nonTransactional: boolean;
}

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}

export interface MigrationReport {
  applied: string[];
  skipped: string[];
}

/** Read the journal and every migration file, in journal order. */
export function loadMigrations(folder: string): MigrationFile[] {
  const journal = JSON.parse(
    readFileSync(join(folder, "meta", "_journal.json"), "utf8"),
  ) as { entries: JournalEntry[] };

  return [...journal.entries]
    .sort((a, b) => a.idx - b.idx)
    .map((entry) => {
      const source = readFileSync(join(folder, `${entry.tag}.sql`), "utf8");
      return {
        tag: entry.tag,
        when: entry.when,
        hash: createHash("sha256").update(source).digest("hex"),
        statements: source
          .split(STATEMENT_BREAKPOINT)
          .map((statement) => statement.trim())
          .filter((statement) => statement.length > 0),
        nonTransactional: source.includes(NON_TRANSACTIONAL_DIRECTIVE),
      };
    });
}

async function ensureBookkeeping(client: Sql): Promise<void> {
  await client.unsafe(`CREATE SCHEMA IF NOT EXISTS ${MIGRATIONS_SCHEMA}`);
  await client.unsafe(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `);
}

/**
 * Apply every migration newer than the last recorded one.
 *
 * The skip rule matches drizzle-orm: compare the newest `created_at` against
 * each journal `when`, not a set of hashes. A database migrated by the old
 * runner therefore continues exactly where it left off, and a second run of
 * this function applies nothing.
 */
export async function applyMigrations(
  client: Sql,
  migrations: MigrationFile[],
  log: (message: string) => void = () => {},
): Promise<MigrationReport> {
  await ensureBookkeeping(client);

  const rows = (await client`
    SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1
  `) as unknown as Array<{ created_at: string | number | null }>;
  const newestApplied = rows[0]?.created_at;
  let lastApplied: number | null =
    newestApplied === null || newestApplied === undefined ? null : Number(newestApplied);

  // The skip rule below is timestamp-based, exactly like drizzle-orm. That makes
  // a late-added or re-dated migration silently invisible: its `when` is older
  // than the newest applied row, so the loop skips it and reports success.
  // Fail loudly instead when a pending file would be skipped while its hash is
  // not in the ledger. Historical databases keep working: a recorded hash is
  // proof the file already ran.
  if (lastApplied !== null) {
    const recorded = new Set(
      (
        (await client`
          SELECT hash FROM drizzle.__drizzle_migrations
        `) as unknown as Array<{ hash: string }>
      ).map((row) => row.hash),
    );
    const stranded = migrations.filter(
      (migration) => migration.when <= lastApplied! && !recorded.has(migration.hash),
    );
    if (stranded.length > 0) {
      throw new Error(
        `Migration(s) would be silently skipped: ${stranded
          .map((migration) => `${migration.tag} (when=${migration.when})`)
          .join(", ")}. ` +
          `The newest applied row has created_at=${lastApplied}. Give the new migration a later journal \`when\`.`,
      );
    }
  }

  const report: MigrationReport = { applied: [], skipped: [] };

  for (const migration of migrations) {
    if (lastApplied !== null && lastApplied >= migration.when) {
      report.skipped.push(migration.tag);
      continue;
    }

    if (migration.nonTransactional) {
      log(`→ ${migration.tag} (non-transactional, ${migration.statements.length} statement(s))`);
      for (const statement of migration.statements) {
        // No wrapping transaction: this is what lets CONCURRENTLY hold only
        // SHARE UPDATE EXCLUSIVE and keep writes flowing during the build.
        await client.unsafe(statement);
      }
    } else {
      log(`→ ${migration.tag}`);
      await client.begin(async (tx) => {
        for (const statement of migration.statements) {
          await tx.unsafe(statement);
        }
      });
    }

    await client`
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
      VALUES (${migration.hash}, ${migration.when})
    `;
    lastApplied = migration.when;
    report.applied.push(migration.tag);
  }

  return report;
}
