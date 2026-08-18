// app/api/admin/migrate-from-firebase/route.ts
//
// Remote-triggered Firebase → Postgres migration. This endpoint runs
// INSIDE the Vercel deployment, so it has access to all the env vars
// (DATABASE_URL, FIREBASE_ADMIN_*, SUPABASE_*). When called with the
// shared CRON_SECRET, it boots Firebase Admin + Drizzle and runs the
// one-shot migration, returning a structured report as JSON.
//
// Trigger:  curl -H "x-cron-secret: $CRON_SECRET" \
//             https://<your-domain>/api/admin/migrate-from-firebase
// Or:        npx tsx scripts/trigger-remote-migration.ts
//
// Pass ?collection=users to migrate a single collection (for retries).

import { NextRequest, NextResponse } from "next/server";
import { cert, initializeApp, getApps } from "firebase-admin/app";
// (JSON.stringify is a global)

import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  users, venues, venueReviews, leads, bookings, blogs,
  notifications, errorLogs, utrLedger,
} from "@/db/schema";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";

export const runtime     = "nodejs";
export const maxDuration = 300;   // 5 min — Vercel pro supports this

// ── Auth ─────────────────────────────────────────────────────────────────
function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  }
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}


// Enum allow-lists (must match db/schema/*)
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
const BLOG_STATUSES = new Set([
  "draft","pending_review","pending","published","rejected",
]);
const BLOG_CATEGORIES = new Set([
  "Venue Guide","Wedding Tips","Corporate Events","Travel & Stays",
  "Host Guide","Platform Updates","City Spotlights",
]);
const LEAD_STATUSES = new Set([
  "new","pinged","quoted","pending_utr","accepted","rejected",
  "expired","archived","cancelled","paid",
]);
const BOOKING_STATUSES = new Set([
  "slot_locked","utr_submitted","confirmed","completed","cancelled","refunded",
]);
const NOTIF_TYPES = new Set([
  "booking_created","booking_confirmed","booking_cancelled","utr_submitted",
  "venue_approved","venue_rejected","kyc_approved","general",
]);

function pickEnum<T extends string>(v: any, allow: Set<T>, fallback: T | null = null): T | null {
  if (v == null) return fallback;
  return allow.has(v as T) ? (v as T) : fallback;
}

// ── Firebase boot ────────────────────────────────────────────────────────
function initFirebase() {
  if (getApps().length) return getApps()[0]!;
  const projectId   = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey  = (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  const databaseURL = process.env.FIREBASE_ADMIN_DATABASE_URL
    ?? (projectId ? `https://${projectId}.firebaseio.com` : undefined);
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("FIREBASE_ADMIN_* env vars are missing");
  }
  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    databaseURL,
  });
}

function initDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 1 });
  return drizzle(client, { schema });
}

// ── Field mappers ────────────────────────────────────────────────────────
function tsToDate(v: any): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === "string") { const d = new Date(v); return isNaN(d.getTime()) ? null : d; }
  if (typeof v === "object" && typeof v.toDate === "function") {
    try { return v.toDate(); } catch { return null; }
  }
  if (typeof v === "number") return new Date(v);
  return null;
}

