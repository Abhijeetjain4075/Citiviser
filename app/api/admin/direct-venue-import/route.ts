// app/api/admin/direct-venue-import/route.ts
//
// Direct Postgres upsert for venues (bypasses Drizzle's jsonb
// serialization quirk). Pulls from Firestore, maps the fields,
// and INSERTs using raw SQL with properly-formatted JSON.

import { NextRequest, NextResponse } from "next/server";
import { cert, initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import postgres from "postgres";

export const runtime = "nodejs";
export const maxDuration = 300;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

function tsToDate(v: any): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === "string") { const d = new Date(v); return isNaN(d.getTime()) ? null : d; }
  if (typeof v === "object" && typeof v.toDate === "function") { try { return v.toDate(); } catch { return null; } }
  if (typeof v === "number") return new Date(v);
  return null;
}

const VENUE_CATEGORIES = new Set([
  "Banquet Hall","Farmhouse","Resort","Conference Room","Marriage Garden",
  "Homestay","Rooftop","Lawn","Hotel","Other",
]);
const VENUE_STATUSES = new Set([
  "draft","pending","published","rejected","inactive","deleted","unclaimed",
]);
const VENUE_CANCEL = new Set([
  "Flexible","Moderate","Strict","Non-Refundable",
]);
const VENUE_RULE_STATUSES = new Set([
  "Allowed","Not Allowed","With Permission","Paid Extra",
]);

function pickEnum<T extends string>(v: any, allow: Set<T>, fallback: T | null): T | null {
  if (v == null) return fallback;
  return allow.has(v as T) ? (v as T) : fallback;
}

async function main() {
  const projectId   = process.env.FIREBASE_ADMIN_PROJECT_ID!;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL!;
  const privateKey  = (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  const databaseURL = process.env.FIREBASE_ADMIN_DATABASE_URL ?? `https://${projectId}.firebaseio.com`;
  if (!getApps().length) initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), databaseURL });
  const fs  = getFirestore(getApps()[0]!);
  const url = process.env.DATABASE_URL!;
  const sql = postgres(url, { max: 1 });

  // Force the schema in case Drizzle's autogen created a different shape
  await sql`
    ALTER TABLE venues
    ADD COLUMN IF NOT EXISTS "listing_type" text,
    ADD COLUMN IF NOT EXISTS "price_unit" text,
    ADD COLUMN IF NOT EXISTS "short_desc" text,
    ADD COLUMN IF NOT EXISTS "rules" jsonb DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS "cancellation_policy" text,
    ADD COLUMN IF NOT EXISTS "seo_title" text,
    ADD COLUMN IF NOT EXISTS "seo_description" text,
    ADD COLUMN IF NOT EXISTS "seo_keywords" jsonb DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS "house_rules" jsonb
  `;

  // Pull all Firestore venues
  const snap = await fs.collection("venues").get();
  const total = snap.size;
  let migrated = 0, failed = 0;
  const errors: string[] = [];

  for (const doc of snap.docs) {
    const id = doc.id;
    const d = doc.data() ?? {};
    try {
      const validCats = ["Banquet Hall","Farmhouse","Resort","Conference Room","Marriage Garden","Homestay","Rooftop","Lawn","Hotel","Other"] as const;
      const validStatuses = ["draft","pending","published","rejected","inactive","deleted","unclaimed"] as const;

      const images    = Array.isArray(d.images) ? d.images : [];
      const amenities = Array.isArray(d.amenities) ? d.amenities : [];
      const rules     = Array.isArray(d.rules) ? d.rules : [];
      const seoKw     = Array.isArray(d.seoKeywords) ? d.seoKeywords : (Array.isArray(d.tags) ? d.tags : []);

      // Use parameterized SQL; pass arrays as JSON strings.
      await sql`
        INSERT INTO venues (
          id, slug, listing_type, property_name, property_type, address, city, state, country, pincode,
          lat, lng, price, min_guest_capacity, max_guest_capacity, description, cover_image,
          images, amenities, rules, owner_uid, owner_name, owner_phone, owner_email, host_upi_id,
          status, verified, featured, cancellation_policy, seo_title, seo_description, seo_keywords,
          created_at, updated_at, schema_version
        ) VALUES (
          ${id},
          ${d.slug ?? id},
          ${d.listingType ?? "Venue"},
          ${d.propertyName ?? d.name ?? "Unnamed"},
          ${pickEnum(d.propertyType ?? d.category, VENUE_CATEGORIES, "Other")},
          ${d.address ?? d.location ?? null},
          ${d.city ?? null},
          ${d.state ?? null},
          ${d.country ?? "India"},
          ${d.pincode ?? null},
          ${d.lat ?? null},
          ${d.lng ?? null},
          ${String(d.price ?? 0)},
          ${d.minGuestCapacity ?? null},
          ${d.maxGuestCapacity ?? d.capacity ?? null},
          ${d.description ?? null},
          ${d.coverImage ?? (Array.isArray(d.images) && d.images[0]) ?? null},
          ${JSON.stringify(images)}::jsonb,
          ${JSON.stringify(amenities)}::jsonb,
          ${JSON.stringify(rules)}::jsonb,
          ${d.ownerUid ?? null},
          ${d.ownerName ?? null},
          ${d.ownerPhone ?? null},
          ${d.ownerEmail ?? null},
          ${d.hostUpiId ?? d.ownerUpiId ?? null},
          ${pickEnum(d.status, VENUE_STATUSES, "pending")},
          ${d.verified === true},
          ${d.featured === true},
          ${pickEnum(d.cancellationPolicy, VENUE_CANCEL, "Moderate")},
          ${d.seoTitle ?? null},
          ${d.seoDescription ?? null},
          ${JSON.stringify(seoKw)}::jsonb,
          ${tsToDate(d.createdAt) ?? sql`now()`},
          ${tsToDate(d.updatedAt) ?? sql`now()`},
          ${2}
        )
        ON CONFLICT (id) DO UPDATE SET
          listing_type = EXCLUDED.listing_type,
          property_name = EXCLUDED.property_name,
          property_type = EXCLUDED.property_type,
          address = EXCLUDED.address,
          city = EXCLUDED.city,
          state = EXCLUDED.state,
          country = EXCLUDED.country,
          pincode = EXCLUDED.pincode,
          lat = EXCLUDED.lat,
          lng = EXCLUDED.lng,
          price = EXCLUDED.price,
          description = EXCLUDED.description,
          cover_image = EXCLUDED.cover_image,
          images = EXCLUDED.images,
          amenities = EXCLUDED.amenities,
          rules = EXCLUDED.rules,
          owner_uid = EXCLUDED.owner_uid,
          owner_name = EXCLUDED.owner_name,
          owner_phone = EXCLUDED.owner_phone,
          owner_email = EXCLUDED.owner_email,
          host_upi_id = EXCLUDED.host_upi_id,
          status = EXCLUDED.status,
          verified = EXCLUDED.verified,
          featured = EXCLUDED.featured,
          updated_at = now()
      `;
      migrated++;
    } catch (err: any) {
      failed++;
      if (errors.length < 10) errors.push(`[${id}] ${err.message ?? String(err)} | cause: ${err.cause?.message ?? ""}`);
    }
  }

  await sql.end();
  return { total, migrated, failed, errors };
}

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const result = await main();
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? String(err), cause: err.cause?.message ?? "" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
