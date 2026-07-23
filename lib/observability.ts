// lib/observability.ts — Structured logging and request ID tracing.
//
// Provides:
//   • A request ID generator and per-request logger
//   • A simple server-side logger with level + structured fields
//   • A consistent log shape for the Vercel log viewer
//
// Why not pino/winston? Bundle size. This is ~80 lines and covers the
// 90% of structured logging we need. Swap in pino if log volume
// exceeds Vercel's free tier.

const NOISE_PATTERNS = [
  /phonenumberutils/i,      // Firebase phone auth
  /RecaptchaVerifier/i,
  /crypto.subtle/i,
];

export interface LogFields {
  [key: string]: unknown;
}

export type LogLevel = "debug" | "info" | "warn" | "error";

/** Generate a short, sortable, unique-enough request ID. */
export function requestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** A per-request logger that prefixes every line with a stable ID. */
export class RequestLogger {
  readonly id: string;
  private readonly start: number;

  constructor(prefix?: string) {
    this.id    = prefix ? `${prefix}:${requestId()}` : requestId();
    this.start = Date.now();
  }

  log(level: LogLevel, message: string, fields: LogFields = {}): void {
    if (NOISE_PATTERNS.some((p) => p.test(message))) return;
    const elapsed = Date.now() - this.start;
    const line    = JSON.stringify({
      t:      new Date().toISOString(),
      lvl:    level,
      req:    this.id,
      msg:    message,
      elapsed,
      ...fields,
    });
    switch (level) {
      case "error":   console.error(line);   break;
      case "warn":    console.warn(line);    break;
      case "info":    console.info(line);    break;
      case "debug":   console.log(line);     break;
    }
  }

  debug(message: string, fields?: LogFields) { this.log("debug", message, fields); }
  info (message: string, fields?: LogFields) { this.log("info",  message, fields); }
  warn (message: string, fields?: LogFields) { this.log("warn",  message, fields); }
  error(message: string, fields?: LogFields) { this.log("error", message, fields); }
}

/** Async wrapper that logs the duration of the wrapped function. */
export async function timed<T>(
  logger:  RequestLogger,
  action:  string,
  fields:  LogFields,
  fn:      () => Promise<T>
): Promise<T> {
  const t0 = Date.now();
  try {
    const result = await fn();
    logger.info(`${action}.ok`, { ...fields, dur: Date.now() - t0 });
    return result;
  } catch (err) {
    logger.error(`${action}.err`, {
      ...fields,
      dur:  Date.now() - t0,
      err:  err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

/** Attach a request ID to a Response's headers so we can correlate. */
export function withRequestId<T extends Response | null>(res: T, id: string): T {
  if (res && "headers" in res) {
    (res.headers as Headers).set("x-request-id", id);
  }
  return res;
}
