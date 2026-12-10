import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { leads, venues } from "@/db/schema";
import { getOptionalApiCaller, requireApiAuth } from "@/lib/auth";
import { linkAnonLeadToRealUserForCaller } from "@/lib/bookingOperations";
import { readJsonWithinLimit } from "@/lib/requestBody";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid inquiry reference." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  let caller;
  try {
    caller = await getOptionalApiCaller(req);
  } catch {
    return NextResponse.json({ error: "Invalid session." }, {
      status: 401,
      headers: PRIVATE_HEADERS,
    });
  }

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: leads.id,
        venueId: leads.venueId,
        guestUid: leads.guestUid,
        ownerUid: leads.ownerUid,
        guestName: leads.guestName,
        guestEmail: leads.guestEmail,
        guestPhone: leads.guestPhone,
        eventDate: leads.eventDate,
        guestCount: leads.guestCount,
        eventType: leads.eventType,
        message: leads.message,
        timeSlot: leads.timeSlot,
        status: leads.status,
        hostQuote: leads.hostQuote,
        hostQuoteAmount: leads.hostQuoteAmount,
        expiresAt: leads.expiresAt,
        createdAt: leads.createdAt,
        venueName: venues.propertyName,
        venueCity: venues.city,
        venueImage: venues.coverImage,
        venueOwnerUid: venues.ownerUid,
        venueStatus: venues.status,
        venueDeletedAt: venues.deletedAt,
      })
      .from(leads)
      .leftJoin(venues, eq(venues.id, leads.venueId))
      .where(and(eq(leads.id, id), isNull(leads.deletedAt)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return NextResponse.json({ error: "Inquiry not found." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }

    const isGuest = Boolean(caller && row.guestUid === caller.uid);
    // A former host must not retain access to guest PII after a venue transfer.
    const isHost = Boolean(
      caller &&
      row.ownerUid === caller.uid &&
      row.venueOwnerUid === caller.uid &&
      row.venueStatus === "published" &&
      row.venueDeletedAt === null,
    );

    if (caller && !isGuest && !isHost) {
      return NextResponse.json({ error: "Inquiry not found." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }

    const lead = {
      id: row.id,
      venueId: row.venueId,
      venueName: row.venueName,
      venueCity: row.venueCity,
      venueImage: row.venueImage,
      eventDate: row.eventDate,
      guestCount: row.guestCount,
      eventType: row.eventType,
      timeSlot: row.timeSlot,
      status: row.status,
      hostQuote: row.hostQuote,
      hostQuoteAmount: row.hostQuoteAmount,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      ...(isHost ? {
        guestName: row.guestName,
        guestEmail: row.guestEmail,
        guestPhone: row.guestPhone,
        message: row.message,
      } : {}),
      ...(isGuest ? { message: row.message } : {}),
    };

    return NextResponse.json({
      lead,
      viewer: isHost ? "host" : isGuest ? "guest" : "capability",
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Inquiry details are temporarily unavailable." }, {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid inquiry reference." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }
  if (req.nextUrl.searchParams.get("action") !== "claim") {
    return NextResponse.json({ error: "Unsupported inquiry action." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  const bounded = await readJsonWithinLimit(req, 2 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({ error: "Invalid request body." }, {
      status: bounded.status,
      headers: PRIVATE_HEADERS,
    });
  }

  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  const form = new FormData();
  form.set("leadId", id);
  const payload = bounded.value as { phone?: unknown };
  if (typeof payload.phone === "string") form.set("phone", payload.phone.slice(0, 20));

  const result = await linkAnonLeadToRealUserForCaller(caller, form);
  return NextResponse.json(result, {
    status: result.success ? 200 : 409,
    headers: PRIVATE_HEADERS,
  });
}
