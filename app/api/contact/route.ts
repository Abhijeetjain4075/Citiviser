import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PRIVATE_HEADERS = { "Cache-Control": "no-store" };
const ContactPayloadSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(200),
  subject: z.string().trim().max(200).optional().default(""),
  message: z.string().trim().min(1).max(5_000),
}).strict();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function jsonError(message: string, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(
    { error: message },
    { status, headers: { ...PRIVATE_HEADERS, ...extraHeaders } },
  );
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    return jsonError("Content-Type must be application/json.", 415);
  }

  const ip = getClientIP(req);
  let limit;
  try {
    limit = await checkRateLimit({
      key: `contact:${ip}`,
      max: 5,
      windowMs: 15 * 60 * 1000,
      failClosed: true,
    });
  } catch (error) {
    console.error("[contact] rate limiter unavailable:", error);
    return jsonError("Our contact service is temporarily unavailable. Please try again shortly.", 503);
  }
  if (!limit.allowed) {
    const unavailable = limit.backendUnavailable === true;
    return jsonError(
      unavailable
        ? "Our contact service is temporarily unavailable. Please try again shortly."
        : "Too many requests. Please wait 15 minutes before trying again.",
      unavailable ? 503 : 429,
      { "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) },
    );
  }

  const bounded = await readJsonWithinLimit(req, 16 * 1024);
  if (!bounded.ok) {
    return jsonError("Invalid or oversized request body.", bounded.status);
  }
  const parsed = ContactPayloadSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return jsonError("Please provide a valid name, email, and message.", 400);
  }

  const data = parsed.data;
  // Prevent line breaks in mail subject headers even though the provider
  // receives structured JSON. User text remains escaped in the HTML body.
  const safeName = data.name.replace(/[\r\n]/g, " ").trim();
  const safeSubject = data.subject.replace(/[\r\n]/g, " ").trim();
  const safeEmail = data.email;
  const safeMessage = data.message;

  const resendKey = process.env.RESEND_API_KEY;
  const adminEmail = process.env.ADMIN_EMAIL;
  const emailFrom = process.env.EMAIL_FROM;
  if (!adminEmail || !resendKey || !emailFrom) {
    console.error("[contact] delivery is not configured; RESEND_API_KEY, ADMIN_EMAIL, and EMAIL_FROM are required.");
    return jsonError(
      "Our contact service is temporarily unavailable. Please email us directly at citiviser@gmail.com.",
      503,
    );
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [adminEmail],
        reply_to: safeEmail,
        subject: `[Contact] ${safeSubject || "Website Enquiry"} — ${safeName}`,
        html: [
          "<h2>New Contact Form Submission</h2>",
          `<p><strong>Name:</strong> ${escapeHtml(safeName)}</p>`,
          `<p><strong>Email:</strong> ${escapeHtml(safeEmail)}</p>`,
          `<p><strong>Subject:</strong> ${escapeHtml(safeSubject || "Not specified")}</p>`,
          "<hr />",
          `<p>${escapeHtml(safeMessage).replace(/\n/g, "<br/>")}</p>`,
          "<hr />",
        ].join("\n"),
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("[contact] Resend delivery failed:", { status: response.status });
      return jsonError("Email delivery is temporarily unavailable.", 502);
    }

    return NextResponse.json({ ok: true }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    console.error("[contact] provider request failed:", error instanceof Error ? error.name : "unknown");
    return jsonError("Email delivery is temporarily unavailable.", 502);
  }
}
