import { describe, it, expect, vi, afterEach } from "vitest";
import { ActionError, toActionError, isActionError } from "./actionErrors";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("toActionError", () => {
  it("returns the message of an ActionError (deliberate user-facing rejection)", () => {
    expect(toActionError(new ActionError("This slot was just booked."), "Failed")).toBe(
      "This slot was just booked.",
    );
  });

  it("returns the message of an AuthError matched by name", () => {
    const authErr = new Error("Admin access required");
    authErr.name = "AuthError";
    expect(toActionError(authErr, "Failed")).toBe("Admin access required");
  });

  it("collapses a driver error to the caller's fallback and never leaks its text", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const driverError = Object.assign(
      new Error('duplicate key value violates unique constraint "bookings_venue_date_active_unique"'),
      { code: "23505" },
    );

    const message = toActionError(driverError, "Unable to complete this booking.");

    expect(message).toBe("Unable to complete this booking.");
    expect(message).not.toMatch(/unique|constraint|bookings_/i);
  });

  it("treats an over-long ActionError message as unsafe (no wall of text to the client)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const long = new ActionError("x".repeat(241));
    expect(toActionError(long, "Failed")).toBe("Failed");
  });

  it("handles non-Error throw values", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toActionError("boom", "Failed")).toBe("Failed");
    expect(toActionError(undefined, "Failed")).toBe("Failed");
  });

  it("identifies ActionError instances", () => {
    expect(isActionError(new ActionError("x"))).toBe(true);
    expect(isActionError(new Error("x"))).toBe(false);
  });
});