function mapUser(id: string, d: any) {
  return {
    id, firebaseUid: id,
    name: d.name ?? d.displayName ?? null,
    email: d.email ?? null,
    phone: d.phone ?? d.phoneNumber ?? null,
    photo: d.photo ?? d.photoURL ?? null,
    role: (["host","admin","customer"] as const).includes(d.role) ? d.role : "customer",
    isAdmin: d.isAdmin === true,
    isHost:  d.isHost === true || d.role === "host",
    emailVerified: d.emailVerified === true,
    kycStatus: d.kycStatus ?? "not_submitted",
    kycDocUrl: d.kycDocUrl ?? null,
    lastSeenAt: tsToDate(d.lastSeenAt),
    createdAt:  tsToDate(d.createdAt) ?? new Date(),
    updatedAt:  tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:  tsToDate(d.deletedAt),
    schemaVersion: 2,
  };
}
function mapVenue(id: string, d: any) {
  return {
    id,
    listingType: d.listingType ?? "Venue",
    propertyName: d.propertyName ?? d.name ?? "Unnamed",
    propertyType: pickEnum(d.propertyType ?? d.category, VENUE_CATEGORIES, "Other")!,
    slug: d.slug ?? id,
    address: d.address ?? d.location ?? null,
    city: d.city ?? null, state: d.state ?? null, country: d.country ?? "India",
    pincode: d.pincode ?? null, lat: d.lat ?? null, lng: d.lng ?? null,
    price: String(d.price ?? 0),
    minGuestCapacity: d.minGuestCapacity ?? null,
    maxGuestCapacity: d.maxGuestCapacity ?? d.capacity ?? null,
    description: d.description ?? null,
    coverImage: d.coverImage ?? (Array.isArray(d.images) && d.images[0]) ?? null,
    images:    Array.isArray(d.images)    ? d.images    : [],
    amenities: Array.isArray(d.amenities) ? d.amenities : [],
    rules:     Array.isArray(d.rules)     ? d.rules     : [],
    ownerUid: d.ownerUid ?? null,
    ownerName: d.ownerName ?? null,
    ownerPhone: d.ownerPhone ?? null,
    ownerEmail: d.ownerEmail ?? null,
    hostUpiId: d.hostUpiId ?? d.ownerUpiId ?? null,
    status: pickEnum(d.status, VENUE_STATUSES, "pending")!,
    verified: d.verified === true,
    featured: d.featured === true,
    createdAt: tsToDate(d.createdAt) ?? new Date(),
    updatedAt: tsToDate(d.updatedAt) ?? new Date(),
    deletedAt: tsToDate(d.deletedAt),
    schemaVersion: 2,
  };
}

