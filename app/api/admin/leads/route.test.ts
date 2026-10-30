import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  checkRateLimit: vi.fn(),
  getDb: vi.fn(),
  dbAtomic: vi.fn(),
  txSelect: vi.fn(),
  txUpdate: vi.fn(),
  txInsert: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("@/db/transaction", () => ({ dbAtomic: mocks.dbAtomic }));

import { PATCH } from "./route";

const actor = { uid: "admin-123", email: "admin@example.test", isAdmin: true };
const lead = { id: "lead_abc123", status: "new", deletedAt: null };

function request(body: string, headers: Record<string, string> = {
  origin: "https://citiviser.test",
  "content-type": "application/json",
}) {
  return new Request("https://citiviser.test/api/admin/leads", {
    method: "PATCH",
    headers,
    body,
  }) as unknown as NextRequest;
}

function setupTransaction(currentLead: typeof lead | null = lead, auditFailure = false) {
  const selectChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    for: vi.fn().mockResolvedValue(currentLead ? [currentLead] : []),
  };
  const updateChain = {
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(currentLead?.status === "new" ? [{ id: lead.id }] : []),
  };
  const insertChain = {
    values: vi.fn().mockImplementation(() => {
      if (auditFailure) throw new Error("audit insert failed");
      return Promise.resolve();
    }),
  };
  const tx = {
    select: vi.fn(() => selectChain),
    update: vi.fn(() => updateChain),
    insert: vi.fn(() => insertChain),
  };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, selectChain, updateChain, insertChain };
}

describe("PATCH /api/admin/leads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue(actor);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    setupTransaction();
  });

  it("rejects unauthenticated callers", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("unauthorized"));

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));

    expect(response.status).toBe(401);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects missing and cross-origin Origin values", async () => {
    const missing = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" }), {
      "content-type": "application/json",
    }));
    const crossOrigin = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" }), {
      origin: "https://attacker.example",
      "content-type": "application/json",
    }));

    expect(missing.status).toBe(403);
    expect(crossOrigin.status).toBe(403);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects unsupported content types", async () => {
    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" }), {
      origin: "https://citiviser.test",
      "content-type": "text/plain",
    }));

    expect(response.status).toBe(415);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and overbroad lifecycle fields", async () => {
    const malformed = await PATCH(request("{bad-json"));
    const paid = await PATCH(request(JSON.stringify({ id: lead.id, status: "paid" })));
    const injected = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged", isAdmin: true })));

    expect(malformed.status).toBe(400);
    expect(paid.status).toBe(400);
    expect(injected.status).toBe(400);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("rejects requests when the rate-limit store is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));

    expect(response.status).toBe(503);
    expect(mocks.dbAtomic).not.toHaveBeenCalled();
  });

  it("atomically changes only new -> pinged and writes an audit event", async () => {
    const { tx, updateChain, insertChain } = setupTransaction(lead);

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, status: "pinged", idempotent: false });
    expect(updateChain.set).toHaveBeenCalledWith(expect.objectContaining({ status: "pinged" }));
    expect(insertChain.values).toHaveBeenCalledWith(expect.objectContaining({
      actorUid: actor.uid,
      action: "lead.whatsapp_handoff_initiated",
      targetType: "lead",
      targetId: lead.id,
      metadata: expect.objectContaining({
        fromStatus: "new",
        toStatus: "pinged",
      }),
    }));
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.insert).toHaveBeenCalledTimes(1);
  });

  it("returns idempotent success when the lead is already pinged without another audit record", async () => {
    const alreadyPinged = { ...lead, status: "pinged" };
    const { tx } = setupTransaction(alreadyPinged);

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.idempotent).toBe(true);
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("returns 409 for a lead already in a later lifecycle state", async () => {
    setupTransaction({ ...lead, status: "quoted" });

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));

    expect(response.status).toBe(409);
    expect(mocks.dbAtomic).toHaveBeenCalledTimes(1);
  });

  it("returns 404 for an unknown or deleted lead", async () => {
    setupTransaction(null);

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));

    expect(response.status).toBe(404);
  });

  it("fails the whole transition when the audit insert fails", async () => {
    setupTransaction(lead, true);

    const response = await PATCH(request(JSON.stringify({ id: lead.id, status: "pinged" })));

    expect(response.status).toBe(503);
  });
});
