import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url: string, _key: string, options: {
    cookies: { setAll: (cookies: Array<{ name: string; value: string; options?: unknown }>) => void };
  }) => {
    // Model the SDK writing the session cookie through the adapter.
    options.cookies.setAll([
      { name: "sb-citiviser-auth-token", value: "session", options: { path: "/" } },
    ]);
    return {
      auth: {
        exchangeCodeForSession: mocks.exchangeCodeForSession,
      },
    };
  }),
}));

vi.mock("@/lib/site", () => ({
  getBaseUrl: () => "https://citiviser.test",
}));

import { GET } from "./route";

function request(path: string): NextRequest {
  return new NextRequest(`https://attacker.example.test${path}`);
}

describe("OAuth callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable";
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
  });

  it("exchanges a PKCE code server-side and sets the session cookie", async () => {
    const response = await GET(request("/auth/callback?code=abc&next=/guest/bookings"));

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://citiviser.test");
    expect(location.pathname).toBe("/auth/complete");
    expect(location.searchParams.get("next")).toBe("/guest/bookings");
    expect(response.cookies.get("sb-citiviser-auth-token")?.value).toBe("session");
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("abc", undefined);
  });

  it("ignores the request host when building the redirect", async () => {
    const response = await GET(request("/auth/callback?code=abc"));
    expect(new URL(response.headers.get("location")!).origin).toBe("https://citiviser.test");
  });

  it("drops an absolute or protocol-relative next target", async () => {
    const absolute = await GET(
      request("/auth/callback?code=abc&next=https%3A%2F%2Fevil.test"),
    );
    expect(new URL(absolute.headers.get("location")!).searchParams.get("next")).toBe("/");

    const protocolRelative = await GET(
      request("/auth/callback?code=abc&next=%2F%2Fevil.test"),
    );
    expect(new URL(protocolRelative.headers.get("location")!).searchParams.get("next")).toBe("/");
  });

  it("reports a failed code exchange without leaking provider details", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: new Error("invalid_grant: code_verifier mismatch"),
    });

    const response = await GET(request("/auth/callback?code=abc&next=/host"));
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://citiviser.test");
    expect(location.pathname).toBe("/");
    expect(location.searchParams.get("auth_error")).toBe("Unable to complete sign-in");
    expect(response.cookies.get("sb-citiviser-auth-token")).toBeUndefined();
  });

  it("reports a cancelled provider consent", async () => {
    const response = await GET(request("/auth/callback?error=access_denied"));
    const location = new URL(response.headers.get("location")!);
    expect(location.searchParams.get("auth_error")).toBe("Sign-in was cancelled");
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("never exchanges a code from a provider error response", async () => {
    const response = await GET(request("/auth/callback?error=access_denied&code=abc"));
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(new URL(response.headers.get("location")!).searchParams.get("auth_error"))
      .toBe("Sign-in was cancelled");
  });
});
