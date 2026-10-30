import { describe, expect, it } from "vitest";
import { canAssignHostRole } from "./authRolePolicy";

describe("canAssignHostRole", () => {
  it.each([
    ["customer", true],
    ["host", true],
    [undefined, true],
    [null, true],
    ["admin", false],
    ["superadmin", false],
    ["unknown-role", false],
  ])("handles current role %s", (role, expected) => {
    expect(canAssignHostRole(role)).toBe(expected);
  });
});
