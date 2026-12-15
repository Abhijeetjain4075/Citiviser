import { afterEach, describe, it, expect } from "vitest";
import {
  AUTH_COOKIE_MAX_AGE,
  AUTH_COOKIE_OPTIONS,
  normalizeEmail,
  isBootstrapAdmin,
} from "./authCookies";

const originalAdminEmail = process.env.ADMIN_EMAIL;
const originalPublicAdminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL;

afterEach(() => {
  if (originalAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = originalAdminEmail;
  if (originalPublicAdminEmail === undefined) delete process.env.NEXT_PUBLIC_ADMIN_EMAIL;
  else process.env.NEXT_PUBLIC_ADMIN_EMAIL = originalPublicAdminEmail;
});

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

describe("bootstrap administrator matching", () => {
  it("normalizes case and surrounding whitespace", () => {
    process.env.ADMIN_EMAIL = "  Owner@Example.Test  ";
    delete process.env.NEXT_PUBLIC_ADMIN_EMAIL;
    expect(normalizeEmail(" OWNER@example.test ")).toBe("owner@example.test");
    expect(isBootstrapAdmin("owner@example.test", true)).toBe(true);
    expect(isBootstrapAdmin("  OWNER@EXAMPLE.TEST ", true)).toBe(true);
  });

  it("never grants bootstrap access to an unverified email", () => {
    process.env.ADMIN_EMAIL = "owner@example.test";
    expect(isBootstrapAdmin("owner@example.test", false)).toBe(false);
  });

  it("rejects a different email and a missing configuration", () => {
    process.env.ADMIN_EMAIL = "owner@example.test";
    expect(isBootstrapAdmin("other@example.test", true)).toBe(false);
    delete process.env.ADMIN_EMAIL;
    delete process.env.NEXT_PUBLIC_ADMIN_EMAIL;
    expect(isBootstrapAdmin("owner@example.test", true)).toBe(false);
  });
});
