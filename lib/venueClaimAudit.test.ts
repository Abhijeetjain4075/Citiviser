import { describe, expect, it } from "vitest";
import { buildClaimRequestEmailMap } from "./venueClaimAudit";

const request = {
  id: "claim_12345678",
  venueId: "venue_123",
  claimantUid: "auth_uid_123",
};

const validEvent = {
  actorUid: "auth_uid_123",
  actorEmail: "  Host@Example.Test ",
  targetId: "venue_123",
  metadata: { requestId: "claim_12345678", ownershipTransferred: false },
};

describe("buildClaimRequestEmailMap", () => {
  it("uses only the exact request, claimant, and venue audit event", () => {
    const emails = buildClaimRequestEmailMap([request], [validEvent]);

    expect(emails.get(request.id)).toBe("host@example.test");
    expect(emails.size).toBe(1);
  });

  it("rejects an audit event for a different claimant or venue", () => {
    const emails = buildClaimRequestEmailMap([request], [
      { ...validEvent, actorUid: "another_auth_uid" },
      { ...validEvent, targetId: "another_venue" },
    ]);

    expect(emails.has(request.id)).toBe(false);
  });

  it("fails closed when the exact request has duplicate audit events", () => {
    const emails = buildClaimRequestEmailMap([request], [
      validEvent,
      { ...validEvent, actorEmail: "different@example.test" },
    ]);

    expect(emails.has(request.id)).toBe(false);
  });

  it("fails closed when the only exact audit event has no email", () => {
    const emails = buildClaimRequestEmailMap([request], [
      { ...validEvent, actorEmail: null },
    ]);

    expect(emails.has(request.id)).toBe(false);
  });

  it("ignores malformed metadata and events without a request ID", () => {
    const emails = buildClaimRequestEmailMap([request], [
      { ...validEvent, metadata: null },
      { ...validEvent, metadata: [] },
      { ...validEvent, metadata: { requestId: 12 } },
    ]);

    expect(emails.has(request.id)).toBe(false);
  });
});
