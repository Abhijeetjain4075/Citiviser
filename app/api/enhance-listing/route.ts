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
const NO_STORE = { "Cache-Control": "no-store, max-age=0" } as const;

// Accept only the fields consumed by enhanceVenueListing. Strict mode rejects
// unknown fields rather than forwarding arbitrary client-controlled data to the
// model. Byte limits are enforced separately so chunked requests are bounded too.
const EnhanceListingPayloadSchema = z.object({
  propertyName: z.string().trim().min(2).max(120),
  category: z.string().trim().min(1).max(80),
  location: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().min(1).max(100),
  minGuestCapacity: z.number().int().min(0).max(100_000),
  maxGuestCapacity: z.number().int().min(1).max(100_000),
  price: z.number().finite().min(0).max(10_000_000_000),
  priceUnit: z.enum(["per_event", "per_day", "per_night"]).optional(),
  amenities: z.array(z.string().trim().min(1).max(80)).max(40).optional().default([]),
  description: z.string().trim().max(20_000).optional().default(""),
}).strict().superRefine((payload, context) => {
  if (payload.maxGuestCapacity < payload.minGuestCapacity) {
    context.addIssue({
      code: "custom",
      path: ["maxGuestCapacity"],
      message: "Maximum guest capacity must be at least the minimum capacity.",
    });
  }
});

function rateLimitResponse(result: { resetAt: number; backendUnavailable?: boolean }) {
  const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: result.backendUnavailable
        ? "AI enhancement is temporarily unavailable. Please try again later."
        : "AI enhancement limit reached. Please try again later.",
    },
    {
      status: result.backendUnavailable ? 503 : 429,
      headers: { ...NO_STORE, "Retry-After": String(retryAfter) },
    },
  );
}

export async function POST(req: NextRequest) {
  // Verify identity before consuming an authenticated user's quota. Profile
  // mirroring is not treated as proof of ownership; the verified Supabase UID
  // is only used as a quota key for this AI utility.
  const authResult = await requireApiAuth(req);
  if (authResult instanceof Response) return authResult;

  const userLimit = await checkRateLimit({
    key: `enhance:user:${authResult.uid}`,
    max: 8,
    windowMs: RATE_WINDOW_MS,
    failClosed: true,
  });
  if (!userLimit.allowed) return rateLimitResponse(userLimit);

  const ipLimit = await checkRateLimit({
    key: `enhance:ip:${getClientIP(req)}`,
    max: 40,
    windowMs: RATE_WINDOW_MS,
    failClosed: true,
  });
  if (!ipLimit.allowed) return rateLimitResponse(ipLimit);

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, {
      status: 415,
      headers: NO_STORE,
    });
  }

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return NextResponse.json(
      { error: bounded.status === 413 ? "Payload too large." : "Invalid JSON body." },
      { status: bounded.status, headers: NO_STORE },
    );
  }

  const parsed = EnhanceListingPayloadSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid listing enhancement payload." }, {
      status: 400,
      headers: NO_STORE,
    });
  }

  try {
    const result = await enhanceVenueListing(parsed.data);

    if (!result) {
      await captureMessage("enhance-listing: empty AI response", "warning", { uid: authResult.uid });
      return NextResponse.json({ error: "AI enhancement is temporarily unavailable." }, {
        status: 502,
        headers: NO_STORE,
      });
    }

    return NextResponse.json(result, {
      status: 200,
      headers: { ...NO_STORE, "Content-Type": "application/json" },
    });
  } catch (error) {
    await captureException(error, { route: "enhance-listing", uid: authResult.uid });
    return NextResponse.json({ error: "Internal server error." }, {
      status: 500,
      headers: NO_STORE,
    });
  }
}
