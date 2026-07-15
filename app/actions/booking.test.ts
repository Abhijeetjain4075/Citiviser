import { describe, it, expect, vi, beforeEach } from "vitest";

// ─────────────────────────────────────────────────────────────────────────
// Mock harness: a minimal, purpose-built Firestore stand-in — not a general
// emulator, just enough surface area to drive the real branching logic in
// submitUTR/confirmBooking. Each test configures exactly the documents it
// needs; anything not configured resolves as "not found," matching real
// Firestore behavior for a missing document.
// ─────────────────────────────────────────────────────────────────────────

interface MockState {
  leads: Record<string, any | null>;
  venues: Record<string, any | null>;
  utrLedger: Record<string, any | null>;
  bookings: any[];                 // documents returned by the conflict-check query
  bookingIdCounter: number;
}

function makeSnap(exists: boolean, data: any = null) {
  return { exists, data: () => data };
}

function buildMockAdminDb(state: MockState) {
  const setCalls: Array<{ collection: string; id: string; data: any }> = [];
  const updateCalls: Array<{ collection: string; id: string; data: any }> = [];

  function docRef(collection: string, id?: string) {
    const actualId = id ?? `generated_${collection}_${++state.bookingIdCounter}`;
    return { id: actualId, __collection: collection };
  }

  function collection(name: string) {
    // Query builder: any chain of .where() (with or without .limit()) yields a
    // __isQuery ref. The actual filter behavior isn't simulated — tests that
    // care about query results inject documents into state.bookings/utrLedger
    // and override tx.get for that specific case.
    const makeQuery = (): any => {
      const q: any = { __isQuery: true, __collection: name, forEach: (cb: any) => state.bookings.forEach((d) => cb({ ref: { __collection: name, id: d.id }, data: () => d })) };
      q.where = () => makeQuery();
      q.limit = () => makeQuery();
      return q;
    };
    return {
      doc: (id?: string) => docRef(name, id),
      where: () => makeQuery(),
    };
  }

  const tx = {
    get: async (ref: any) => {
      if (ref.__isQuery) {
        // Default: query results come from state.bookings, exposed as a
        // QuerySnapshot-like with forEach + docs + empty.
        return { empty: state.bookings.length === 0, docs: state.bookings, forEach: (cb: any) => state.bookings.forEach((d) => cb({ ref: { __collection: ref.__collection, id: d.id }, data: () => d })) };
      }
      const { __collection, id } = ref;
      if (__collection === "leads")     return makeSnap(id in state.leads, state.leads[id]);
      if (__collection === "venues")    return makeSnap(id in state.venues, state.venues[id]);
      if (__collection === "utrLedger") return makeSnap(id in state.utrLedger, state.utrLedger[id]);
      if (__collection === "bookings") return makeSnap(false, null); // direct booking-by-id lookups in confirmBooking
      return makeSnap(false, null);
    },
    set: (ref: any, data: any) => { setCalls.push({ collection: ref.__collection, id: ref.id, data }); },
    update: (ref: any, data: any) => { updateCalls.push({ collection: ref.__collection, id: ref.id, data }); },
  };

  const adminDb = {
    collection,
    runTransaction: async (callback: (tx: any) => Promise<any>) => callback(tx),
  };

  return { adminDb, tx, setCalls, updateCalls };
}

// ─────────────────────────────────────────────────────────────────────────
// Module mocks — must be declared before importing the module under test
// ─────────────────────────────────────────────────────────────────────────

let mockState: MockState;
let mockDb: ReturnType<typeof buildMockAdminDb>;

vi.mock("@/lib/firebaseAdmin", () => ({
  get adminDb() { return mockDb.adminDb; },
  FieldValue: { increment: (n: number) => ({ __increment: n }) },
}));