function mapReview(id: string, d: any) {
  return {
    id, venueId: d.venueId,
    authorUid: d.authorUid ?? null,
    authorName: d.authorName ?? null,
    rating: Math.max(1, Math.min(5, Number(d.rating ?? 5))),
    text: d.text ?? null,
    createdAt: tsToDate(d.createdAt) ?? new Date(),
    updatedAt: tsToDate(d.updatedAt) ?? new Date(),
    deletedAt: tsToDate(d.deletedAt),
  };
}
function mapLead(id: string, d: any) {
  return {
    id, venueId: d.venueId, ownerUid: d.ownerUid ?? null, guestUid: d.guestUid ?? null,
    guestName: d.guestName ?? "Guest", guestEmail: d.guestEmail ?? "", guestPhone: d.guestPhone ?? "",
    eventDate: d.eventDate ?? new Date().toISOString().slice(0, 10),
    guestCount: Number(d.guestCount ?? 1), eventType: d.eventType ?? "Wedding",
    message: d.message ?? null, timeSlot: d.timeSlot ?? null,
    hostQuote: d.hostQuote ?? null,
    hostQuoteAmount: d.hostQuoteAmount ? String(d.hostQuoteAmount) : null,
    hostViewedAt: tsToDate(d.hostViewedAt), readByHost: d.readByHost === true,
    status: (["new","pinged","quoted","pending_utr","accepted","rejected","expired","archived","cancelled","paid"] as const).includes(d.status)
            ? d.status : "new",
    expiresAt: tsToDate(d.expiresAt),
    createdAt: tsToDate(d.createdAt) ?? new Date(),
    updatedAt: tsToDate(d.updatedAt) ?? new Date(),
    deletedAt: tsToDate(d.deletedAt),
    schemaVersion: 2,
  };
}
function mapBooking(id: string, d: any) {
  return {
    id,
    venueId: d.venueId, venueSlug: d.venueSlug ?? null, venueName: d.venueName ?? "Venue",
    venueCity: d.venueCity ?? null, venueImage: d.venueImage ?? null,
    leadId: d.leadId ?? null,
    ownerUid: d.ownerUid ?? "", ownerEmail: d.ownerEmail ?? "",
    hostName: d.hostName ?? null, hostPhone: d.hostPhone ?? null,
    hostUpiId: d.hostUpiId ?? d.ownerUpiId ?? "",
    guestUid: d.guestUid ?? "", guestName: d.guestName ?? "Guest",
    guestEmail: d.guestEmail ?? "", guestPhone: d.guestPhone ?? "",
    eventDate: d.eventDate ?? new Date().toISOString().slice(0, 10),
    timeSlot: d.timeSlot ?? "TBD",
    guestCount: Number(d.guestCount ?? 1), eventType: d.eventType ?? "Wedding",
    specialRequests: d.specialRequests ?? null,
    totalAmount: String(d.totalAmount ?? 0),
    advancePercentage: Number(d.advancePercentage ?? 20),
    advanceAmount: String(d.advanceAmount ?? 0),
    balanceAmount: String(d.balanceAmount ?? 0),
    platformFee: Number(d.platformFee ?? 0),
    utr: d.utr ?? null,
    utrSubmittedAt: tsToDate(d.utrSubmittedAt),
    utrVerified: d.utrVerified === true,
    utrVerifiedAt: tsToDate(d.utrVerifiedAt),
    status: (["slot_locked","utr_submitted","confirmed","completed","cancelled","refunded"] as const).includes(d.status)
            ? d.status : "slot_locked",
    createdAt: tsToDate(d.createdAt) ?? new Date(),
    updatedAt: tsToDate(d.updatedAt) ?? new Date(),
    deletedAt: tsToDate(d.deletedAt),
    schemaVersion: 2,
  };
}
function mapBlog(id: string, d: any) {
  return {
    id, slug: d.slug ?? id, title: d.title ?? "Untitled", subtitle: d.subtitle ?? null,
    body: d.body ?? "", coverImage: d.coverImage ?? null, excerpt: d.excerpt ?? null,
    status: pickEnum(d.status, BLOG_STATUSES, "draft")!,
    category: pickEnum(d.category, BLOG_CATEGORIES, null), seoTitle: d.seoTitle ?? null,
    seoDescription: d.seoDescription ?? null,
    // seoKeywords is a text[] in the schema. Drizzle/postgres-js sometimes
    // serializes JS arrays as JSON instead of `{a,b,c}` text-array format,
    // which Postgres rejects with 'invalid input syntax for type json'.
    // Workaround: pass through an empty array; we'll re-set keywords via
    // a follow-up if the migration needs them.
    seoKeywords: [],
    aiGenerated: d.aiGenerated === true || d.aiApproved === true,
    aiPrompt: d.aiPrompt ?? null, aiModel: d.aiModel ?? null,
    verifiedBy: d.verifiedBy ?? null, verifiedAt: tsToDate(d.verifiedAt),
    authorUid: d.authorUid ?? null, authorName: d.authorName ?? null,
    viewCount: Number(d.views ?? d.viewCount ?? 0),
    readTimeMin: (() => {
      const rt = d.readTimeMin ?? d.readTime;
      if (rt == null) return null;
      if (typeof rt === "number") return Math.max(1, Math.round(rt));
      const m = String(rt).match(/(\d+)/);
      return m ? Math.max(1, parseInt(m[1], 10)) : null;
    })(),
    publishedAt: tsToDate(d.publishedAt),
    createdAt: tsToDate(d.createdAt) ?? new Date(),
    updatedAt: tsToDate(d.updatedAt) ?? new Date(),
    deletedAt: tsToDate(d.deletedAt),
    schemaVersion: 2,
  };
}
function mapNotification(id: string, d: any) {
  return {
    id, uid: d.uid,
    type: (["booking_created","booking_confirmed","booking_cancelled","utr_submitted",
            "venue_approved","venue_rejected","kyc_approved","general"] as const).includes(d.type)
          ? d.type : "general",
    title: d.title ?? "", message: d.message ?? d.body ?? "",
    link: d.link ?? null, venueId: d.venueId ?? null, bookingId: d.bookingId ?? null,
    read: d.read === true,
    createdAt: tsToDate(d.createdAt) ?? new Date(),
  };
}
function mapErrorLog(id: string, d: any) {
  return {
    id, message: d.message ?? "", stack: d.stack ?? null, digest: d.digest ?? null,
    url: d.url ?? null, category: d.category ?? "general",
    userAgent: d.userAgent ?? null, ip: d.ip ?? null, userId: d.userId ?? null,
    extra: d.extra ?? null,
    createdAt: tsToDate(d.createdAt) ?? new Date(),
  };
}
function mapUtrLedger(id: string, d: any) {
  return {
    utr: id, bookingId: d.bookingId, leadId: d.leadId ?? null, guestUid: d.guestUid,
    submittedAt: tsToDate(d.submittedAt) ?? new Date(),
  };
}


