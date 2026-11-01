import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  getClientIP: vi.fn(),
  generateId: vi.fn(() => "audit_lead_123"),
}));

vi.mock("@/lib/auth", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/db/client", () => ({
  getDb: mocks.getDb,
  dbAtomic: mocks.dbAtomic,
}));
vi.mock("@/lib/rateLimit", () => ({ getClientIP: mocks.getClientIP }));
vi.mock("@/lib/id", () => ({ generateId: mocks.generateId }));

import { PATCH } from "./route";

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
