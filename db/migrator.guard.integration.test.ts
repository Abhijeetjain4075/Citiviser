// Failure-path tests for the migration runner. They need a disposable
// PostgreSQL (CI provides one; local runs need DATABASE_URL).
//
//   • a migration whose journal `when` is older than the newest applied row
//     must fail loudly instead of being skipped silently
//   • a failing statement inside a transactional migration must roll back the
//     whole file and leave the ledger untouched
//
// The suite creates its own throwaway database so it can manipulate
// drizzle.__drizzle_migrations without touching the database other tests use.

import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations, loadMigrations } from "./migrator";

const enabled = Boolean(process.env.DATABASE_URL);
const drillName = `migrator_guard_${process.pid}_${Date.now()}`;

let admin: ReturnType<typeof postgres> | null = null;
let sql: ReturnType<typeof postgres> | null = null;

function drillUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = `/${database}`;
  url.searchParams.set("sslmode", url.searchParams.get("sslmode") ?? "prefer");
  return url.toString();
}

function buildFolder(entries: Array<{ tag: string; when: number; sql: string }>): string {
  const dir = mkdtempSync(join(tmpdir(), "migrator-guard-"));
  mkdirSync(join(dir, "meta"));
  writeFileSync(
    join(dir, "meta", "_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: entries.map((entry, idx) => ({ idx, version: "7", ...entry, breakpoints: true })),
    }),
  );
  for (const entry of entries) writeFileSync(join(dir, `${entry.tag}.sql`), entry.sql);
  return dir;
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

describe.skipIf(!enabled)("migration runner failure paths", () => {
  const folders: string[] = [];

  beforeAll(async () => {
    const base = process.env.DATABASE_URL!;
    admin = postgres(base, { max: 1, prepare: false });
    await admin.unsafe(`CREATE DATABASE ${drillName}`);
    sql = postgres(drillUrl(base, drillName), { max: 1, prepare: false });
    await sql.unsafe(`CREATE SCHEMA IF NOT EXISTS drizzle`);
    await sql.unsafe(`
      CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
        id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint
      )`);
  }, 30_000);

  afterAll(async () => {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
    await sql?.end();
    if (admin) {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${drillName} WITH (FORCE)`);
      await admin.end();
    }
  }, 30_000);

  it("refuses to skip a pending migration with an older journal timestamp", async () => {
    await sql!.unsafe(`TRUNCATE drizzle.__drizzle_migrations`);
    const applied = "CREATE TABLE IF NOT EXISTS public.guard_probe_a (id int)";
    await sql!`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${sha(applied)}, 2000)`;

    const folder = buildFolder([
      { tag: "0001_stranded", when: 1000, sql: "CREATE TABLE public.guard_probe_b (id int)" },
    ]);
    folders.push(folder);

    await expect(applyMigrations(sql!, loadMigrations(folder))).rejects.toThrow(/silently skipped/);

    const [{ exists }] = (await sql!`
      SELECT to_regclass('public.guard_probe_b') IS NOT NULL AS exists
    `) as unknown as Array<{ exists: boolean }>;
    expect(exists).toBe(false);
  });

  it("rolls back a transactional migration that fails midway", async () => {
    await sql!.unsafe(`TRUNCATE drizzle.__drizzle_migrations`);
    const folder = buildFolder([
      {
        tag: "0001_broken",
        when: 3000,
        sql: [
          "CREATE TABLE public.guard_probe_c (id int);",
          "CREATE TABLE public.guard_probe_c (id int);",
        ].join("\n--> statement-breakpoint\n"),
      },
    ]);
    folders.push(folder);

    await expect(applyMigrations(sql!, loadMigrations(folder))).rejects.toThrow();

    const [{ exists }] = (await sql!`
      SELECT to_regclass('public.guard_probe_c') IS NOT NULL AS exists
    `) as unknown as Array<{ exists: boolean }>;
    expect(exists).toBe(false);
    const [{ count }] = (await sql!`
      SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations
    `) as unknown as Array<{ count: number }>;
    expect(count).toBe(0);
  });
});
