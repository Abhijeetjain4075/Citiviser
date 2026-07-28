// app/api/auth/session/route.ts
// FIX Q4 (Cookie Security): Previously, citiviser_token was set via document.cookie
// in AuthProvider.tsx — readable by any JavaScript including XSS payloads.
// This route sets the cookie server-side with HttpOnly; Secure; SameSite=Strict,
// making it invisible to JS and immune to XSS token theft.
import { NextRequest, NextResponse } from "next/server";
import { adminAuth }                 from "@/lib/firebaseAdmin";

export async function POST(req: NextRequest) {
  try {
    const { token } = await req.json();
    if (!token || typeof token !== "string") {
      return NextResponse.json({ error: "No token provided" }, { status: 400 });
    }

    // Verify the Firebase ID token is legitimate before storing it
    const decoded = await adminAuth.verifyIdToken(token);

    const res = NextResponse.json({ ok: true, uid: decoded.uid });

    // Set as HttpOnly cookie — invisible to JavaScript, immune to XSS
    res.cookies.set("citiviser_token", token, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge:   3600,       // 1 hour — matches Firebase ID token lifetime
      path:     "/",
    });

    return res;
  } catch (err: any) {
    console.error("Session set error:", err);
    return NextResponse.json({ error: "Invalid or expired token" }, { status: 401 });
  }
}

// Called on sign-out to clear the HttpOnly cookie
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set("citiviser_token", "", {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge:   0,
    path:     "/",
  });
  return res;
}
