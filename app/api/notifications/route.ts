// app/api/notifications/route.ts — Authenticated notifications feed
//
// Powers the notification bell + notification page (was Firestore
// onSnapshot on notifications/{uid}). Returns the 50 most recent
// notifications for the verified caller only.

import { NextRequest, NextResponse } from "next/server";
import { listNotifications } from "@/db/repo/notifications";
import { requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  let caller;
  try {
    const authenticated = await requireApiAuth(req);
    if (authenticated instanceof Response) return authenticated;
    caller = authenticated;
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const notifications = await listNotifications(caller.uid, 50);
  return NextResponse.json({ notifications }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
}
