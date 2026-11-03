import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  new URL("./0008_admin_lead_queue_index.sql", import.meta.url),
  "utf8",
);
const schemaSource = readFileSync(new URL("../schema/leads.ts", import.meta.url), "utf8");
const journal = JSON.parse(
  readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8"),
) as { entries: Array<{ idx: number; tag: string; when: number }> };

describe("admin lead queue index", () => {
  it("creates a repeat-safe partial B-tree index in keyset order", () => {
    expect(migrationSql).toMatch(/CREATE INDEX IF NOT EXISTS leads_admin_queue_idx/);
    expect(migrationSql).toMatch(/ON public\.leads USING btree \(created_at DESC, id DESC\)/);
    expect(migrationSql).toMatch(/WHERE deleted_at IS NULL/);
  });

  it("declares the identical partial index in the Drizzle schema", () => {
    expect(schemaSource).toContain('adminQueueIdx: index("leads_admin_queue_idx")');
    expect(schemaSource).toContain(".on(t.createdAt.desc(), t.id.desc())");
    expect(schemaSource).toContain(".where(sql`${t.deletedAt} IS NULL`)");
  });

  it("registers migration 0008 immediately after client-grant migration 0007", () => {
    // Do not assume 0008 remains the final journal entry as new migrations are added.
    const migrationIndex = journal.entries.findIndex(
      (entry) => entry.tag === "0008_admin_lead_queue_index",
    );
    expect(migrationIndex).toBeGreaterThan(0);
    expect(journal.entries[migrationIndex - 1]).toMatchObject({
      idx: 7,
      tag: "0007_revoke_unsafe_client_grants",
    });
    expect(journal.entries[migrationIndex]).toMatchObject({
      idx: 8,
      tag: "0008_admin_lead_queue_index",
      when: 1793561600000,
    });
  });
});
