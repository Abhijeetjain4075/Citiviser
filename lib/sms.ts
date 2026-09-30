import "server-only";
// lib/sms.ts — SMS via Fast2SMS (India-focused, free credits on sign-up)
// Sign up at fast2sms.com → API → Dev API → copy your API key
// Free tier: ~30 SMS free credits after KYC. Top up as needed (~₹0.25/SMS).
// Add FAST2SMS_API_KEY to Vercel environment variables.
//
// NOTE: Fast2SMS requires a Transactional Route (route: "q") for OTPs/alerts.
// The "Promotional" route (route: "p") does not work for service messages.
// For bulk, you can also use the DLT route once DLT registration is done.

const API_KEY  = process.env.FAST2SMS_API_KEY ?? "";
const ENDPOINT = "https://www.fast2sms.com/dev/bulkV2";

// ── Sanitise Indian mobile numbers ────────────────────────────────────────────
function sanitisePhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0"))  return digits.slice(1);
  return null; // invalid
}

// ── Core send helper ──────────────────────────────────────────────────────────
async function sendSms(phone: string, message: string): Promise<void> {
  if (!API_KEY) return; // gracefully skip when env var not set

  const mobile = sanitisePhone(phone);
  if (!mobile) return; // invalid phone — skip silently

  await fetch(ENDPOINT, {
    method:  "POST",
    headers: {
      "authorization": API_KEY,
      "Content-Type":  "application/json",
    },
    body: JSON.stringify({
      route:    "q",         // Transactional (non-promotional)
      message,
      language: "english",
      flash:    0,
      numbers:  mobile,
    }),
  });
  // Non-critical: SMS failure never blocks the main booking/venue flow
}

// ── SMS templates (keep under 160 chars for a single SMS segment) ─────────────

export async function smsBookingConfirmed(opts: {
  phone:      string;
  guestName:  string;
  venueName:  string;
  eventDate:  string;
}) {
  const msg = `Hi ${opts.guestName.split(" ")[0]}, your booking at ${opts.venueName} on ${opts.eventDate} is CONFIRMED! Check details at citiviser.vercel.app/guest -Citiviser`;
  await sendSms(opts.phone, msg.slice(0, 160));
}

export async function smsNewBooking(opts: {
  phone:      string;
  ownerName:  string;
  venueName:  string;
  guestName:  string;
  eventDate:  string;
}) {
  const msg = `Hi ${opts.ownerName.split(" ")[0]}, new inquiry for ${opts.venueName} on ${opts.eventDate} by ${opts.guestName.split(" ")[0]}. Check citiviser.vercel.app/host/bookings -Citiviser`;
  await sendSms(opts.phone, msg.slice(0, 160));
}

export async function smsUtrReceived(opts: {
  phone:     string;
  ownerName: string;
  utr:       string;
  venueName: string;
}) {
  const msg = `Hi ${opts.ownerName.split(" ")[0]}, UTR ${opts.utr} received for ${opts.venueName}. Verify payment & confirm at citiviser.vercel.app/host/bookings -Citiviser`;
  await sendSms(opts.phone, msg.slice(0, 160));
}

export async function smsVenueApproved(opts: {
  phone:     string;
  ownerName: string;
  venueName: string;
}) {
  const msg = `Hi ${opts.ownerName.split(" ")[0]}, your listing "${opts.venueName}" is approved for publication on Citiviser. Confirm details with guests. citiviser.vercel.app/host/listings -Citiviser`;
  await sendSms(opts.phone, msg.slice(0, 160));
}

export async function smsVenueRejected(opts: {
  phone:     string;
  ownerName: string;
  venueName: string;
}) {
  const msg = `Hi ${opts.ownerName.split(" ")[0]}, your listing "${opts.venueName}" needs updates before it can go live. See details at citiviser.vercel.app/host/listings -Citiviser`;
  await sendSms(opts.phone, msg.slice(0, 160));
}

export async function smsBookingCancelled(opts: {
  phone:     string;
  name:      string;
  venueName: string;
  eventDate: string;
}) {
  const msg = `Hi ${opts.name.split(" ")[0]}, booking for ${opts.venueName} on ${opts.eventDate} has been CANCELLED. Questions? Email citiviser@gmail.com -Citiviser`;
  await sendSms(opts.phone, msg.slice(0, 160));
}
