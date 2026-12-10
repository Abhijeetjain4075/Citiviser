import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        photo: users.photo,
        role: users.role,
        isHost: users.isHost,
        emailVerified: users.emailVerified,
        preferences: users.preferences,
      })
      .from(users)
      .where(eq(users.id, caller.uid))
      .limit(1);

    if (!rows[0]) {
      return NextResponse.json({ error: "Account profile is not available yet." }, {
        status: 503,
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      });
    }

    return NextResponse.json({ user: rows[0] }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch {
    return NextResponse.json({ error: "Account profile is temporarily unavailable." }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  }
}
