import { describe, it, expect } from "vitest";
import { AUTH_COOKIE_MAX_AGE, AUTH_COOKIE_OPTIONS } from "./authCookies";

describe("remember-device cookie policy", () => {
  it("persists ~400 days (survives restarts, within browser caps)", () => {
    expect(AUTH_COOKIE_MAX_AGE).toBe(400 * 24 * 60 * 60);
    expect(AUTH_COOKIE_OPTIONS.maxAge).toBe(AUTH_COOKIE_MAX_AGE);
  });
  it("is root-scoped and CSRF-sane", () => {
    expect(AUTH_COOKIE_OPTIONS.path).toBe("/");
    expect(AUTH_COOKIE_OPTIONS.sameSite).toBe("lax");
  });
});
