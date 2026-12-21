// Migration identifier guard.
//
// Two open branches each added a migration numbered 0019 against the same
// journal position (0019_align_legacy_nullability on PR #134 and
// 0019_identity_mapping_uniqueness here). A filename clash is cheap to fix
// before merge and expensive after one side has been applied.
//
// This test fails the moment a merged tree contains a duplicate prefix, a gap
// in the sequence, or a journal entry that does not match its file. It does not
// see other branches, so the merge order decision still lives in
// docs/audit/MIGRATION_LINEAGE.md.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS = join(process.cwd(), "db", "migrations");
const JOURNAL = join(MIGRATIONS, "meta", "_journal.json");

function sqlFiles(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((name) => /^\d{4}_.*\.sql$/.test(name))
    .sort();
}

describe("migration identifiers", () => {
  const files = sqlFiles();
  const journal = JSON.parse(readFileSync(JOURNAL, "utf8")) as {
    entries: { idx: number; tag: string }[];
  };

  it("uses each numeric prefix exactly once", () => {
    const prefixes = files.map((name) => name.slice(0, 4));
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  it("has no gaps and matches the journal position and tag", () => {
    expect(journal.entries).toHaveLength(files.length);
    files.forEach((name, index) => {
      const prefix = Number(name.slice(0, 4));
      expect(prefix).toBe(index);
      expect(journal.entries[index]?.idx).toBe(index);
      expect(journal.entries[index]?.tag).toBe(name.replace(/\.sql$/, ""));
    });
  });

  it("keeps journal timestamps strictly increasing", () => {
    const whens = (JSON.parse(readFileSync(JOURNAL, "utf8")) as {
      entries: { when: number }[];
    }).entries.map((entry) => entry.when);
    for (let i = 1; i < whens.length; i++) {
      expect(whens[i]).toBeGreaterThan(whens[i - 1]);
    }
  });
});
