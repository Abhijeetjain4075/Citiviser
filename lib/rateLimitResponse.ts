import { NextResponse } from "next/server";
import type { RateLimitResult } from "@/db/repo/rateLimit";

export type RateLimitFailureMessages = {
  limited: string;
  unavailable: string;
};

/**
 * Produce a consistent HTTP response for one or more distributed rate-limit
 * buckets. Store failure takes precedence over a quota response because the
 * caller cannot know whether a quota was actually exceeded.
 */
export function rateLimitFailureResponse(
  results: readonly RateLimitResult[],
  messages: RateLimitFailureMessages,
): NextResponse | null {
  if (results.some((result) => result.backendUnavailable)) {
    return NextResponse.json(
      { error: messages.unavailable },
      {
        status: 503,
        headers: {
          "Retry-After": "30",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const denied = results.filter((result) => !result.allowed);
  if (denied.length === 0) return null;

  const resetAt = Math.max(...denied.map((result) => result.resetAt));
  const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return NextResponse.json(
    { error: messages.limited },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfter),
        "Cache-Control": "private, no-store",
      },
    },
  );
}
