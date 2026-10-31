import "server-only";
import { getBaseUrl } from "@/lib/site";
// lib/email.ts — Transactional email via Resend REST API (no extra package needed)
// Sign up at resend.com → create API key → add RESEND_API_KEY to Vercel env vars
// Free tier: 3 000 emails/month, 100/day
// NOTE: for production add your custom domain in Resend → Domains tab.
//       Until then, emails are sent from onboarding@resend.dev and only
//       deliverable to the address you verified during Resend sign-up.

const RESEND_API_KEY = (process.env.RESEND_API_KEY ?? "").trim();
const FROM = (process.env.EMAIL_FROM ?? "").trim();
const BASE_URL = getBaseUrl();
const EMAIL_TIMEOUT_MS = 12_000;

function emailConfigurationError(): "missing_api_key" | "missing_sender" | "invalid_sender" | null {
  if (!RESEND_API_KEY) return "missing_api_key";
  if (!FROM) return "missing_sender";
  // Header newlines must never be accepted from an environment variable.
  if (/[\\r\\n]/.test(FROM)) return "invalid_sender";
  return null;
}

// ── Shared email shell ────────────────────────────────────────────────────────
function shell(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0"
        style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(13,33,55,.10);">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#0d2137,#0b4a7d);padding:28px 36px;">
            <span style="font-size:22px;font-weight:900;color:#ffffff;letter-spacing:1px;">
              CITIVISER
            </span>
            <span style="font-size:10px;font-weight:700;color:rgba(255,255,255,.55);
              letter-spacing:4px;display:block;margin-top:2px;">VENUE & STAY DISCOVERY</span>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:32px 36px 24px;">
            ${bodyHtml}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 36px 32px;border-top:1px solid #e2e8f0;">
            <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.6;">
              You received this email because you have an account on
              <a href="${BASE_URL}" style="color:#0b4a7d;">citiviser.vercel.app</a>.<br/>
              Questions? Email
              <a href="mailto:citiviser@gmail.com" style="color:#0b4a7d;">citiviser@gmail.com</a>
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ── Generic send helper ───────────────────────────────────────────────────────
async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const configurationError = emailConfigurationError();
  if (configurationError) {
    // Deliberately do not fall back to onboarding@resend.dev: that sender is
    // restricted to verified test recipients and would silently fail for users.
    // Keep the main booking/lead transaction independent of optional email
    // delivery, but make missing production configuration observable.
    console.warn("[email] transactional delivery skipped", {
      reason: configurationError,
    });
    return;
  }

  if (!to || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(to)) {
    console.warn("[email] transactional delivery skipped", {
      reason: "invalid_recipient",
    });
    return;
  }

  // Subjects are mail headers, not HTML. Remove CR/LF to prevent header
  // injection and cap length before sending to the provider.
  const safeSubject = subject.replace(/[\\r\\n]+/g, " ").slice(0, 240);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: FROM, to, subject: safeSubject, html }),
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });

    if (!response.ok) {
      // Provider response bodies can contain recipient details. Record only
      // the HTTP status; never log the API key, recipient or rendered email.
      console.error("[email] transactional provider rejected delivery", {
        status: response.status,
      });
    }
  } catch (error) {
    console.error("[email] transactional provider request failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      timedOut: error instanceof Error && error.name === "TimeoutError",
    });
  }
}