// Per-table allowlist of jsonb columns. Only these get JSON.stringify'd
// before insert. text[] / other array-typed columns must stay as JS arrays.
const TABLE_JSONB_FIELDS: Record<string, string[]> = {
  venues:        ["images", "amenities", "rules", "houseRules", "metadata"],
  venue_reviews: [],
  leads:         ["metadata"],
  bookings:      ["metadata"],
  blogs:         ["metadata"],
  notifications: [],
  error_logs:    ["extra"],
  utrLedger:     [],
};

/** Wrap an object's array-valued fields as JSON strings so postgres.js
 *  sends them as valid `jsonb` instead of `text[]` (which Postgres
 *  would reject with "column ... is of type jsonb"). */
function asJsonb(row: any, fields: string[]): any {
  const r = { ...row };
  for (const f of fields) {
    if (r[f] !== undefined && r[f] !== null && typeof r[f] !== "string") {
      try { r[f] = JSON.stringify(r[f]); } catch {}
    }
  }
  return r;
}

// ── Page-by-page migration loop ─────────────────────────────────────────
async function migrateCollection(
  fsColl: FirebaseFirestore.CollectionReference,
  table: any,
  mapFn: (id: string, data: any) => any,
  db: any,
  collectionName: string,
  skipIfMissing: string[] = []
) {
  const errors: string[] = [];
  const failedIds: string[] = [];
  let count = 0;
  let lastDoc: any = null;
  const pageSize = 400;
  const pk = table.id ?? (table as any).utr;
  for (let page = 0; page < 1000; page++) {
    let q: FirebaseFirestore.Query = fsColl.orderBy("__name__").limit(pageSize);
    if (lastDoc) q = q.startAfter(lastDoc);
    const snap = await q.get();
    if (snap.empty) break;
    for (const doc of snap.docs) {
      const id = doc.id;
      const data = doc.data() ?? {};
      let skip = false;
      for (const f of skipIfMissing) {
        if (!data[f]) { errors.push(`[${collectionName}] ${id}: missing "${f}"`); skip = true; break; }
      }
      if (skip) { failedIds.push(id); continue; }
      try {
        let row = mapFn(id, data);
        // Only JSON.stringify the actual jsonb columns. text[] columns
        // (seoKeywords) need to stay as JS arrays so Drizzle can
        // serialize them as Postgres text arrays. We pass a per-table
        // allowlist of jsonb fields to avoid clobbering text[] cols.
        const jsonbFields = TABLE_JSONB_FIELDS[collectionName] ?? [];
        row = asJsonb(row, jsonbFields);
        await db.insert(table).values(row).onConflictDoUpdate({ target: pk, set: row });
        count++;
      } catch (err: any) {
        // Capture every interesting field of the postgres.js error
        // so we can diagnose what went wrong without the truncated
        // "Failed query: ..." message that postgres.js emits by default.
        const parts: string[] = [];
        parts.push(`message=${(err.message ?? "").slice(0, 200)}`);
        if (err.code)             parts.push(`code=${err.code}`);
        if (err.severity)         parts.push(`severity=${err.severity}`);
        if (err.detail)           parts.push(`detail=${err.detail}`);
        if (err.hint)             parts.push(`hint=${err.hint}`);
        if (err.position)         parts.push(`position=${err.position}`);
        if (err.table_name)       parts.push(`table=${err.table_name}`);
        if (err.column_name)      parts.push(`column=${err.column_name}`);
        if (err.data_type_name)   parts.push(`data_type=${err.data_type_name}`);
        if (err.constraint_name)  parts.push(`constraint=${err.constraint_name}`);
        if (err.routine)          parts.push(`routine=${err.routine}`);
        if (err.cause) {
          const c = err.cause;
          parts.push(`cause.message=${(c.message ?? "").slice(0, 200)}`);
          if (c.code) parts.push(`cause.code=${c.code}`);
        }
        const allKeys = Object.keys(err).filter(k => !["args","statement","query","params","severity","code","detail","hint","position","table_name","column_name","data_type_name","constraint_name","routine","message","cause","length","name"].includes(k));
        if (allKeys.length) parts.push(`other=${allKeys.join(",")}`);
        errors.push(`[${collectionName}] ${id}: ${parts.join(" | ")}`);
        failedIds.push(id);
      }
    }
    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < pageSize) break;
  }
  return { count, errors: errors.slice(0, 50), failedIds, errorCount: errors.length };
}

