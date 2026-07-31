// lib/validation.ts — Centralised input validation helpers
//
// Re-exports zod plus a small set of common schemas used across
// server actions and API routes. Every user-supplied string MUST
// be checked with one of these schemas before it reaches the DB
// or an external API.
//
// Why this file exists:
//   • The previous codebase had Zod schemas inline in each action,
//     which made them inconsistent and easy to forget.
//   • Some actions had NO validation at all (formData.get("x") as
//     any) and that surfaced as mass-assignment bugs.
//   • Centralising here gives us a single place to add extra checks
//     (rate-limit by IP, length caps, profanity filters, etc.).

import { z } from "zod";

// ── Primitive helpers ──────────────────────────────────────────────────────
const trimmed = (max: number) =>
  z.string().trim().max(max, `Too long (max ${max} characters)`);

const email = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email")
  .max(254, "Email too long");

const phoneIndia = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Invalid 10-digit Indian mobile number");

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const positiveInt = z.coerce.number().int().positive();

const url = z
  .string()
  .trim()
  .max(2048, "URL too long")
  .refine(
    (s) => /^https?:\/\//i.test(s),
    "URL must start with http:// or https://"
  );

// ── Common schemas ─────────────────────────────────────────────────────────
export const Schemas = {
  email,
  phoneIndia,
  isoDate,
  positiveInt,
  url,

  // User identifier from a verified Firebase ID token.
  uid: trimmed(128).min(1, "uid required"),

  // Free-form short string (e.g. name, city, slug).
  short: (max = 80) => trimmed(max),

  // Free-form long string (e.g. description, blog body).
  long:  (max = 5000) => trimmed(max),

  // Slug for URLs.
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug (lowercase a-z, 0-9, hyphens)"),

  // Indian PIN code.
  pincode: z.string().trim().regex(/^\d{6}$/, "Invalid 6-digit PIN code"),

  // Currency amount in INR (rupees, no paisa).
  inr: z.coerce.number().min(0).max(10_000_000),

  // UPI ID for payments.
  upiId: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,}@[a-z]{2,}$/i, "Invalid UPI ID"),

  // 12-character alphanumeric UTR (RBI UTR format).
  utr: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{12}$/, "UTR must be exactly 12 alphanumeric characters"),
};

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Validate FormData against a schema. Returns either the typed data
 * or a {success: false, error} that the caller can return directly.
 */
export function parseForm<T extends z.ZodTypeAny>(
  schema: T,
  formData: FormData
): { success: true; data: z.infer<T> } | { success: false; error: string } {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of formData.entries()) obj[k] = v;
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }
  return { success: true, data: parsed.data as z.infer<T> };
}

/** Validate a JSON request body against a schema. */
export async function parseJson<T extends z.ZodTypeAny>(
  schema: T,
  request: Request
): Promise<
  | { success: true; data: z.infer<T> }
  | { success: false; error: string; status: number }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { success: false, error: "Invalid JSON body", status: 400 };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
      status: 400,
    };
  }
  return { success: true, data: parsed.data as z.infer<T> };
}

// ── Domain schemas (reusable across actions) ───────────────────────────────

export const VenueInput = z.object({
  propertyName:     Schemas.short(120),
  description:      Schemas.long(2000),
  category:         z.enum(["Banquet Hall", "Farmhouse", "Resort", "Conference Room",
                            "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel", "Other"]),
  listingType:      z.enum(["Venue", "Stay"]),
  location:         Schemas.short(300),
  city:             Schemas.short(80),
  state:            Schemas.short(80),
  pincode:          Schemas.pincode,
  price:            Schemas.inr,
  advancePercentage: z.coerce.number().min(1).max(100).default(20),
  minGuestCapacity:  z.coerce.number().min(1).default(1),
  maxGuestCapacity:  z.coerce.number().min(1),
  amenities:         z.array(z.string().trim().max(60)).min(1, "Select at least one amenity").max(40),
  ownerUid:          Schemas.uid,
  ownerEmail:        Schemas.email,
  ownerName:         Schemas.short(120),
  ownerPhone:        phoneIndia,
  upiId:             Schemas.upiId,
});

export const BookingInput = z.object({
  venueId:         Schemas.uid,
  guestUid:        Schemas.uid,
  guestName:       Schemas.short(120),
  guestEmail:      Schemas.email,
  guestPhone:      phoneIndia,
  eventDate:       Schemas.isoDate,
  timeSlot:        z.string().trim().min(1).max(20),
  guestCount:      positiveInt,
  eventType:       Schemas.short(80),
  specialRequests: Schemas.long(2000).optional(),
});

export const UTRInput = z.object({
  leadId:   Schemas.uid,
  venueId:  Schemas.uid,
  utr:      Schemas.utr,
  guestUid: Schemas.uid,
});

export const LeadInput = z.object({
  venueId:    Schemas.uid,
  guestName:  Schemas.short(120),
  guestEmail: Schemas.email,
  guestPhone: phoneIndia,
  eventDate:  Schemas.isoDate,
  guestCount: positiveInt,
  eventType:  Schemas.short(80),
  message:    Schemas.long(2000).optional(),
  timeSlot:   z.string().trim().max(20).optional(),
});

export const BlogInput = z.object({
  title:       Schemas.short(160),
  excerpt:     Schemas.short(300),
  body:        Schemas.long(50000),
  category:    Schemas.short(60),
  coverImage:  z.string().trim().url().max(2048).optional().or(z.literal("")),
  tags:        z.string().trim().max(500).optional(),
  authorUid:   Schemas.uid,
  authorName:  Schemas.short(120),
  authorEmail: Schemas.email.optional().or(z.literal("")),
  authorPhoto: z.string().trim().url().max(2048).optional().or(z.literal("")),
});

export { z };
