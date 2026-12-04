import { readMigrationFiles } from "drizzle-orm/migrator";
import { describe, expect, it } from "vitest";
import { NON_TRANSACTIONAL_DIRECTIVE, loadMigrations } from "./migrator";

const FOLDER = new URL(".", import.meta.url).pathname.replace(/\/$/, "") + "/migrations";

const ours = loadMigrations(FOLDER);
const drizzle = readMigrationFiles({ migrationsFolder: FOLDER });

describe("migration runner", () => {
  it("keeps drizzle-orm's bookkeeping contract", () => {
    // Existing databases carry rows written by drizzle-orm's runner. If either
    // the hash or the journal timestamp drifts, every migration would look
    // unapplied and replay against a live database.
    expect(ours.map((m) => m.tag)).toHaveLength(drizzle.length);
    ours.forEach((migration, index) => {
      expect(migration.hash).toBe(drizzle[index].hash);
      expect(migration.when).toBe(drizzle[index].folderMillis);
    });
  });

  it("splits statement chunks exactly as drizzle-orm does", () => {
    ours.forEach((migration, index) => {
      const drizzleChunks = drizzle[index].sql
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk.length > 0);
      expect(migration.statements).toEqual(drizzleChunks);
    });
  });

  it("applies every other migration transactionally by default", () => {
    expect(ours.filter((m) => !m.nonTransactional)).toHaveLength(ours.length - 1);
    expect(ours.map((m) => m.tag)).toContain("0011_public_directory_index");
  });

  it("documents the opt-out directive in the runner", () => {
    expect(NON_TRANSACTIONAL_DIRECTIVE).toBe("-- migrate:non-transactional");
  });
});