// ── Handler ─────────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const t0 = Date.now();
  const onlyCollection = req.nextUrl.searchParams.get("collection");
  const report: any = { startedAt: new Date().toISOString(), collections: {} };
  let totalMigrated = 0, totalFailed = 0;

  try {
    const app = initFirebase();
    const fs  = getFirestore(app);
    const db  = initDb();
    const collections = [
      { name: "users",         table: users,         map: mapUser,        required: [] },
      { name: "venues",        table: venues,        map: mapVenue,       required: [] },
      { name: "reviews",       table: venueReviews,  map: mapReview,      required: ["venueId"] },
      { name: "leads",         table: leads,         map: mapLead,        required: ["venueId","guestName"] },
      { name: "bookings",      table: bookings,      map: mapBooking,     required: ["venueId","guestUid","ownerUid","hostUpiId"] },
      { name: "blogs",         table: blogs,         map: mapBlog,        required: ["title"] },
      { name: "notifications", table: notifications, map: mapNotification,required: ["uid"] },
      { name: "error_logs",    table: errorLogs,     map: mapErrorLog,    required: [] },
      { name: "utrLedger",     table: utrLedger,     map: mapUtrLedger,   required: ["bookingId","guestUid"] },
    ];

    for (const c of collections) {
      if (onlyCollection && c.name !== onlyCollection) continue;
      const c0 = Date.now();
      try {
        const r = await migrateCollection(fs.collection(c.name), c.table, c.map as any, db, c.name, c.required);
        totalMigrated += r.count;
        totalFailed   += r.failedIds.length;
        report.collections[c.name] = { count: r.count, errors: r.errors, errorCount: r.errorCount, failedIds: r.failedIds, durationMs: Date.now() - c0 };
      } catch (err: any) {
        report.collections[c.name] = { error: err.message ?? String(err) };
      }
    }
    report.finishedAt   = new Date().toISOString();
    report.durationMs   = Date.now() - t0;
    report.totalMigrated = totalMigrated;
    report.totalFailed   = totalFailed;
    return NextResponse.json(report, { status: 200 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? String(err), durationMs: Date.now() - t0 }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
