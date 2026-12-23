import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PgDialect } from "drizzle-orm/pg-core";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  getClientIP: vi.fn(),
  generateId: vi.fn(() => "audit_lead_123"),
}));

vi.mock("@/lib/adminAuthorization", async () => {
  const actual = await vi.importActual<typeof import("@/lib/adminAuthorization")>("@/lib/adminAuthorization");
  return {
    ...actual,
    authorizeAdmin: async ({ risk }: { risk?: string } = {}) => ({
      caller: await mocks.requireAdmin(),
      risk: risk ?? "read",
      assuranceLevel: "aal1",
      mfaEnforced: false,
    }),
  };
});
vi.mock("@/db/client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));
vi.mock("@/lib/rateLimit", () => ({ getClientIP: mocks.getClientIP }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));

import { GET, PATCH } from "./route";

const admin = { uid: "admin-123", email: "admin@example.test" };
const leadPointer = { venueId: "venue-123" };
const venue = { id: "venue-123", status: "published", ownerUid: "host-123", deletedAt: null };
const lead = { id: "lead-123", venueId: "venue-123", status: "new", deletedAt: null };

function query(rows: unknown[]) {
  // Drizzle query builders remain chainable after limit()/for() and are
  // awaitable. Resolving from limit() itself breaks the production
  // .limit(1).for("update") chain and hides regressions in row-lock queries.
  const builder: any = {};
  Object.assign(builder, {
    from: vi.fn().mockReturnValue(builder),
    where: vi.fn().mockReturnValue(builder),
    limit: vi.fn().mockReturnValue(builder),
    for: vi.fn().mockReturnValue(builder),
    then: (onfulfilled: any, onrejected: any) =>
      Promise.resolve(rows).then(onfulfilled, onrejected),
  });
  return builder;
}

function setup(options: {
  pointerRows?: unknown[];
  venueRows?: unknown[];
  leadRows?: unknown[];
  updateRows?: unknown[];
} = {}) {
  const queries = [
    query(options.pointerRows ?? [leadPointer]),
    query(options.venueRows ?? [venue]),
    query(options.leadRows ?? [lead]),
  ];
  let selectIndex = 0;
  const updateWhere = vi.fn().mockReturnValue({
    returning: vi.fn().mockResolvedValue(options.updateRows ?? [{ id: lead.id }]),
  });
  const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
  const auditValues = vi.fn().mockResolvedValue(undefined);
  const tx = {
    select: vi.fn(() => queries[selectIndex++]),
    update: vi.fn(() => ({ set: updateSet })),
    insert: vi.fn(() => ({ values: auditValues })),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (transaction: any) => Promise<unknown>) => callback(tx));
  mocks.getDb.mockReturnValue({});
  return { tx, queries, updateSet, updateWhere, auditValues };
}

function request(body: unknown, contentLength?: string) {
  const raw = JSON.stringify(body);
  return new NextRequest("https://citiviser.test/api/admin/leads", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-vercel-forwarded-for": "203.0.113.14",
      ...(contentLength ? { "content-length": contentLength } : {}),
      "user-agent": "Citiviser admin triage test",
    },
    body: raw,
  });
}