// ── Styled helpers ────────────────────────────────────────────────────────────
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}
function h1(text: string) {
  return `<h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#0d2137;">${text}</h1>`;
}
function para(text: string) {
  return `<p style="margin:0 0 16px;font-size:15px;color:#475569;line-height:1.7;">${text}</p>`;
}
function pill(text: string, color = "#0b4a7d") {
  return `<span style="display:inline-block;padding:4px 12px;border-radius:99px;
    background:${color}22;color:${color};font-size:12px;font-weight:700;">${text}</span>`;
}
function table(rows: [string, string][]) {
  const inner = rows.map(([l, v]) => `
    <tr>
      <td style="padding:10px 16px;font-size:13px;color:#64748b;font-weight:600;
        border-bottom:1px solid #f1f5f9;width:40%;">${escapeHtml(l)}</td>
      <td style="padding:10px 16px;font-size:13px;color:#0f172a;font-weight:700;
        border-bottom:1px solid #f1f5f9;">${escapeHtml(v)}</td>
    </tr>`).join("");
  return `<table width="100%" cellpadding="0" cellspacing="0"
    style="background:#f8fafc;border-radius:12px;overflow:hidden;margin:16px 0;">
    <tbody>${inner}</tbody></table>`;
}
function btn(label: string, href: string) {
  return `<a href="${href}" style="display:inline-block;margin-top:16px;padding:14px 28px;
    background:linear-gradient(135deg,#0b4a7d,#1565a8);color:#ffffff;font-size:14px;
    font-weight:800;border-radius:12px;text-decoration:none;">${label} →</a>`;
}

// ── Booking confirmed → guest ─────────────────────────────────────────────────
export async function emailBookingConfirmed(opts: {
  to:          string;
  guestName:   string;
  venueName:   string;
  eventDate:   string;
  timeSlot:    string;
  totalAmount: number;
  bookingId:   string;
}) {
  const body = `
    <div style="margin-bottom:4px;">${pill("✅ Booking Confirmed", "#16a34a")}</div>
    ${h1("Your booking is confirmed!")}
    ${para(`Hi ${escapeHtml(opts.guestName)}, the host has confirmed your booking and reports checking the transfer against their bank statement. Citiviser does not receive or verify the funds. Confirm the exact event time directly with the host if it is not listed below.`)}
    ${table([
      ["Venue",       opts.venueName],
      ["Date",        opts.eventDate],
      ...(opts.timeSlot ? [["Time Slot", opts.timeSlot] as [string, string]] : []),
      ["Total",       `₹${opts.totalAmount.toLocaleString("en-IN")}`],
      ["Booking ID",  opts.bookingId.slice(0, 12)],
    ])}
    ${btn("View My Bookings", `${BASE_URL}/guest`)}
  `;
  await sendEmail(opts.to, `✅ Booking Confirmed — ${escapeHtml(opts.venueName)}`, shell("Booking Confirmed", body));
}

// ── UTR submitted → venue owner ───────────────────────────────────────────────
export async function emailUtrReceived(opts: {
  to:          string;
  ownerName:   string;
  guestName:   string;
  venueName:   string;
  eventDate:   string;
  utr:         string;
  totalAmount: number;
}) {
  const body = `
    <div style="margin-bottom:4px;">${pill("🔄 UTR Received", "#0b4a7d")}</div>
    ${h1("New UTR awaiting verification")}
    ${para(`Hi ${escapeHtml(opts.ownerName)}, a guest has submitted a UPI UTR for their booking at ${escapeHtml(opts.venueName)}.`)}
    ${table([
      ["Guest",       opts.guestName],
      ["Venue",       opts.venueName],
      ["Date",        opts.eventDate],
      ["UTR Number",  opts.utr],
      ["Amount",      `₹${opts.totalAmount.toLocaleString("en-IN")}`],
    ])}
    ${para("Please check the submitted UTR against your own bank statement. The UTR is a guest-supplied reference, not proof of payment. Confirm the booking only after you verify the transfer.")}
    ${btn("View Bookings", `${BASE_URL}/host/bookings`)}
  `;
  await sendEmail(opts.to, `🔄 UTR Submitted — Verify Payment for ${escapeHtml(opts.venueName)}`, shell("UTR Received", body));
}

