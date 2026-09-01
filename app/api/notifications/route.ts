// app/api/notifications/route.ts — Authenticated notifications feed
//
// Powers the notification bell + notification page (was Firestore
// onSnapshot on notifications/{uid}). Returns the 50 most recent
// notifications for the verified caller only.

import { NextResponse } from "next/server";
import { listNotifications } from "@/db/repo/notifications";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const notifications = await listNotifications(caller.uid, 50);
  return NextResponse.json({ notifications });
}
