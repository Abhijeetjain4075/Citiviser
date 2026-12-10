import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import {
  cancelBookingForCaller,
  confirmBookingForCaller,
  hostRejectBookingForCaller,
} from "@/lib/bookingOperations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid booking reference." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), isNull(bookings.deletedAt)))
      .limit(1);
    const booking = rows[0];
    if (!booking || (booking.guestUid !== caller.uid && booking.ownerUid !== caller.uid)) {
      return NextResponse.json({ error: "Booking not found." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }

    const isHost = booking.ownerUid === caller.uid;
    const response = {
      id: booking.id,
      venueId: booking.venueId,
      venueSlug: booking.venueSlug,
      venueName: booking.venueName,
      venueCity: booking.venueCity,
      venueImage: booking.venueImage,
      eventDate: booking.eventDate,
      checkoutDate: booking.checkoutDate,
      timeSlot: booking.timeSlot,
      guestCount: booking.guestCount,
      eventType: booking.eventType,
      specialRequests: booking.specialRequests,
      totalAmount: booking.totalAmount,
      advancePercentage: booking.advancePercentage,
      advanceAmount: booking.advanceAmount,
      balanceAmount: booking.balanceAmount,
      platformFee: booking.platformFee,
      status: booking.status,
      utr: booking.utr,
      utrSubmittedAt: booking.utrSubmittedAt,
      utrVerified: booking.utrVerified,
      utrVerifiedAt: booking.utrVerifiedAt,
      utrRejectedReason: booking.utrRejectedReason,
      createdAt: booking.createdAt,
      ...(isHost ? {
        guestName: booking.guestName,
        guestPhone: booking.guestPhone,
      } : {
        hostName: booking.hostName,
        hostPhone: booking.hostPhone,
        hostUpiId: booking.hostUpiId,
      }),
    };

    return NextResponse.json({ booking: response, viewer: isHost ? "host" : "guest" }, {
      headers: PRIVATE_HEADERS,
    });
  } catch {
    return NextResponse.json({ error: "Booking details are temporarily unavailable." }, {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ success: false, error: "Invalid booking reference." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  const action = req.nextUrl.searchParams.get("action");
  if (!["confirm", "reject", "cancel"].includes(action ?? "")) {
    return NextResponse.json({ success: false, error: "Unsupported booking action." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }
  if ((action === "confirm" || action === "reject") && !caller.isHost && !caller.isAdmin) {
    return NextResponse.json({ success: false, error: "Host access required." }, {
      status: 403,
      headers: PRIVATE_HEADERS,
    });
  }

  const bounded = await readJsonWithinLimit(req, 2 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({ success: false, error: "Invalid request body." }, {
      status: bounded.status,
      headers: PRIVATE_HEADERS,
    });
  }

  const payload = bounded.value as { reason?: unknown };
  const form = new FormData();
  form.set("bookingId", id);
  if (typeof payload.reason === "string") form.set("reason", payload.reason.slice(0, 300));

  const result =
    action === "confirm"
      ? await confirmBookingForCaller(caller, form)
      : action === "reject"
        ? await hostRejectBookingForCaller(caller, form)
        : await cancelBookingForCaller(caller, form);

  return NextResponse.json(result, {
    status: result.success ? 200 : result.error?.toLowerCase().includes("temporarily") ? 503 : 409,
    headers: PRIVATE_HEADERS,
  });
}
