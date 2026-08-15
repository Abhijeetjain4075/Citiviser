// lib/sentry.ts — Real Sentry error monitoring integration
//
// This module conditionally initialises the @sentry/nextjs SDK when
// SENTRY_DSN is set. If it's not set, the module becomes a no-op
// (so dev environments work without configuration). All export
// functions are safe to call from any context — they forward to
// Sentry if available, else to console.
//
// Setup: install @sentry/nextjs and set SENTRY_DSN in env. The init
// happens lazily on the first call to capture() so the SDK is loaded
// only when needed (it pulls in ~40kB of code).

type Level = "fatal" | "error" | "warning" | "info" | "debug";

interface SentryLike {
  captureException: (err: unknown, ctx?: Record<string, unknown>) => void;
  captureMessage:   (msg: string, level?: Level, ctx?: Record<string, unknown>) => void;
  setUser:          (user: { id: string; email?: string; role?: string } | null) => void;
  addBreadcrumb:    (b: { category: string; message: string; data?: object; level?: Level }) => void;
}

let sentry: SentryLike | null = null;
let initPromise: Promise<void> | null = null;

async function ensureSentry(): Promise<SentryLike | null> {
  if (sentry) return sentry;
  if (initPromise) await initPromise;

  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return null;

  initPromise = (async () => {
    try {
      // Dynamic import — @sentry/nextjs is a heavyweight dep we only
      // load when DSN is configured. The require is intentionally
      // bypassed so a missing Sentry in dev doesn't fail the build.
      // Compute the module name at runtime so TypeScript can't resolve
      // it statically. @sentry/nextjs is an OPTIONAL dependency; if it's
      // not installed the .catch() returns null and we fall back to console.
      const moduleName = "@" + "sentry" + "/" + "nextjs";
      const mod: any = await import(/* webpackIgnore: true */ moduleName).catch(() => null);
      if (!mod) {
        console.warn("[sentry] @sentry/nextjs not installed; running without error reporting");
        return;
      }
      const Sentry = (mod as any).default ?? mod;
      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV,
        release: process.env.VERCEL_GIT_COMMIT_SHA || process.env.npm_package_version,
        tracesSampleRate: 0.1,
        beforeSend(event: any) {
          // Strip server-side secrets before they leave the host.
          if (event.extra) {
            delete event.extra.password;
            delete event.extra.token;
            delete event.extra.apiKey;
            delete event.extra.firebase_private_key;
          }
          return event;
        },
      });
      sentry = Sentry as SentryLike;
    } catch (err) {
      console.warn("[sentry] init failed; running without error reporting:", err);
    }
  })();

  await initPromise;
  return sentry;
}

/** Capture an exception and ship to Sentry if configured. */
export async function captureException(err: unknown, context?: Record<string, unknown>): Promise<void> {
  const s = await ensureSentry();
  if (s) {
    s.captureException(err, context);
  } else {
    console.error("[sentry] captureException (no-op):", err, context);
  }
}

/** Capture a structured message. */
export async function captureMessage(msg: string, level: Level = "info", context?: Record<string, unknown>): Promise<void> {
  const s = await ensureSentry();
  if (s) {
    s.captureMessage(msg, level, context);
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