vi.mock("@/lib/notifications", () => ({
  dispatchNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const { submitUTR, confirmBooking, cancelBooking, linkAnonLeadToRealUser } = await import("./booking");

function resetState() {
  mockState = { leads: {}, venues: {}, utrLedger: {}, bookings: [], bookingIdCounter: 0 };
  mockDb = buildMockAdminDb(mockState);
}

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

const VALID_UTR = "ABCD12345678"; // 12 alphanumeric chars
const FUTURE_DATE = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days out

describe("submitUTR", () => {
  beforeEach(resetState);

  it("rejects a malformed UTR before touching the database", async () => {
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: "short", guestUid: "G1" }));
    expect(result.success).toBe(false);
  });

  it("rejects a known-fraudulent UTR pattern (e.g. all repeated digits)", async () => {
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: "111111111111", guestUid: "G1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/flagged|invalid/i);
  });

  it("rejects when the lead does not exist", async () => {
    const result = await submitUTR(fd({ leadId: "MISSING", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found|expired/i);
  });

  it("rejects when the caller's guestUid does not match the lead's owner (authorization boundary)", async () => {
    mockState.leads["L1"] = { guestUid: "REAL_OWNER", status: "quoted", hostQuoteAmount: 50000, eventDate: "2027-01-01" };
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "ATTACKER" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unauthorised|unauthorized/i);
  });

  it("rejects when the lead is not in 'quoted' status", async () => {
    mockState.leads["L1"] = { guestUid: "G1", status: "new", hostQuoteAmount: 0, eventDate: "2027-01-01" };
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(false);
  });

  it("rejects when the lead has expired", async () => {
    mockState.leads["L1"] = {
      guestUid: "G1", status: "quoted", hostQuoteAmount: 50000, eventDate: "2027-01-01",
      expiresAt: { toMillis: () => Date.now() - 1000 }, // 1 second in the past
    };
    mockState.venues["V1"] = { ownerUpiId: "host@upi", slug: "test-venue", city: "Delhi", ownerUid: "H1" };
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/expired/i);
  });

  it("rejects when the venue has no UPI ID configured", async () => {
    mockState.leads["L1"] = { guestUid: "G1", status: "quoted", hostQuoteAmount: 50000, eventDate: "2027-01-01" };
    mockState.venues["V1"] = { ownerUpiId: "", slug: "test-venue", city: "Delhi", ownerUid: "H1" };
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(false);
  });

  it("rejects when a conflicting booking already exists for the same venue/date (double-booking prevention)", async () => {
    mockState.leads["L1"] = { guestUid: "G1", status: "quoted", hostQuoteAmount: 50000, eventDate: "2027-01-01" };
    mockState.venues["V1"] = { ownerUpiId: "host@upi", slug: "test-venue", city: "Delhi", ownerUid: "H1" };
    mockState.bookings = [{ id: "existing-booking" }]; // simulates a real conflict
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already booked|slot/i);
  });

  it("rejects when the UTR has already been used (replay prevention)", async () => {
    mockState.leads["L1"] = { guestUid: "G1", status: "quoted", hostQuoteAmount: 50000, eventDate: "2027-01-01" };
    mockState.venues["V1"] = { ownerUpiId: "host@upi", slug: "test-venue", city: "Delhi", ownerUid: "H1" };
    mockState.utrLedger[VALID_UTR] = { bookingId: "some-other-booking" };
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already.*used/i);
  });

  it("succeeds and creates a booking with status 'utr_submitted' when every check passes", async () => {
    mockState.leads["L1"] = {
      guestUid: "G1", status: "quoted", hostQuoteAmount: 50000, eventDate: "2027-01-01",
      guestName: "Test Guest", guestPhone: "9999999999", eventType: "Wedding", guestCount: 100,
    };
    mockState.venues["V1"] = { ownerUpiId: "host@upi", slug: "test-venue", city: "Delhi", ownerUid: "H1" };
    const result = await submitUTR(fd({ leadId: "L1", venueId: "V1", utr: VALID_UTR, guestUid: "G1" }));
    expect(result.success).toBe(true);

    const bookingWrite = mockDb.setCalls.find(c => c.collection === "bookings");
    expect(bookingWrite).toBeDefined();
    expect(bookingWrite!.data.status).toBe("utr_submitted");
    expect(bookingWrite!.data.utrVerified).toBe(false); // NOT auto-confirmed — see ADR-002
    expect(bookingWrite!.data.platformFee).toBe(0);

    const leadUpdate = mockDb.updateCalls.find(c => c.collection === "leads");
    expect(leadUpdate!.data.status).toBe("pending_utr");
  });
});

describe("confirmBooking", () => {
  beforeEach(resetState);

  // This is the exact regression this test suite exists to prevent: the
  // original implementation checked `bookingData?.hostUid !== hostUid`, but
  // every real booking record uses the field `ownerUid`, never `hostUid`.
  // Since `hostUid` was always undefined on real documents, that check was
  // always falsy and the entire authorization guard was silently skipped —
  // any authenticated host could confirm any booking on the platform.
  it("rejects when the caller is not the venue's actual owner (the historical bug)", async () => {
    // Simulate a booking lookup by directly overriding the tx.get behavior
    // for this one test, since confirmBooking looks up by bookingId directly.
    const originalGet = mockDb.tx.get;
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "bookings" && ref.id === "B1") {
        return { exists: true, data: () => ({ ownerUid: "REAL_HOST", status: "utr_submitted", guestUid: "G1" }) };
      }
      return originalGet(ref);
    };

    const result = await confirmBooking(fd({ bookingId: "B1", hostUid: "ATTACKER" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unauthor/i);
  });

  it("rejects confirming a booking that isn't in 'utr_submitted' status", async () => {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "bookings" && ref.id === "B1") {
        return { exists: true, data: () => ({ ownerUid: "H1", status: "confirmed", guestUid: "G1" }) };
      }
      return { exists: false, data: () => null };
    };
    const result = await confirmBooking(fd({ bookingId: "B1", hostUid: "H1" }));
    expect(result.success).toBe(false);
  });

  it("succeeds when the real owner confirms a booking that is genuinely awaiting confirmation", async () => {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "bookings" && ref.id === "B1") {
        return {
          exists: true,
          data: () => ({ ownerUid: "H1", status: "utr_submitted", guestUid: "G1", venueName: "Test Venue", eventDate: "2027-01-01", totalAmount: 50000 }),
        };
      }
      return { exists: false, data: () => null };
    };
    const result = await confirmBooking(fd({ bookingId: "B1", hostUid: "H1" }));
    expect(result.success).toBe(true);

    const bookingUpdate = mockDb.updateCalls.find(c => c.collection === "bookings");
    expect(bookingUpdate!.data.status).toBe("confirmed");
  });
});

