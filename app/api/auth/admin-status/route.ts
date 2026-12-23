// app/api/auth/admin-status/route.ts
// Server-verified admin status for client navigation. Returns booleans only.
import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { authorizeAdmin } from "@/lib/adminAuthorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    await authorizeAdmin({ risk: "read" });
    return NextResponse.json({ isAdmin: true }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof AuthError && err.code === "PROFILE_SYNC_UNAVAILABLE") {
      return NextResponse.json(
        { isAdmin: false, unavailable: true },
        { status: 503, headers: NO_STORE },
      );
    }
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return NextResponse.json({ isAdmin: false }, { status: 403, headers: NO_STORE });
    }
    return NextResponse.json({ isAdmin: false }, { status: 401, headers: NO_STORE });
  }
}
