import { describe, expect, it } from "vitest";
import { resolveClientAdminStatus } from "./adminStatus";

describe("resolveClientAdminStatus (account switch)", () => {
  it("does not reuse a stale admin result from a previous account", () => {
    const result = resolveClientAdminStatus(
      { id: "user-b" },
      false,
      { userId: "user-a", isAdmin: true },
    );
    expect(result).toBe(false);
  });

  it("exposes admin UI only when the server result matches the current user", () => {
    expect(
      resolveClientAdminStatus({ id: "user-a" }, false, { userId: "user-a", isAdmin: true }),
    ).toBe(true);
  });

  it("stays non-admin while the server result is still pending", () => {
    expect(resolveClientAdminStatus({ id: "user-a" }, false, null)).toBe(false);
  });

  it("trusts a verified app_metadata admin claim immediately", () => {
    expect(resolveClientAdminStatus({ id: "user-a" }, true, null)).toBe(true);
  });

  it("clears admin status after logout", () => {
    expect(resolveClientAdminStatus(null, false, { userId: "user-a", isAdmin: true })).toBe(false);
  });
});