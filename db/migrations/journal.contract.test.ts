// Contract tests for the migration folder. These run in CI with no database.
//
// They guard the invariants the replay and the migrator depend on:
//   • journal <-> file parity (no orphan entry, no unlisted migration)
//   • unique, contiguous, strictly increasing ordering
//   • CONCURRENTLY only inside a file marked non-transactional
//   • destructive DDL only behind IF EXISTS
//
// A broken journal is otherwise silent: the migrator skips by timestamp, so a
// misplaced entry would simply never run.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FOLDER = join(process.cwd(), "db", "migrations");
const journal = JSON.parse(
  readFileSync(join(FOLDER, "meta", "_journal.json"), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

const files = readdirSync(FOLDER).filter((name) => name.endsWith(".sql"));
const tags = journal.entries.map((entry) => entry.tag);

describe("migration journal contract", () => {
  it("has one file per journal entry and no unlisted migration", () => {
    expect(new Set(tags).size).toBe(tags.length);
    expect([...tags].sort()).toEqual([...files.map((f) => f.replace(/\.sql$/, ""))].sort());
  });

  it("orders entries contiguously from zero", () => {
    const byIdx = [...journal.entries].sort((a, b) => a.idx - b.idx);
    expect(byIdx.map((entry) => entry.idx)).toEqual(byIdx.map((_, index) => index));
    expect(byIdx.map((entry) => entry.tag)).toEqual(
      [...journal.entries].sort((a, b) => a.when - b.when).map((entry) => entry.tag),
    );
  });

  it("keeps `when` strictly increasing so the skip rule cannot hide a migration", () => {
    const whens = [...journal.entries].sort((a, b) => a.idx - b.idx).map((e) => e.when);
    for (let i = 1; i < whens.length; i += 1) {
      expect(whens[i]).toBeGreaterThan(whens[i - 1]);
    }
  });

  it("marks every CONCURRENTLY migration non-transactional", () => {
    for (const file of files) {
      const source = readFileSync(join(FOLDER, file), "utf8");
      if (source.includes("CONCURRENTLY")) {
        expect(source, `${file} uses CONCURRENTLY without the directive`).toContain(
          "-- migrate:non-transactional",
        );
      }
    }
  });

  it("guards destructive DDL with IF EXISTS", () => {
    for (const file of files) {
      const source = readFileSync(join(FOLDER, file), "utf8");
      // Index drops are allowed: 0011 removes a shell index that a failed
      // CONCURRENTLY build can leave behind. Table and column drops lose rows
      // or data, so they must be guarded.
      const drops = source.match(/DROP\s+(TABLE|COLUMN)\s+(?!IF EXISTS)[^;]+/gi) ?? [];
      expect(drops, `${file} has an unguarded DROP`).toEqual([]);
      expect(source).not.toMatch(/^\s*TRUNCATE\s/im);
    }
  });
});
