// lib/errorMonitor.ts — Client-side error capture
// Posts errors to /api/log-error → stored in Firestore errorLogs collection.
// The GlobalErrorBoundary and window.onerror both call this.
// Keeps the last 5 errors in-memory to prevent duplicate submissions.

const ENDPOINT = "/api/log-error";
const seen     = new Set<string>();

export interface ErrorReport {
  message:   string;
  stack?:    string;
  url?:      string;
  uid?:      string;
}

export async function reportError(err: ErrorReport): Promise<void> {
  // Deduplicate: same message within a page session → only report once
  const key = `${err.message}:${err.url ?? ""}`;
  if (seen.has(key)) return;
  if (seen.size >= 5) seen.clear(); // reset after 5 unique errors
  seen.add(key);

  try {
    await fetch(ENDPOINT, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({
        ...err,
        createdAt: new Date().toISOString(),
      }),
    });
  } catch { /* never throw from error reporter */ }
}

// ── Auto-retry wrapper ────────────────────────────────────────────────────────
// Wraps an async function and retries up to `maxRetries` times on failure.
// Use this around non-critical Firestore reads/writes that may fail transiently.
export async function withRetry<T>(
  fn:         () => Promise<T>,
  maxRetries: number = 2,
  delayMs:    number = 800,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, delayMs * (attempt + 1)));
      }
    }
  }
  throw lastError;
}