describe("GET /api/admin/leads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue(admin);
  });

  function getSetup(rows: unknown[]) {
    const builder: any = {};
    builder.from = vi.fn().mockReturnValue(builder);
    builder.where = vi.fn().mockReturnValue(builder);
    builder.orderBy = vi.fn().mockReturnValue(builder);
    builder.limit = vi.fn().mockResolvedValue(rows);
    const db = { select: vi.fn().mockReturnValue(builder) };
    mocks.getDb.mockReturnValue(db);
    return { db, builder };
  }

  it("requires an administrator before querying the database", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("forbidden"));
    const response = await GET(new NextRequest("https://citiviser.test/api/admin/leads"));
    expect(response.status).toBe(401);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns a bounded first page and a cursor when older leads remain", async () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({
      id: `lead-${String(101 - index).padStart(3, "0")}`,
      createdAt: new Date(Date.UTC(2026, 10, 2, 0, 0, 101 - index)),
      cursorCreatedAt: `2026-11-02T00:00:${String(101 - index).padStart(2, "0")}.${String(index).padStart(6, "0")}Z`,
    }));
    const state = getSetup(rows);
    const response = await GET(new NextRequest("https://citiviser.test/api/admin/leads"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.leads).toHaveLength(100);
    expect(typeof body.nextCursor).toBe("string");
    const cursor = JSON.parse(Buffer.from(body.nextCursor, "base64url").toString("utf8"));
    expect(cursor.createdAt).toMatch(/^2026-11-02T00:00:\d{2}\.\d{6}Z$/);
    expect(body.leads[0]).not.toHaveProperty("cursorCreatedAt");
    expect(state.builder.limit).toHaveBeenCalledWith(101);
    expect(response.headers.get("cache-control")).toContain("private, no-store");
  });

  it("returns a null cursor when the queue is exhausted", async () => {
    getSetup([{ id: "lead-1", createdAt: new Date("2026-11-01T00:00:00.000Z") }]);
    const response = await GET(new NextRequest("https://citiviser.test/api/admin/leads"));
    const body = await response.json();
    expect(body.leads).toHaveLength(1);
    expect(body.nextCursor).toBeNull();
  });

  it("uses a stable created_at plus id keyset predicate for older pages", async () => {
    const cursor = { createdAt: "2026-11-01T12:00:00.123456Z", id: "lead-100" };
    const encoded = Buffer.from(JSON.stringify(cursor)).toString("base64url");
    const state = getSetup([]);
    const url = `https://citiviser.test/api/admin/leads?cursor=${encoded}`;

    const response = await GET(new NextRequest(url));

    expect(response.status).toBe(200);
    const query = new PgDialect().sqlToQuery(state.builder.where.mock.calls[0][0]);
    expect(query.sql).toContain('"leads"."created_at"');
    expect(query.sql).toContain('"leads"."id"');
    expect(query.params).toContain(cursor.id);
    expect(query.params).toContain(cursor.createdAt);
    expect(query.sql).toContain("::timestamptz");
    expect(state.builder.limit).toHaveBeenCalledWith(101);
  });

  it("rejects cursors that have lost PostgreSQL microsecond precision", async () => {
    const encoded = Buffer.from(JSON.stringify({
      createdAt: "2026-11-01T12:00:00.123Z",
      id: "lead-100",
    })).toString("base64url");
    const response = await GET(new NextRequest(`https://citiviser.test/api/admin/leads?cursor=${encoded}`));
    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects malformed pagination cursors before database access", async () => {
    const response = await GET(new NextRequest("https://citiviser.test/api/admin/leads?cursor=not-a-valid-cursor"));
    expect(response.status).toBe(400);
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/admin/leads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue(admin);
    mocks.getClientIP.mockReturnValue("203.0.113.14");
    mocks.generateId.mockReturnValue("audit_lead_123");
  });

  it("models a fluent, awaitable Drizzle query builder", async () => {
    const rows = [lead];
    const builder = query(rows);

    expect(builder.from("leads")).toBe(builder);
    expect(builder.where({ id: lead.id })).toBe(builder);
    expect(builder.limit(1)).toBe(builder);
    expect(builder.for("update")).toBe(builder);
    await expect(builder).resolves.toEqual(rows);
  });

  it("requires an administrator before any database access", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("forbidden"));

    const response = await PATCH(request({ id: "lead-123", status: "pinged", confirmedSent: true }));

    expect(response.status).toBe(401);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects a cross-origin call before authentication or any write (CSRF)", async () => {
    const raw = JSON.stringify({ id: "lead-123", status: "pinged", confirmedSent: true });
    const response = await PATCH(new NextRequest("https://citiviser.test/api/admin/leads", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        origin: "https://evil.example",
      },
      body: raw,
    }));

    expect(response.status).toBe(403);
    expect(mocks.requireAdmin).not.toHaveBeenCalled();
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("requires an explicit sent-message confirmation", async () => {
    const response = await PATCH(request({ id: "lead-123", status: "pinged" }));

    expect(response.status).toBe(400);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects an oversized body before the transaction", async () => {
    const response = await PATCH(request({
      id: "lead-123",
      status: "pinged",
      confirmedSent: true,
      extra: "x".repeat(5000),
    }));

    expect(response.status).toBe(413);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("locks venue before lead, advances only new to pinged, and audits the admin action", async () => {
    const state = setup();

    const response = await PATCH(request({ id: "lead-123", status: "pinged", confirmedSent: true }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, status: "pinged" });
    expect(state.tx.select).toHaveBeenCalledTimes(3);
    expect(state.queries[1].for).toHaveBeenCalledWith("update");
    expect(state.queries[2].for).toHaveBeenCalledWith("update");
    expect(state.updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "pinged" }));
    expect(state.auditValues).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: "admin-123",
      actorEmail: "admin@example.test",
      action: "lead.admin.whatsapp_marked_sent",
      targetType: "lead",
      targetId: "lead-123",
      metadata: expect.objectContaining({
        venueId: "venue-123",
        previousStatus: "new",
        resultingStatus: "pinged",
        confirmation: "admin_confirmed_whatsapp_message_sent",
      }),
    }));
  });

  it("blocks status changes for ownerless or unpublished venues", async () => {
    setup({ venueRows: [{ ...venue, ownerUid: null }] });

    const response = await PATCH(request({ id: "lead-123", status: "pinged", confirmedSent: true }));

    expect(response.status).toBe(409);
  });

  it("blocks any transition other than new to pinged", async () => {
    setup({ leadRows: [{ ...lead, status: "quoted" }] });

    const response = await PATCH(request({ id: "lead-123", status: "pinged", confirmedSent: true }));

    expect(response.status).toBe(409);
  });

  it("does not write an audit record if the guarded update returned no row", async () => {
    const state = setup({ updateRows: [] });

    const response = await PATCH(request({ id: "lead-123", status: "pinged", confirmedSent: true }));

    expect(response.status).toBe(409);
    expect(state.auditValues).not.toHaveBeenCalled();
  });
});
