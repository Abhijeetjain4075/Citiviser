import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { enhanceVenueListing } from "@/lib/groq";
import { requireApiAuth } from "@/lib/auth";
import { captureException, captureMessage } from "@/lib/sentry";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_PER_ACCOUNT = 20;
const RATE_LIMIT_PER_IP = 20;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

const EnhanceVenueListingSchema = z.object({
  propertyName: z.string().trim().min(5).max(120),
  category: z.enum([
    "Banquet Hall",
    "Farmhouse",
    "Resort",
    "Conference Room",
    "Marriage Garden",
    "Homestay",
    "Rooftop",
    "Lawn",
    "Hotel",
    "Other",
  ]),
  location: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(80),
  minGuestCapacity: z.coerce.number().int().min(1).max(100_000),
  maxGuestCapacity: z.coerce.number().int().min(1).max(100_000),
  price: z.coerce.number().int().min(500).max(10_000_000),
  amenities: z.array(z.string().trim().min(1).max(60)).max(30),
  description: z.string().trim().min(20).max(2_000),
}).strict().refine(
  (value) => value.maxGuestCapacity >= value.minGuestCapacity,
  { message: "Maximum capacity must be at least the minimum capacity.", path: ["maxGuestCapacity"] },
);

function jsonError(error: string, status: number, headers: HeadersInit = {}) {
  return NextResponse.json(
    { error },
    { status, headers: { ...PRIVATE_HEADERS, ...headers } },
  );
}

export async function POST(req: NextRequest) {
  // Authenticate before consuming rate-limit state so anonymous traffic cannot
  // exhaust an authenticated host's AI-enhancement budget.
  const authResult = await requireApiAuth(req);
  if (authResult instanceof Response) return authResult;

  const requestIp = getClientIP(req);
  const [accountLimit, ipLimit] = await Promise.all([
    checkRateLimit({
      key: `enhance:account:${authResult.uid}`,
      max: RATE_LIMIT_PER_ACCOUNT,
      windowMs: RATE_WINDOW_MS,
      failClosed: true,
    }),
    checkRateLimit({
      key: `enhance:ip:${requestIp}`,
      max: RATE_LIMIT_PER_IP,
      windowMs: RATE_WINDOW_MS,
      failClosed: true,
    }),
  ]);

  if (accountLimit.backendUnavailable || ipLimit.backendUnavailable) {
    return jsonError(
      "Request protection is temporarily unavailable. Please retry shortly.",
      503,
      { "Retry-After": "30" },
    );
  }

  if (!accountLimit.allowed || !ipLimit.allowed) {
    const resetAt = Math.max(accountLimit.resetAt, ipLimit.resetAt);
    const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
    return jsonError(
      "Rate limit reached. Please try again later.",
      429,
      { "Retry-After": String(retryAfter) },
    );
  }

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return jsonError(
      bounded.status === 413 ? "Payload too large." : "Invalid JSON body.",
      bounded.status,
    );
  }

  const parsed = EnhanceVenueListingSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid venue listing details.",
      400,
    );
  }

  try {
    // Only the declared, bounded, validated fields can reach the AI prompt.
    const result = await enhanceVenueListing(parsed.data);

    if (!result) {
      await captureMessage("enhance-listing: empty AI response", "warning", { uid: authResult.uid });
      return jsonError("AI engine returned an empty response.", 502);
    }

    return NextResponse.json(result, {
      status: 200,
      headers: { ...PRIVATE_HEADERS, "Content-Type": "application/json" },
    });
  } catch (error) {
    await captureException(error, { route: "enhance-listing", uid: authResult.uid });
    return jsonError("AI enhancement is temporarily unavailable.", 503, { "Retry-After": "30" });
  }
}
