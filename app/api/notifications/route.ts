// app/api/notifications/route.ts — Authenticated notifications feed
//
// Powers the notification bell + notification page (was Firestore
// onSnapshot on notifications/{uid}). Returns the 50 most recent
// notifications for the verified caller only.

import { NextResponse } from "next/server";
import { listNotifications } from "@/db/repo/notifications";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = await checkRateLimit({
    key: `notifications:list:${caller.uid}`,
    max: 120,
    windowMs: 60 * 1000,
    failClosed: true,
  });
  if (!limit.allowed) {
    const unavailable = limit.backendUnavailable === true;
    return NextResponse.json({
      error: unavailable ? "Notifications are temporarily unavailable." : "Too many notification requests.",
    }, {
      status: unavailable ? 503 : 429,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))),
        Vary: "Cookie, Authorization",
      },
    });
  }

  try {
    const notifications = await listNotifications(caller.uid, 50);
    return NextResponse.json({ notifications }, {
      headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie, Authorization" },
    });
  } catch {
    return NextResponse.json({ error: "Unable to load notifications." }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie, Authorization" },
    });
  }
}
