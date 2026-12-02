"use client";
// lib/errorMonitor.ts — Client-side error capture & auto-recovery
// ─────────────────────────────────────────────────────────────────────────────
// Posts errors to /api/log-error → stored in the Postgres error_logs table.
// The GlobalErrorBoundary and window.onerror both call this.
// Keeps recent errors in-memory to prevent duplicate spam submissions.
//
// Exported API:
//   initMonitor(uid?)      Install global window handlers. Call once from ErrorMonitorInit.tsx.
//   reportError(report)    Deduplicated POST to /api/log-error. Never throws.
//   autoFix(category, msg) Apply recovery strategy. Returns true if handled.
//   withRetry(fn, n, ms)   Exponential back-off retry wrapper.
//   safeRun(fn, fallback)  Wraps async function; returns fallback on error, auto-reports silently.
//   categorizeError(msg)   Classify an error message string → ErrorCategory.
// ─────────────────────────────────────────────────────────────────────────────

// "firestore" is retained only so historic rows in error_logs still render;
// no code path emits it any more (the platform has no Firebase dependency).
export type ErrorCategory = "chunk" | "network" | "auth" | "firestore" | "database" | "preferences" | "scraper" | "render" | "unknown";

export interface ErrorReport {
  message:   string;
  stack?:    string;
  url?:      string;
  uid?:      string;
  category?: ErrorCategory;
}

const ENDPOINT = "/api/log-error";
const seen     = new Set<string>();
const DEDUP_MAX = 10; // Reset after 10 unique errors to prevent memory leaks

const SESSION_KEY_RELOAD   = "cv_chunk_reload";
const SESSION_KEY_AUTH_FWD = "cv_auth_fwd";

// ── Categorise error message → recovery strategy ──────────────────────────────
export function categorizeError(msg: string): ErrorCategory {
  const m = msg.toLowerCase();
  if (/chunkload|loading chunk|failed to fetch dynamically|import\(\)|loading css chunk/i.test(m))
    return "chunk";
  if (/networkerror|failed to fetch|network request failed|net::err|etimedout|econnrefused|abort/i.test(m))
    return "network";
  if (/auth\/|invalid jws|invalid jwt|auth session|permission denied|user not found|token.*expired|refresh token/i.test(m))
    return "auth";
  if (/postgres|pg_|duplicate key|violates .*constraint|relation \".*\" does not exist|column \".*\" does not exist|resource exhausted|deadline exceeded|too many connections/i.test(m))
    return "database";
  if (/cannot read prop|is not a function|is not defined|null|undefined|referenceerror|typeerror|cannot set/i.test(m))
    return "render";
  return "unknown";
}

// ── Report error to backend (deduped, non-throwing) ───────────────────────────
export async function reportError(err: ErrorReport): Promise<void> {
  // Deduplicate: same message and URL within a page session → only report once
  const key = `${(err.message ?? "").slice(0, 80)}|${err.url ?? ""}|${err.category ?? ""}`;

  if (seen.has(key)) return;
  if (seen.size >= DEDUP_MAX) seen.clear();
  seen.add(key);

  const category = err.category ?? categorizeError(err.message ?? "");

  try {
    await fetch(ENDPOINT, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({
        ...err,
        category,
        createdAt: new Date().toISOString(),
      }),
    });
  } catch {
    // never throw from the error reporter
  }
}

// ── Auto-fix strategies ───────────────────────────────────────────────────────
export function autoFix(category: ErrorCategory, message: string): boolean {
  if (typeof window === "undefined") return false;

  switch (category) {
    case "chunk": {
      if (!sessionStorage.getItem(SESSION_KEY_RELOAD)) {
        sessionStorage.setItem(SESSION_KEY_RELOAD, "1");
        setTimeout(() => window.location.reload(), 800);
        return true;
      }
      return false;
    }

    case "network": {
      return !navigator.onLine;
    }

    case "auth": {
      const isTokenErr =
        message.includes("token")    ||
        message.includes("expired")  ||
        message.includes("permission-denied");
      if (isTokenErr && !sessionStorage.getItem(SESSION_KEY_AUTH_FWD)) {
        sessionStorage.setItem(SESSION_KEY_AUTH_FWD, "1");
        setTimeout(() => {
          if (!window.location.pathname.startsWith("/?auth=")) {
            window.location.href = "/?auth=expired";
          }
        }, 1500);
        return true;
      }
      return false;
    }

    case "firestore":
    case "render":
    default:
      return false;
  }
}

// ── Auto-retry wrapper ────────────────────────────────────────────────────────
// Wraps an async function and retries up to `maxRetries` times on failure.
// Uses exponential back-off. Ideal for transient Firestore reads/writes.
export async function withRetry<T>(
  fn:          () => Promise<T>,
  maxRetries:  number = 3,
  baseDelayMs: number = 500,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (attempt < maxRetries) {
        // Exponential backoff: 500ms, 1000ms, 2000ms...
        await new Promise(r => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

// ── Safe wrapper — returns fallback value instead of throwing ─────────────────
export async function safeRun<T>(
  fn:       () => Promise<T>,
  fallback: T,
  context?: string,
): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e ?? "Unknown error");
    const category = categorizeError(message);
    reportError({
      message:  context ? `[${context}] ${message}` : message,
      stack:    e instanceof Error ? e.stack ?? "" : "",
      url:      typeof window !== "undefined" ? window.location.href : "",
      category,
    });
    return fallback;
  }
}

// ── Install global window error handlers ─────────────────────────────────────
let monitorInstalled = false;

export function initMonitor(uid?: string): () => void {
  if (typeof window === "undefined" || monitorInstalled) return () => {};
  monitorInstalled = true;

  const onError = (event: ErrorEvent) => {
    if (/ResizeObserver loop/i.test(event.message)) return;
    const category = categorizeError(event.message);
    reportError({
      message:  event.message,
      stack:    event.error?.stack ?? "",
      url:      window.location.href,
      uid,
      category,
    });
    autoFix(category, event.message);
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const message =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason ?? "Unhandled promise rejection");
    if (/ResizeObserver|AbortError|The user aborted/i.test(message)) return;
    const category = categorizeError(message);
    reportError({
      message,
      stack:    event.reason instanceof Error ? event.reason.stack ?? "" : "",
      url:      window.location.href,
      uid,
      category,
    });
    autoFix(category, message);
  };

  const onOffline = () => {
    reportError({ message: "User went offline", url: window.location.href, uid, category: "network" });
  };

  const onOnline = () => {
    seen.delete("User went offline||network");
  };

  window.addEventListener("error",              onError);
  window.addEventListener("unhandledrejection", onUnhandledRejection);
  window.addEventListener("offline",            onOffline);
  window.addEventListener("online",             onOnline);

  return () => {
    window.removeEventListener("error",              onError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
    window.removeEventListener("offline",            onOffline);
    window.removeEventListener("online",             onOnline);
    monitorInstalled = false;
  };
                          }