// ── New booking created → owner ───────────────────────────────────────────────
export async function emailNewBooking(opts: {
  to:          string;
  ownerName:   string;
  guestName:   string;
  venueName:   string;
  eventDate:   string;
  guestPhone:  string;
  totalAmount: number;
}) {
  const body = `
    <div style="margin-bottom:4px;">${pill("📅 New Booking", "#f26b21")}</div>
    ${h1("You have a new booking inquiry")}
    ${para(`Hi ${escapeHtml(opts.ownerName)}, someone has submitted an event inquiry for your venue on Citiviser. This is not a confirmed booking.`)}
    ${table([
      ["Guest",      opts.guestName],
      ["Phone",      opts.guestPhone],
      ["Venue",      opts.venueName],
      ["Event Date", opts.eventDate],
      ["Amount",     `₹${opts.totalAmount.toLocaleString("en-IN")}`],
    ])}
    ${para("Review the inquiry and send a quote if you wish. If the guest later pays the quoted advance directly to you and submits a UTR, check your own bank statement before confirming.")}
    ${btn("Track Bookings", `${BASE_URL}/host/bookings`)}
  `;
  await sendEmail(opts.to, `📅 New Booking — ${escapeHtml(opts.venueName)} on ${escapeHtml(opts.eventDate)}`, shell("New Booking", body));
}

// ── Booking cancelled → owner ─────────────────────────────────────────────────
export async function emailBookingCancelled(opts: {
  to:          string;
  ownerName:   string;
  guestName:   string;
  venueName:   string;
  eventDate:   string;
  reason:      string;
}) {
  const body = `
    <div style="margin-bottom:4px;">${pill("❌ Booking Cancelled", "#dc2626")}</div>
    ${h1("A booking was cancelled")}
    ${para(`Hi ${escapeHtml(opts.ownerName)}, a guest has cancelled their booking at ${escapeHtml(opts.venueName)}.`)}
    ${table([
      ["Guest",   opts.guestName],
      ["Venue",   opts.venueName],
      ["Date",    opts.eventDate],
      ["Reason",  opts.reason],
    ])}
    ${para("The slot is now available again for new bookings.")}
    ${btn("View Listings", `${BASE_URL}/host/listings`)}
  `;
  await sendEmail(opts.to, `❌ Booking Cancelled — ${escapeHtml(opts.venueName)}`, shell("Booking Cancelled", body));
}

// ── Venue approved → owner ────────────────────────────────────────────────────
export async function emailVenueApproved(opts: {
  to:           string;
  ownerName:    string;
  venueName:    string;
  venueSlug:    string;
}) {
  const body = `
    <div style="margin-bottom:4px;">${pill("🎉 Venue Live!", "#16a34a")}</div>
    ${h1("Your venue is now live on Citiviser!")}
    ${para(`Hi ${escapeHtml(opts.ownerName)}, <strong>${escapeHtml(opts.venueName)}</strong> has been approved for publication and is now visible. This review is not an onsite inspection or verification of property ownership or identity.`)}
    ${para("Share the listing with guests. Confirm all details and availability directly with them.")}
    ${btn("View Your Listing", `${BASE_URL}/venues/${encodeURIComponent(opts.venueSlug)}`)}
  `;
  await sendEmail(opts.to, `🎉 Your Venue is Live — ${escapeHtml(opts.venueName)}`, shell("Venue Approved", body));
}

// ── Venue rejected → owner ────────────────────────────────────────────────────
export async function emailVenueRejected(opts: {
  to:        string;
  ownerName: string;
  venueName: string;
  reason:    string;
}) {
  const body = `
    <div style="margin-bottom:4px;">${pill("⚠️ Listing Rejected", "#d97706")}</div>
    ${h1("Your listing needs changes")}
    ${para(`Hi ${escapeHtml(opts.ownerName)}, unfortunately <strong>${escapeHtml(opts.venueName)}</strong> was not approved for the following reason:`)}
    <div style="padding:14px 18px;background:#fef3c7;border-left:4px solid #f59e0b;
      border-radius:8px;margin:16px 0;font-size:14px;color:#92400e;font-weight:600;">
      ${escapeHtml(opts.reason)}
    </div>
    ${para("Please update your listing and resubmit. Common issues: low-quality description, missing photos, or incomplete location details.")}
    ${btn("Update Listing", `${BASE_URL}/host/listings`)}
  `;
  await sendEmail(opts.to, `⚠️ Listing Rejected — ${escapeHtml(opts.venueName)}`, shell("Listing Rejected", body));
}
