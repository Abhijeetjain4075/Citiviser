import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resolveRoles } from "./authPolicy";
import { correlationId } from "./logPrivacy";

const original = process.env.ADMIN_EMAIL;

describe("resolveRoles", () => {
  beforeEach(() => {
    process.env.ADMIN_EMAIL = "  Owner@Citiviser.Test  ";
  });
  afterEach(() => {
    if (original === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = original;
  });

  it("grants admin to the bootstrap email only when the Auth record is verified", () => {
    expect(
      resolveRoles({ email: "owner@citiviser.test", emailVerified: true }).isAdmin,
    ).toBe(true);
  });

  it("never grants admin from an unverified bootstrap email", () => {
    const roles = resolveRoles({
      email: "owner@citiviser.test",
      emailVerified: false,
    });
    expect(roles.isAdmin).toBe(false);
    expect(roles.isHost).toBe(false);
    expect(roles.role).toBe("customer");
  });

  it("honours the server-authored app_metadata role without an email match", () => {
    expect(
      resolveRoles({ appMetadataRole: "admin", email: "other@test", emailVerified: true }),
    ).toMatchObject({ isAdmin: true, isHost: true, role: "admin" });
    expect(
      resolveRoles({ appMetadataRole: "host", email: "h@test", emailVerified: true }),
    ).toMatchObject({ isAdmin: false, isHost: true, role: "host" });
  });

  it("does not treat a near-miss email as bootstrap", () => {
    expect(
      resolveRoles({ email: "owner@citiviser.test.evil", emailVerified: true }).isAdmin,
    ).toBe(false);
  });

  it("is closed when the bootstrap address is not configured", () => {
    delete process.env.ADMIN_EMAIL;
    expect(
      resolveRoles({ email: "owner@citiviser.test", emailVerified: true }).isAdmin,
    ).toBe(false);
  });
});

describe("correlationId", () => {
  it("is stable, non-empty and does not contain the raw value", () => {
    const id = correlationId("11111111-2222-3333-4444-555555555555");
    expect(id).toBe(correlationId("11111111-2222-3333-4444-555555555555"));
    expect(id).toMatch(/^id_[0-9a-f]{16}$/);
    expect(id).not.toContain("11111111");
  });

  it("differs for different values and reports anonymous input", () => {
    expect(correlationId("a@test")).not.toBe(correlationId("b@test"));
    expect(correlationId("")).toBe("anon");
    expect(correlationId(null)).toBe("anon");
  });
});
