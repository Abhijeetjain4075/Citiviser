// lib/sentry.ts — Sentry error monitoring integration
//
// This module conditionally initialises the @sentry/nextjs SDK when
// SENTRY_DSN is set. If it's not set, the module becomes a no-op
// (so dev environments work without configuration). All export
// functions are safe to call from any context — they forward to
// Sentry if available, else to console.
//
// Design notes:
//   • The import specifier is a STATIC string literal so the bundler and
//     Next.js output file tracing can see it. Building the module name at
//     runtime (`"@" + "sentry" + ...`) previously made the specifier
//     untraceable, so the deployed bundle could never resolve it and every
//     error silently degraded to console.
//   • Initialisation is lazy (first capture) and memoised, so a project
//     without SENTRY_DSN pays nothing.
//   • Context is passed using Sentry's `CaptureContext` shape
//     (`{ extra, tags, level }`), not as a bare object — a bare object is
//     ignored by the SDK and the structured context is lost.

type Level = "fatal" | "error" | "warning" | "info" | "debug";

interface SentryLike {
  captureException: (err: unknown, ctx?: { extra?: Record<string, unknown> }) => void;
  captureMessage:   (msg: string, ctx?: { level?: Level; extra?: Record<string, unknown> }) => void;
  setUser:          (user: { id: string; email?: string; role?: string } | null) => void;
  addBreadcrumb:    (b: { category: string; message: string; data?: object; level?: Level }) => void;
}

const REDACTED_KEYS = [
  "password", "token", "access_token", "refresh_token", "apiKey", "api_key",
  "authorization", "cookie", "secret", "private_key",
];

/** Drop credentials from an event payload before it leaves the host. */
function scrubObject(obj: Record<string, unknown> | undefined): void {
  if (!obj || typeof obj !== "object") return;
  for (const key of Object.keys(obj)) {
    if (REDACTED_KEYS.some((k) => k.toLowerCase() === key.toLowerCase())) {
      obj[key] = "[Filtered]";
    }
  }
}

let sentry: SentryLike | null = null;
let initPromise: Promise<void> | null = null;
let initFailed = false;

async function ensureSentry(): Promise<SentryLike | null> {
  if (sentry) return sentry;
  if (initPromise) {
    await initPromise;
    return sentry;
  }

  const dsn = process.env.SENTRY_DSN;
  if (!dsn || initFailed) return null;

  initPromise = (async () => {
    try {
      // Static specifier: traced by Next.js output file tracing. The package
      // is listed in `serverExternalPackages`, so on the server this resolves
      // to the installed module at runtime instead of being bundled.
      const mod = (await import("@sentry/nextjs")) as unknown as
        | (Partial<SentryLike> & { default?: Partial<SentryLike> })
        | null;
      if (!mod) {
        console.warn("[sentry] @sentry/nextjs not available; running without error reporting");
        return;
      }
      const Sentry = (mod.default ?? mod) as Partial<SentryLike> & {
        init?: (opts: Record<string, unknown>) => void;
      };
      if (typeof Sentry.init !== "function") {
        console.warn("[sentry] @sentry/nextjs did not expose init(); running without error reporting");
        return;
      }

      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV,
        release: process.env.VERCEL_GIT_COMMIT_SHA || process.env.npm_package_version,
        tracesSampleRate: 0.1,
        beforeSend(event: { extra?: Record<string, unknown> }) {
          // Strip server-side secrets before they leave the host.
          scrubObject(event?.extra);
          return event;
        },
      });

      if (typeof Sentry.captureException === "function" && typeof Sentry.captureMessage === "function") {
        sentry = Sentry as SentryLike;
      }
    } catch (err) {
      initFailed = true;
      console.warn("[sentry] init failed; running without error reporting:", err);
    }
  })();

  await initPromise;
  return sentry;
}

/** Capture an exception and ship it to Sentry if configured. */
export async function captureException(err: unknown, context?: Record<string, unknown>): Promise<void> {
  const s = await ensureSentry();
  if (s) {
    s.captureException(err, { extra: context });
  } else {
    console.error("[sentry] captureException (no-op):", err, context);
  }
}

/** Capture a structured message. */
export async function captureMessage(msg: string, level: Level = "info", context?: Record<string, unknown>): Promise<void> {
  const s = await ensureSentry();
  if (s) {
    s.captureMessage(msg, { level, extra: context });
  } else {
    console.log(`[sentry] ${level} (no-op):`, msg, context);
  }
}

/** Tag the current request's user for downstream error reports. */
export async function setUser(user: { id: string; email?: string; role?: string } | null): Promise<void> {
  const s = await ensureSentry();
  if (s) s.setUser(user);
}

/** Add a breadcrumb (useful for tracing the path to an error). */
export async function breadcrumb(category: string, message: string, data?: object, level?: Level): Promise<void> {
  const s = await ensureSentry();
  if (s) s.addBreadcrumb({ category, message, data, level });
}

/** Test seam: reset memoised SDK state. */
export function __resetSentryForTests(): void {
  sentry = null;
  initPromise = null;
  initFailed = false;
}
