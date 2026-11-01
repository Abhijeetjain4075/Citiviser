import { checkRateLimit } from "@/db/repo/rateLimit";
import type { RateLimitOptions } from "@/db/repo/rateLimit";

export type ActionRateLimitCheck = Pick<RateLimitOptions, "key" | "max" | "windowMs">;

export type ActionRateLimitMessages = {
  limited: string;
  unavailable: string;
};

export function leadInquiryRateLimitChecks(venueId: string, ip: string): ActionRateLimitCheck[] {
  return [
    { key: `lead:v:${venueId}:${ip}`, max: 8, windowMs: 60 * 60 * 1000 },
    { key: `lead:${ip}`, max: 20, windowMs: 60 * 60 * 1000 },
  ];
}

export function utrSubmissionRateLimitChecks(uid: string, ip: string): ActionRateLimitCheck[] {
  return [
    { key: `utr:account:${uid}`, max: 5, windowMs: 60 * 60 * 1000 },
    { key: `utr:ip:${ip}`, max: 20, windowMs: 60 * 60 * 1000 },
  ];
}

/**
 * Enforce distributed rate limits from a Server Action.
 *
 * The caller cannot opt into fail-open behavior: missing/malformed counters
 * or database outages always block the protected operation.
 */
export async function enforceActionRateLimits(
  checks: readonly ActionRateLimitCheck[],
  messages: ActionRateLimitMessages,
): Promise<{ success: false; error: string } | null> {
  try {
    const results = await Promise.all(
      checks.map((check) => checkRateLimit({ ...check, failClosed: true })),
    );

    if (results.some((result) => result.backendUnavailable)) {
      return { success: false, error: messages.unavailable };
    }

    if (results.some((result) => !result.allowed)) {
      return { success: false, error: messages.limited };
    }

    return null;
  } catch {
    // checkRateLimit normally translates storage failures into a typed
    // backendUnavailable result. This second boundary prevents a future
    // implementation regression from silently permitting the action.
    return { success: false, error: messages.unavailable };
  }
}

/** Use the same Vercel-first proxy header order for Server Actions. */
export function getActionClientIp(requestHeaders: Headers): string {
  return (
    requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    requestHeaders.get("x-forwarded-for")?.split(",")[0].trim() ||
    requestHeaders.get("x-real-ip") ||
    "unknown"
  ).slice(0, 45);
}
