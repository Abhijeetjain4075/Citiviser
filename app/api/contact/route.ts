import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { rateLimitFailureResponse } from "@/lib/rateLimitResponse";
import { getBootstrapAdminEmail } from "@/lib/authCookies";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const PRIVATE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const ContactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().max(200).optional().default(""),
  message: z.string().trim().min(1).max(5_000),
}).strict();

function jsonError(error: string, status: number, headers: HeadersInit = {}) {
  return NextResponse.json(
    { error },
    { status, headers: { ...PRIVATE_HEADERS, ...headers } },
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

export async function POST(req: NextRequest) {
  const ip = getClientIP(req);
  const limit = await checkRateLimit({
    key: `contact:ip:${ip}`,
    max: RATE_LIMIT,
    windowMs: RATE_WINDOW_MS,
    failClosed: true,
  });

  const rateLimitResponse = rateLimitFailureResponse([limit], {
    limited: "Too many requests. Please wait before trying again.",
    unavailable: "The contact service is temporarily unavailable. Please retry shortly.",
  });
  if (rateLimitResponse) return rateLimitResponse;

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return jsonError(
      bounded.status === 413 ? "Request body is too large." : "Invalid JSON body.",
      bounded.status,
    );
  }

  const parsed = ContactSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Please check your contact details.",
      400,
    );
  }

  // Require a configured sender rather than silently using Resend's
  // onboarding sender. This makes sender-domain readiness explicit.
  const adminEmail = getBootstrapAdminEmail() || null;
  const resendKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.EMAIL_FROM;
  if (!adminEmail || !resendKey || !emailFrom) {
    console.error("[contact] delivery configuration is incomplete.", {
      adminEmailConfigured: Boolean(adminEmail),
      resendKeyConfigured: Boolean(resendKey),
      emailFromConfigured: Boolean(emailFrom),
    });
    return jsonError(
      "Our contact service is temporarily unavailable. Please try again later.",
      503,
      { "Retry-After": "30" },
    );
  }

  const { name, email, subject, message } = parsed.data;
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeSubject = escapeHtml(subject);
  const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br/>");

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
        reply_to: email,
        subject: `[Contact] ${subject || "Website Enquiry"} — ${name}`,
        html: `
          <h2>New Contact Form Submission</h2>
          <p><strong>Name:</strong> ${safeName}</p>
          <p><strong>Email:</strong> ${safeEmail}</p>
          <p><strong>Subject:</strong> ${safeSubject || "Not specified"}</p>
          <hr />
          <p>${safeMessage}</p>
        `,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    if (!response.ok) {
      console.warn("[contact] email provider rejected request.", { status: response.status });
      return jsonError("Your message could not be delivered. Please try again later.", 502);
    }

    return NextResponse.json(
      { ok: true },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    console.warn("[contact] email provider request failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return jsonError(
      "Our contact service is temporarily unavailable. Please try again later.",
      503,
      { "Retry-After": "30" },
    );
  }
}
