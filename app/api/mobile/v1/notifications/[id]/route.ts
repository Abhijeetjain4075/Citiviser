import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { notifications } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ error: "Invalid notification reference." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  try {
    const db = getDb();
    const rows = await db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.id, id), eq(notifications.uid, caller.uid)))
      .returning({ id: notifications.id });

    if (rows.length === 0) {
      return NextResponse.json({ error: "Notification not found." }, {
        status: 404,
        headers: PRIVATE_HEADERS,
      });
    }

    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Notification could not be updated." }, {
      status: 503,
      headers: PRIVATE_HEADERS,
    });
  }
}
