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

// ── Rate limiter (in-memory, per Vercel instance — best-effort protection) ───
interface RateLimitRecord { count: number; resetAt: number; }
const rateLimitStore = new Map<string, RateLimitRecord>();

function checkRateLimit(ip: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const rec = rateLimitStore.get(ip);
  if (!rec || now > rec.resetAt) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (rec.count >= max) return false;
  rec.count++;
  return true;
}

function getClientIP(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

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
  // ── 1. Rate limiting (5 requests per 15 minutes per IP) ──
  const ip = getClientIP(req);
  if (!checkRateLimit(ip, 5, 15 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many requests. Please wait 15 minutes before trying again." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const { name, email, subject, message } = body;

    // ── 2. Validation ──
    if (!name || !email || !message) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }

    // Sanitise lengths to prevent abuse
    const safeName    = String(name).slice(0, 100);
    const safeEmail   = String(email).slice(0, 200);
    const safeSubject = String(subject || "").slice(0, 200);
    const safeMessage = String(message).slice(0, 5000);

    // ── 3. Config check ──
    const RESEND_KEY  = process.env.RESEND_API_KEY;
    const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

    // FIX P2-7: Fail loudly if ADMIN_EMAIL is not set — don't silently mail a
    // hardcoded address that may be compromised, deleted, or wrong.
    if (!ADMIN_EMAIL) {
      console.error("ADMIN_EMAIL env var is not set — contact form cannot deliver.");
      return NextResponse.json({ error: "Service misconfigured" }, { status: 500 });
    }

    if (!RESEND_KEY) {
      console.warn("RESEND_API_KEY not set — contact form not emailed");
      return NextResponse.json({ ok: true });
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
        from:    process.env.EMAIL_FROM || "Citiviser <onboarding@resend.dev>",
        to:      [ADMIN_EMAIL],
        replyTo: safeEmail,
        subject: `[Contact] ${eSubject || "Website Enquiry"} — ${eName}`,
        html: `
          <h2>New Contact Form Submission</h2>
          <p><strong>Name:</strong> ${eName}</p>
          <p><strong>Email:</strong> ${eEmail}</p>
          <p><strong>Subject:</strong> ${eSubject || "Not specified"}</p>
          <hr />
          <p>${eMessage}</p>
          <hr />
          <p style="color:#999;font-size:12px;">Sent from IP: ${escapeHtml(ip)}</p>
        `,
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      console.error("Resend error:", err);
      return NextResponse.json({ error: "Email failed" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Contact API error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
