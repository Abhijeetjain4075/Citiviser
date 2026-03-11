// app/api/log-error/route.ts
// ─────────────────────────────────────────────────────────────────────────────
// Securely logs frontend crashes into Firebase Admin for the developers.
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { adminDb }                   from "@/lib/firebaseAdmin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    
    // Securely push the error to the database
    await adminDb.collection("errorLogs").add({
      message:   String(body.message ?? "Unknown frontend error").slice(0, 500),
      stack:     String(body.stack   ?? "No stack trace").slice(0, 2000),
      url:       String(body.url     ?? req.headers.get("referer") ?? "Unknown URL").slice(0, 300),
      uid:       String(body.uid     ?? "anonymous").slice(0, 50),
      userAgent: String(req.headers.get("user-agent") ?? "Unknown Browser").slice(0, 200),
      timestamp: new Date().toISOString(),
      resolved:  false
    });

    return NextResponse.json({ ok: true, message: "Error securely logged." });
  } catch (error) {
    // 🚨 CRITICAL: Never throw a 500 error on the logger itself! 
    // If the logger fails, just fail silently so it doesn't break the user's screen.
    console.error("[Critical Logging Failure]:", error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

