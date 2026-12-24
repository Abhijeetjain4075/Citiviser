// lib/utils.ts — shared utilities
import { type ClassValue, clsx } from "clsx";
import { twMerge }               from "tailwind-merge";
import slugify                   from "slugify";
import { PLATFORM_ADVANCE_PERCENTAGE } from "@/lib/bookingPolicy";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function makeSlug(text: string): string {
  return slugify(text, { lower: true, strict: true, trim: true });
}

// Today's date in Asia/Kolkata (the market's timezone). UTC midnight is
// 05:30 IST — using toISOString() bans "today" for the first 5.5 hours
// of every Indian morning on min={} date inputs.
export function todayIST(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts; // YYYY-MM-DD
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style:    "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "long", year: "numeric",
  }).format(d);
}

export function formatDateShort(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric",
  }).format(d);
}

export function calcReadTime(body: string): number {
  const words = body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function truncate(str: string, n: number): string {
  return str.length > n ? str.slice(0, n - 1) + "…" : str;
}

export function getInitials(name: string): string {
  return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
}

// FIX P0-2: Old regex ^\d{12}$ rejected UTRs from HDFC, ICICI, Axis, Kotak,
// and IDFC banks which include letters (e.g. "HDFC0123456789").
// RBI UTR format is 12 alphanumeric characters — digits OR letters.
export function isValidUTR(utr: string): boolean {
  return /^[a-zA-Z0-9]{12}$/i.test(utr.trim());
}

// Canonical ledger form: UTRs are case-insensitive bank references.
// Every write/read against utrLedger MUST go through this first, or
// "abcd…12" and "ABCD…12" occupy two keys and replay protection fails.
export function canonicalUtr(utr: string): string {
  return utr.trim().toUpperCase();
}

// Client-generated retry key for inquiry creation and guest cancellation.
// The same key on a retry must return the original result, so it is stored on
// the row and never derived from mutable business data.
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,100}$/;

export function isValidIdempotencyKey(value: string | null | undefined): value is string {
  return typeof value === "string" && IDEMPOTENCY_KEY_PATTERN.test(value);
}

export function calcBookingAmounts(totalAmount: number) {
  // Single source of truth for the split (lib/bookingPolicy.ts) — the same
  // constant submitUTR stores, so the ledger and the helper cannot drift.
  const advanceAmount = Math.round((totalAmount * PLATFORM_ADVANCE_PERCENTAGE) / 100);
  const balanceAmount = totalAmount - advanceAmount;
  // FIX: platformFee was calculated at 10% (totalAmount * 0.10) but
  // types/index.ts declares `type SystemPlatformFee = 0` — meaning Citiviser's
  // stated policy is zero platform commission. The 10% figure was never being
  // stored in booking documents (it was silently discarded in booking.ts), which
  // created a silent accounting contradiction. Set to 0 to match the declared type.
  // If the business model changes to charge a fee in future, update both this value
  // AND the SystemPlatformFee type in types/index.ts together.
  const platformFee = 0;
  return { advanceAmount, balanceAmount, platformFee };
}

// NOTE: getRefundAmount() was removed here — confirmed dead code, never
// imported anywhere. cancelBooking() in app/actions/booking.ts has its own
// refund calculation using the actual stored booking.advanceAmount, which
// is the correct source of truth (this function recomputed from a
// hardcoded 20% assumption that would have silently diverged from a
// real per-venue advancePercentage if that field is ever actually varied).

export function timeAgo(date: string | Date): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60)    return "just now";
  if (seconds < 3600)  return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)}d ago`;
  return formatDateShort(date);
}

export const AMENITY_ICONS: Record<string, string> = {
  "Parking":       "🚗",
  "AC":            "❄️",
  "Catering":      "🍽️",
  "DJ Setup":      "🎵",
  "Pool":          "🏊",
  "WiFi":          "📶",
  "Power Backup":  "⚡",
  "Security":      "🔒",
  "Decor":         "🌸",
  "Projector":     "📽️",
  "Lawn":          "🌿",
  "Stage":         "🎭",
  "Valet":         "🚘",
  "Bar":           "🥂",
  "CCTV":          "📷",
  "Changing Room": "🚪",
  "Bridal Suite":  "💍",
};

export { INDIAN_CITIES } from "./cityRouteAllowlist";

export const VENUE_CATEGORIES = [
  "Banquet Hall", "Farmhouse", "Resort", "Conference Room",
  "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel", "Other",
];

export const EVENT_TYPES = [
  "Wedding", "Reception", "Birthday Party", "Corporate Event",
  "Conference", "Product Launch", "Anniversary", "Engagement",
  "Baby Shower", "Farewell", "Other",
];
