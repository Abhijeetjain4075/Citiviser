import { describe, expect, it } from "vitest";
import { AuthError } from "./auth";

describe("AuthError", () => {
  it("retains a stable machine-readable error code", () => {
    const error = new AuthError("Temporary failure", "PROFILE_SYNC_UNAVAILABLE");
    expect(error).toMatchObject({
      name: "AuthError",
      message: "Temporary failure",
      code: "PROFILE_SYNC_UNAVAILABLE",
    });
  });
});
