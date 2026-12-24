import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbAtomic: vi.fn(),
  dispatchNotification: vi.fn(),
  auditTx: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("@/db/client", () => ({ dbAtomic: mocks.dbAtomic }));
vi.mock("@/db/repo/notifications", () => ({ dispatchNotification: mocks.dispatchNotification }));
vi.mock("@/lib/audit", () => ({ auditTx: mocks.auditTx }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { submitQuote } from "./booking";

const caller = { uid: "host-123", email: "host@example.test", emailVerified: true, role: "host", isAdmin: false, isHost: true };
const venue = {
  id: "venue-123", status: "published", ownerUid: "host-123", deletedAt: null,
};
const lead = {
  id: "lead-123", venueId: "venue-123", status: "new", guestUid: "guest-123",
  timeSlot: null,
};

function makeForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  form.set("leadId", lead.id);
  form.set("hostQuoteAmount", "50000");
  form.set("hostQuote", "Package includes hall and seating.");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

function setup(venueRow: unknown = venue, leadRow: unknown = lead) {
  const lockOrder: number[] = [];
  const rows = [[{ venueId: lead.venueId }], [venueRow], [leadRow]];
  let index = 0;
  const select = vi.fn(() => {
    const queryIndex = index++;
    const resultRows = rows[queryIndex] ?? [];
    const lock = vi.fn().mockImplementation((mode: string) => {
      expect(mode).toBe("update");
      lockOrder.push(queryIndex);
      return Promise.resolve(resultRows);
    });
    return {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn(() => queryIndex === 0 ? Promise.resolve(resultRows) : { for: lock }),
    };
  });
  const updateValues = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
  const tx = { select, update: vi.fn(() => ({ set: updateValues })) };
  mocks.dbAtomic.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  return { tx, lockOrder, updateValues };
}

describe("submitQuote approved ownership gate and lock ordering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue(caller);
    mocks.dispatchNotification.mockResolvedValue(undefined);
    mocks.auditTx.mockResolvedValue(undefined);
    mocks.revalidatePath.mockReturnValue(undefined);
  });

  it("locks venue before lead and only quotes a published venue owned by the caller", async () => {
    const { tx, lockOrder, updateValues } = setup();

    const result = await submitQuote(makeForm());

    expect(result).toEqual({ success: true });
    expect(lockOrder).toEqual([1, 2]);
    expect(tx.select).toHaveBeenCalledTimes(3);
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(updateValues).toHaveBeenCalledWith(expect.objectContaining({
      status: "quoted",
      hostQuoteAmount: "50000.00",
      quoteUnit: "event",
      readByHost: true,
    }));
    expect(mocks.auditTx).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: "lead.quote",
      target: { type: "lead", id: lead.id },
    }));
  });

  it("does not transfer an ownerless legacy venue from a quote action", async () => {
    const { tx } = setup({ ...venue, ownerUid: null, status: "published" });

    const result = await submitQuote(makeForm({ ownerPhone: "9876543210", upiId: "host@upi", coverImage: "https://res.cloudinary.com/demo/image/upload/v1/cover.jpg" }));

    expect(result).toEqual(expect.objectContaining({
      success: false,
      error: expect.stringMatching(/submit a claim request/i),
    }));
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("rejects a listing owned by a different host", async () => {
    const { tx } = setup({ ...venue, ownerUid: "another-host" });

    const result = await submitQuote(makeForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unauthorized/i);
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("returns success for a duplicate retry with identical quote terms", async () => {
    const { tx } = setup(venue, {
      ...lead,
      status: "quoted",
      hostQuoteAmount: "50000.00",
      hostQuote: "Package includes hall and seating.",
      quoteUnit: "event",
      quoteNights: null,
      quoteNightlyRate: null,
      quoteFees: "0.00",
      quoteTaxesIncluded: false,
      quoteTaxesNote: null,
      timeSlot: null,
    });

    const result = await submitQuote(makeForm());

    expect(result).toEqual({ success: true });
    expect(tx.update).not.toHaveBeenCalled();
    expect(mocks.auditTx).not.toHaveBeenCalled();
    expect(mocks.dispatchNotification).not.toHaveBeenCalled();
  });

  it("rejects a changed quote while the guest can still pay the original", async () => {
    const { tx } = setup(venue, {
      ...lead,
      status: "quoted",
      hostQuoteAmount: "50000.00",
      hostQuote: "Old terms",
      timeSlot: null,
    });

    const result = await submitQuote(makeForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already been sent/i);
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("rejects a lead whose venue pointer changes after the preview read", async () => {
    const { tx } = setup(venue, { ...lead, venueId: "another-venue" });

    const result = await submitQuote(makeForm());

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/do not match/i);
    expect(tx.update).not.toHaveBeenCalled();
  });
});
