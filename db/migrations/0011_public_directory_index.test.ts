import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadMigrations, NON_TRANSACTIONAL_DIRECTIVE } from "../migrator";

const migrationSql = readFileSync(
  new URL("./0011_public_directory_index.sql", import.meta.url),
  "utf8",
);
const schemaSource = readFileSync(new URL("../schema/venues.ts", import.meta.url), "utf8");
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

const migrations = loadMigrations(new URL(".", import.meta.url).pathname);
const migration = migrations.find((entry) => entry.tag === "0011_public_directory_index");

describe("public directory index migration", () => {
  it("builds the index CONCURRENTLY, never with a write-blocking build", () => {
    expect(migrationSql).toMatch(
      /CREATE INDEX CONCURRENTLY IF NOT EXISTS venues_public_directory_idx\s+ON public\.venues USING btree \(created_at DESC\)/,
    );
    // Prose in the header comments also says "CREATE INDEX", so assert over
    // the executable chunks: every index build must be the concurrent form.
    const indexBuilds = migration!.statements
      .map((statement) => statement.replace(/--[^\n]*/g, ""))
      .filter((statement) => /CREATE INDEX/i.test(statement));
    expect(indexBuilds).toHaveLength(1);
    expect(indexBuilds[0]).toMatch(/CREATE INDEX CONCURRENTLY/);
  });

  it("declares the index predicate exactly as the directory queries it", () => {
    expect(migrationSql).toMatch(
      /WHERE status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL/,
    );
  });

  it("is opted out of the per-file transaction by the runner directive", () => {
    expect(migrationSql).toContain(NON_TRANSACTIONAL_DIRECTIVE);
    expect(migration).toBeDefined();
    expect(migration!.nonTransactional).toBe(true);
    // Exactly two chunks: the invalid-index guard and the concurrent build,
    // each sent separately so PostgreSQL cannot wrap them in one transaction.
    expect(migration!.statements).toHaveLength(2);
    expect(migration!.statements[1]).toMatch(/^CREATE INDEX CONCURRENTLY/);
  });

  it("only the concurrent index migration is non-transactional", () => {
    const flagged = migrations.filter((entry) => entry.nonTransactional).map((entry) => entry.tag);
    expect(flagged).toEqual(["0011_public_directory_index"]);
  });

  it("drops an invalid leftover index before rebuilding", () => {
    expect(migrationSql).toMatch(/AND NOT i\.indisvalid/);
    expect(migrationSql).toMatch(/DROP INDEX public\.venues_public_directory_idx/);
  });

  it("declares the identical partial index in the Drizzle schema", () => {
    expect(schemaSource).toContain('index("venues_public_directory_idx")');
    expect(schemaSource).toContain(".on(t.createdAt.desc())");
    expect(schemaSource).toMatch(
      /\.where\(sql`\$\{t\.status\} = 'published' AND \$\{t\.deletedAt\} IS NULL AND \$\{t\.ownerUid\} IS NOT NULL`\)/,
    );
  });

  it("is registered in the journal after migration 0010", () => {
    const index = journal.entries.findIndex(
      (entry) => entry.tag === "0011_public_directory_index",
    );
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1]).toMatchObject({
      idx: 10,
      tag: "0010_revoke_unneeded_postgrest_privileges",
    });
    expect(journal.entries[index]).toMatchObject({ idx: 11, when: 1796256000000 });
  });
});
