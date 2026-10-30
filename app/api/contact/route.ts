// app/api/contact/route.ts — Contact form email handler via Resend
// FIX P0-3: Raw user input was interpolated directly into HTML email template
//           (name, email, subject, message) with zero sanitization.
//           An attacker could inject <script> tags or <img onerror=...> payloads.
//           All fields are now HTML-escaped before use.
// FIX P0-3: Added IP-based rate limiting (5 requests per 15 minutes per IP).
// FIX P2-7: Removed hardcoded citiviser@gmail.com fallback. If ADMIN_EMAIL env
//           var is unset, the route returns 500 so misconfiguration is caught at
//           deployment time rather than silently mailing a baked-in address.
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// ── HTML escaper — prevents XSS in email bodies ───────────────────────────────
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

export async function POST(req: NextRequest) {
  // ── 1. Distributed rate limiting (5 requests per 15 minutes per IP) ──
  // Distributed Postgres-backed limiter; the counter is shared across Vercel instances.
  const ip = getClientIP(req);
  let rl: Awaited<ReturnType<typeof checkRateLimit>>;
  try {
    rl = await checkRateLimit({ key: `contact:${ip}`, max: 5, windowMs: 15 * 60 * 1000, failClosed: true });
  } catch (error) {
    console.error("[contact] rate limiter unavailable:", error);
    return NextResponse.json(
      { error: "Our contact service is temporarily unavailable. Please try again shortly." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (rl.backendUnavailable) {
    return NextResponse.json(
      { error: "Our contact service is temporarily unavailable. Please try again shortly." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait 15 minutes before trying again." },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
    );
  }

  try {
    const parsedBody = await readJsonWithinLimit(req, 64 * 1024);
    if (!parsedBody.ok) {
      return NextResponse.json({ error: "Invalid or oversized request body." }, { status: parsedBody.status });
    }
    if (!parsedBody.value || typeof parsedBody.value !== "object" || Array.isArray(parsedBody.value)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const { name, email, subject, message } = parsedBody.value as Record<string, unknown>;

    // ── 2. Validation ──
    if (typeof email !== "string" || typeof name !== "string" || (subject !== undefined && subject !== null && typeof subject !== "string") || typeof message !== "string") {
      return NextResponse.json({ error: "Invalid field types" }, { status: 400 });
    }

    const safeName = name.trim();
    const safeEmail = email.trim();
    const safeSubject = typeof subject === "string" ? subject.trim() : "";
    const safeMessage = message.trim();

    if (!safeName || !safeEmail || !safeMessage) {
      return NextResponse.json({ error: "Name, email and message are required." }, { status: 400 });
    }
    if (safeName.length > 100 || safeEmail.length > 200 || safeSubject.length > 200 || safeMessage.length > 5000) {
      return NextResponse.json({ error: "One or more fields exceed the allowed length." }, { status: 400 });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(safeEmail)) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }

    // ── 3. Config check ──
    const RESEND_KEY  = process.env.RESEND_API_KEY;
    const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
    const EMAIL_FROM  = process.env.EMAIL_FROM;

    // Fail loudly if ADMIN_EMAIL is not set — but give the user an honest,
    // actionable message instead of a bare "Service misconfigured" 500.
    // (ADMIN_EMAIL is now provisioned on Vercel; this is defense-in-depth.)
    if (!ADMIN_EMAIL) {
      console.error("ADMIN_EMAIL env var is not set — contact form cannot deliver.");
      return NextResponse.json(
        { error: "Our inbox is temporarily unreachable. Please email us directly at citiviser@gmail.com." },
        { status: 503 }
      );
    }

    if (!RESEND_KEY || !EMAIL_FROM) {
      console.error("RESEND_API_KEY or EMAIL_FROM is not configured — contact form cannot deliver.");
      return NextResponse.json(
        { error: "Our contact service is temporarily unavailable. Please email us directly at citiviser@gmail.com." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    // ── 4. FIX P0-3: Escape ALL user inputs before HTML interpolation ──
    const eName    = escapeHtml(safeName);
    const eEmail   = escapeHtml(safeEmail);
    const eSubject = escapeHtml(safeSubject);
    const eMessage = escapeHtml(safeMessage).replace(/\n/g, "<br/>");

    const res = await fetch("https://api.resend.com/emails", {
      method:  "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_KEY}`,
        "Content-Type":  "application/json",
      },
      body: JSON.stringify({
        from:    EMAIL_FROM,
        to:      [ADMIN_EMAIL],
        reply_to: safeEmail,
        subject: `[Contact] ${eSubject || "Website Enquiry"} — ${eName}`,
        html: `
          <h2>New Contact Form Submission</h2>
          <p><strong>Name:</strong> ${eName}</p>
          <p><strong>Email:</strong> ${eEmail}</p>
          <p><strong>Subject:</strong> ${eSubject || "Not specified"}</p>
          <hr />
          <p>${eMessage}</p>
          <hr />
        `,
      }),
    });

    if (!res.ok) {
      console.error("Resend delivery failed:", { status: res.status });
      return NextResponse.json({ error: "Email delivery is temporarily unavailable." }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("Contact API error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