describe("cancelBooking", () => {
  beforeEach(resetState);

  function hoursFromNow(hours: number) {
    const d = new Date(Date.now() + hours * 60 * 60 * 1000);
    return { eventDate: d.toISOString().slice(0, 10), timeSlot: d.toISOString().slice(11, 16) };
  }

  function mockBooking(overrides: Partial<{ guestUid: string; status: string; advanceAmount: number; leadId: string | undefined }> & ReturnType<typeof hoursFromNow>) {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "bookings" && ref.id === "B1") {
        return {
          exists: true,
          data: () => ({
            guestUid: "G1", status: "confirmed", advanceAmount: 10000,
            venueName: "Test Venue", ownerUid: "H1", guestName: "Test Guest",
            ...overrides,
          }),
        };
      }
      if (ref.__collection === "leads" && overrides.leadId) {
        return { exists: true, data: () => ({ status: "accepted" }) };
      }
      return { exists: false, data: () => null };
    };
  }

  it("rejects when the booking does not exist", async () => {
    const result = await cancelBooking(fd({ bookingId: "MISSING", guestUid: "G1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });

  it("rejects when the caller is not the booking's actual guest (authorization boundary)", async () => {
    mockBooking({ guestUid: "REAL_GUEST", ...hoursFromNow(100) });
    const result = await cancelBooking(fd({ bookingId: "B1", guestUid: "ATTACKER" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unauthorised|unauthorized/i);
  });

  it("rejects cancelling a booking already in a terminal state", async () => {
    mockBooking({ status: "completed", ...hoursFromNow(100) });
    const result = await cancelBooking(fd({ bookingId: "B1", guestUid: "G1" }));
    expect(result.success).toBe(false);
  });

  it("refunds 50% of the advance when cancelled 72+ hours before the event", async () => {
    mockBooking({ advanceAmount: 10000, ...hoursFromNow(100) }); // >72h out
    const result = await cancelBooking(fd({ bookingId: "B1", guestUid: "G1" }));
    expect(result.success).toBe(true);
    const update = mockDb.updateCalls.find(c => c.collection === "bookings");
    expect(update!.data.refundAmount).toBe(5000);
  });

  it("refunds 25% of the advance when cancelled 24-72 hours before the event", async () => {
    mockBooking({ advanceAmount: 10000, ...hoursFromNow(48) }); // between 24 and 72h out
    const result = await cancelBooking(fd({ bookingId: "B1", guestUid: "G1" }));
    expect(result.success).toBe(true);
    const update = mockDb.updateCalls.find(c => c.collection === "bookings");
    expect(update!.data.refundAmount).toBe(2500);
  });

  it("refunds nothing when cancelled less than 24 hours before the event", async () => {
    mockBooking({ advanceAmount: 10000, ...hoursFromNow(5) }); // <24h out
    const result = await cancelBooking(fd({ bookingId: "B1", guestUid: "G1" }));
    expect(result.success).toBe(true);
    const update = mockDb.updateCalls.find(c => c.collection === "bookings");
    expect(update!.data.refundAmount).toBe(0);
  });

  it("also reverts the originating lead to 'rejected' when the booking came from the lead funnel", async () => {
    mockBooking({ leadId: "L1", ...hoursFromNow(100) });
    const result = await cancelBooking(fd({ bookingId: "B1", guestUid: "G1" }));
    expect(result.success).toBe(true);
    const leadUpdate = mockDb.updateCalls.find(c => c.collection === "leads");
    expect(leadUpdate).toBeDefined();
    expect(leadUpdate!.data.status).toBe("rejected");
  });

  it("does not touch a lead when the booking has no leadId (the legacy direct-booking path)", async () => {
    mockBooking({ leadId: undefined, ...hoursFromNow(100) });
    await cancelBooking(fd({ bookingId: "B1", guestUid: "G1" }));
    const leadUpdate = mockDb.updateCalls.find(c => c.collection === "leads");
    expect(leadUpdate).toBeUndefined();
  });
});

describe("linkAnonLeadToRealUser", () => {
  beforeEach(resetState);

  it("short-circuits as a no-op success when anonUid already equals realUid", async () => {
    // Deliberately configure no lead data at all -- if this reached the
    // transaction it would fail with "Lead not found," so success here
    // proves the early-return path was actually taken.
    const result = await linkAnonLeadToRealUser(fd({ leadId: "L1", anonUid: "SAME", realUid: "SAME" }));
    expect(result.success).toBe(true);
  });

  it("rejects when the lead does not exist", async () => {
    const result = await linkAnonLeadToRealUser(fd({ leadId: "MISSING", anonUid: "A1", realUid: "R1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });

  // The core security boundary: an attacker who knows or guesses a leadId
  // should not be able to re-own it by simply claiming an arbitrary
  // anonUid/realUid pair. The claimed anonUid MUST match what's actually
  // stored on the lead already.
  it("rejects when the claimed anonUid does not match the lead's actual stored guestUid", async () => {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "leads" && ref.id === "L1") {
        return { exists: true, data: () => ({ guestUid: "REAL_ANON_UID", status: "new" }) };
      }
      return { exists: false, data: () => null };
    };
    const result = await linkAnonLeadToRealUser(fd({ leadId: "L1", anonUid: "ATTACKER_GUESS", realUid: "ATTACKER_ACCOUNT" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/mismatch/i);
  });

  it("rejects re-owning a lead that's already in a terminal state", async () => {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "leads" && ref.id === "L1") {
        return { exists: true, data: () => ({ guestUid: "A1", status: "accepted" }) };
      }
      return { exists: false, data: () => null };
    };
    const result = await linkAnonLeadToRealUser(fd({ leadId: "L1", anonUid: "A1", realUid: "R1" }));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/terminal/i);
  });

  it("succeeds and updates guestUid (and guestPhone, if provided) when the UID genuinely matches", async () => {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "leads" && ref.id === "L1") {
        return { exists: true, data: () => ({ guestUid: "A1", status: "new" }) };
      }
      // FIX: linkAnonLeadToRealUser now also re-owns related bookings via a
      // query. Return an empty QuerySnapshot for any non-lead ref.
      if (ref.__isQuery) return { empty: true, docs: [], forEach: () => {} };
      return { exists: false, data: () => null };
    };
    const result = await linkAnonLeadToRealUser(fd({ leadId: "L1", anonUid: "A1", realUid: "R1", phone: "9999999999" }));
    expect(result.success).toBe(true);
    const update = mockDb.updateCalls.find(c => c.collection === "leads");
    expect(update!.data.guestUid).toBe("R1");
    expect(update!.data.guestPhone).toBe("9999999999");
  });

  it("does not overwrite guestPhone when no phone is provided", async () => {
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "leads" && ref.id === "L1") {
        return { exists: true, data: () => ({ guestUid: "A1", status: "new" }) };
      }
      // FIX: same as above — empty QuerySnapshot for the bookings re-own query.
      if (ref.__isQuery) return { empty: true, docs: [], forEach: () => {} };
      return { exists: false, data: () => null };
    };
    const result = await linkAnonLeadToRealUser(fd({ leadId: "L1", anonUid: "A1", realUid: "R1" }));
    expect(result.success).toBe(true);
    const update = mockDb.updateCalls.find(c => c.collection === "leads");
    expect(update!.data).not.toHaveProperty("guestPhone");
  });

  it("also re-owns related bookings from the same lead when guest signs in", async () => {
    // FIX: a guest who booked anonymously and then signed in should see
    // their pre-sign-in bookings under their real account.
    mockState.bookings = [
      { id: "B1", leadId: "L1", guestUid: "A1", venueId: "V1" },
      { id: "B2", leadId: "L1", guestUid: "A1", venueId: "V1" },
    ];
    mockDb.tx.get = async (ref: any) => {
      if (ref.__collection === "leads" && ref.id === "L1") {
        return { exists: true, data: () => ({ guestUid: "A1", status: "new" }) };
      }
      if (ref.__isQuery) {
        return { empty: mockState.bookings.length === 0, docs: mockState.bookings, forEach: (cb: any) => mockState.bookings.forEach((d) => cb({ ref: { __collection: ref.__collection, id: d.id }, data: () => d })) };
      }
      return { exists: false, data: () => null };
    };
    const result = await linkAnonLeadToRealUser(fd({ leadId: "L1", anonUid: "A1", realUid: "R1" }));
    expect(result.success).toBe(true);
    const bookingUpdates = mockDb.updateCalls.filter(c => c.collection === "bookings");
    expect(bookingUpdates).toHaveLength(2);
    expect(bookingUpdates.every(u => u.data.guestUid === "R1")).toBe(true);
  });
});
