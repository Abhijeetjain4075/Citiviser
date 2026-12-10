import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { leads, venues } from "@/db/schema";
import { getOptionalApiCaller, requireApiAuth } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { submitLeadForCaller } from "@/lib/leadService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

function resultStatus(result: { success: boolean; error?: string }) {
  if (result.success) return 201;
  const error = result.error?.toLowerCase() ?? "";
  if (error.includes("temporarily unavailable")) return 503;
  if (error.includes("too many")) return 429;
  return 400;
}

export async function GET(req: NextRequest) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  const role = req.nextUrl.searchParams.get("role") === "host" ? "host" : "guest";
  if (role === "host" && !caller.isHost && !caller.isAdmin) {
    return NextResponse.json({ error: "Host access required." }, {
      status: 403,
      headers: PRIVATE_HEADERS,
    });
  }

  const parsedLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "30", 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 50) : 30;

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: leads.id,
        venueId: leads.venueId,
        venueName: venues.propertyName,
        venueCity: venues.city,
        venueImage: venues.coverImage,
        eventDate: leads.eventDate,
        guestCount: leads.guestCount,
        eventType: leads.eventType,
        timeSlot: leads.timeSlot,
        status: leads.status,
        hostQuote: leads.hostQuote,
        hostQuoteAmount: leads.hostQuoteAmount,
        expiresAt: leads.expiresAt,
        createdAt: leads.createdAt,
        updatedAt: leads.updatedAt,
      })
      .from(leads)
      .leftJoin(venues, eq(venues.id, leads.venueId))
      .where(and(
        role === "host" ? eq(leads.ownerUid, caller.uid) : eq(leads.guestUid, caller.uid),
        isNull(leads.deletedAt),
      ))
      .orderBy(desc(leads.createdAt), desc(leads.id))
      .limit(limit);

    return NextResponse.json({ leads: rows, role }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Inquiries are temporarily unavailable." }, {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}

export async function POST(req: NextRequest) {
  let caller;
  try {
    caller = await getOptionalApiCaller(req);
  } catch {
    return NextResponse.json({ success: false, error: "Your session is invalid. Sign in again and retry." }, {
      status: 401,
      headers: PRIVATE_HEADERS,
    });
  }

  const bounded = await readJsonWithinLimit(req, 12 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({
      success: false,
      error: bounded.status === 413 ? "Request body is too large." : "Invalid JSON body.",
    }, {
      status: bounded.status,
      headers: PRIVATE_HEADERS,
    });
  }

  const result = await submitLeadForCaller(
    bounded.value as Parameters<typeof submitLeadForCaller>[0],
    caller,
    req.headers,
  );

  return NextResponse.json(result, {
    status: resultStatus(result),
    headers: PRIVATE_HEADERS,
  });
}
