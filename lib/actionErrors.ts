// lib/actionErrors.ts — Safe error mapping for server actions and API routes
//
// Why this exists:
//   Server actions and route handlers used to return `e.message` verbatim
//   from their catch blocks. Any driver error that reached that branch
//   (unique-constraint violation, enum mismatch, connection failure) leaked
//   schema, column, index and even connection details to the browser.
//
// Contract:
//   • Throw `ActionError` for every rejection that a human is meant to read
//     ("This slot was just booked", "Unauthorized", ...). Its message is
//     returned to the client verbatim.
//   • `AuthError` from lib/auth.ts is also client-safe — it is authored
//     deliberately for the UI.
//   • Everything else is treated as an internal failure: the client gets the
//     caller's stable fallback string, and the server logs the error class
//     plus a driver error code (never the raw message, which may embed SQL and
//     row values).

/** An error whose message is safe to show to the end user. */
export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}

const MAX_SAFE_MESSAGE_LENGTH = 240;

/** Pull a non-sensitive diagnostic code out of a Postgres/network error. */
function diagnosticCode(err: unknown): string | undefined {
  const candidate = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const raw = candidate?.code ?? candidate?.cause?.code;
  if (typeof raw === "string" && /^[0-9A-Z_]{1,16}$/.test(raw)) return raw;
  if (typeof raw === "number") return String(raw);
  return undefined;
}

function isClientSafe(err: unknown): err is Error {
  if (!(err instanceof Error)) return false;
  if (err instanceof ActionError) return true;
  // AuthError is defined in lib/auth.ts; matched by name so this module does
  // not drag the server-only auth graph into every importer.
  if (err.name === "AuthError") return true;
  return false;
}

/**
 * Map a caught error to a client-safe message.
 *
 * @param err      The value caught in a `catch` block.
 * @param fallback Stable, generic message shown when the error is internal.
 * @param context  Short label used in the server-side log line.
 */
export function toActionError(err: unknown, fallback: string, context = "action"): string {
  if (isClientSafe(err) && err.message.length > 0 && err.message.length <= MAX_SAFE_MESSAGE_LENGTH) {
    return err.message;
  }

  console.error(`[${context}] internal error suppressed from client`, {
    errorName: err instanceof Error ? err.name : typeof err,
    ...(diagnosticCode(err) ? { code: diagnosticCode(err) } : {}),
  });
  return fallback;
}

/** True when the value is an ActionError (used by tests and callers). */
export function isActionError(err: unknown): err is ActionError {
  return err instanceof ActionError;
}
