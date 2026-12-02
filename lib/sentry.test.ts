import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setUser: vi.fn(),
  addBreadcrumb: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({ default: sdk, ...sdk }));

import {
  captureException,
  captureMessage,
  setUser,
  breadcrumb,
  __resetSentryForTests,
} from "./sentry";

const ORIGINAL_DSN = process.env.SENTRY_DSN;

beforeEach(() => {
  __resetSentryForTests();
  vi.clearAllMocks();
  delete process.env.SENTRY_DSN;
});

afterEach(() => {
  if (ORIGINAL_DSN === undefined) delete process.env.SENTRY_DSN;
  else process.env.SENTRY_DSN = ORIGINAL_DSN;
});

describe("lib/sentry bridge", () => {
  it("is a no-op (console) when SENTRY_DSN is unset", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await captureException(new Error("boom"), { a: 1 });
    await captureMessage("hello", "warning", { b: 2 });

    expect(sdk.init).not.toHaveBeenCalled();
    expect(sdk.captureException).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalled();
  });

  it("initialises the SDK once and forwards context as CaptureContext.extra", async () => {
    process.env.SENTRY_DSN = "https://example.ingest.sentry.io/1";

    await captureException(new Error("boom"), { audit: { action: "venue.approve" } });
    await captureMessage("quota exceeded", "error", { uid: "u1" });
    await setUser({ id: "u1", email: "a@b.test" });
    await breadcrumb("nav", "opened listing", { id: "v1" });

    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.init.mock.calls[0][0]).toMatchObject({ dsn: "https://example.ingest.sentry.io/1" });

    expect(sdk.captureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { audit: { action: "venue.approve" } },
    });
    expect(sdk.captureMessage).toHaveBeenCalledWith("quota exceeded", {
      level: "error",
      extra: { uid: "u1" },
    });
    expect(sdk.setUser).toHaveBeenCalledWith({ id: "u1", email: "a@b.test" });
    expect(sdk.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ category: "nav", message: "opened listing" }),
    );
  });

  it("strips credentials from event.extra in beforeSend", async () => {
    process.env.SENTRY_DSN = "https://example.ingest.sentry.io/1";
    await captureException(new Error("boom"));

    const initOptions = sdk.init.mock.calls[0][0] as {
      beforeSend: (event: { extra?: Record<string, unknown> }) => unknown;
    };
    const event = { extra: { password: "hunter2", token: "abc", safe: "ok" } };
    initOptions.beforeSend(event);

    expect(event.extra).toEqual({ password: "[Filtered]", token: "[Filtered]", safe: "ok" });
  });
});
