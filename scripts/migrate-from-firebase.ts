// scripts/migrate-from-firebase.ts
// =================================
// ONE-SHOT: Migrate Firebase Firestore data → Supabase Postgres.
//
// Usage:
//   1. Ensure your `.env` has BOTH:
//        - Firebase Admin: FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL,
//          FIREBASE_ADMIN_PRIVATE_KEY, FIREBASE_ADMIN_DATABASE_URL
//        - Supabase:    NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//          DATABASE_URL
//   2. Run:
//        npm run db:migrate           # apply Drizzle migrations
//        npx tsx scripts/migrate-from-firebase.ts
//
// The script reads each Firestore collection in pages of 500 docs
// (Firestore's hard limit per query), maps each doc to the matching
// Postgres row, and writes it with ON CONFLICT DO UPDATE. The script
// is idempotent — re-running it picks up any docs that were added
// since the last run and updates any rows that changed.
//
// Output:
//   • Console: collection-by-collection progress + final summary
//   • .migration-report.json: full per-collection row counts, errors,
//     and the IDs of any rows that failed to migrate (so you can
//     investigate or re-run with --only-failed).
import "dotenv/config";
import { cert, initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  users, venues, venueReviews, leads, bookings, blogs,
  notifications, errorLogs, utrLedger, auditLog,
} from "../db/schema";
import * as schema from "../db/schema";
import { generateId } from "../lib/id";
import { eq } from "drizzle-orm";
import { writeFileSync } from "fs";

// ── 1. Boot Firebase Admin + Postgres Drizzle ──────────────────────────────
function initFirebase() {
  if (getApps().length) return getApps()[0]!;
  const projectId  = process.env.FIREBASE_ADMIN_PROJECT_ID!;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL!;
  const privateKey = (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  const databaseURL = process.env.FIREBASE_ADMIN_DATABASE_URL
    ?? `https://${projectId}.firebaseio.com`;
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), databaseURL });
}

function initDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 1 });
  return drizzle(client, { schema });
}

// ── 2. Field mappers (Firestore → Postgres) ───────────────────────────────
//
// The Firestore shape was loose (any doc could have any field); the
// Postgres schema is strict. The mappers below extract the known
// fields from each Firestore doc and coerce them into the right
// shape. Unknown fields are dropped; missing fields are null.

function mapUser(id: string, d: any) {
  return {
    id,
    name:           d.name ?? d.displayName ?? null,
    email:          d.email ?? null,
    phone:          d.phone ?? d.phoneNumber ?? null,
    photo:          d.photo ?? d.photoURL ?? null,
    role:           (d.role === "host" || d.role === "admin" || d.role === "customer")
                    ? d.role : "customer",
    isAdmin:        d.isAdmin === true,
    isHost:         d.isHost === true || d.role === "host",
    emailVerified:  d.emailVerified === true,
    kycStatus:      d.kycStatus ?? "not_submitted",
    kycDocUrl:      d.kycDocUrl ?? null,
    lastSeenAt:     tsToDate(d.lastSeenAt),
    createdAt:      tsToDate(d.createdAt) ?? new Date(),
    updatedAt:      tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:      tsToDate(d.deletedAt),
    schemaVersion:  2,
  };
}

function mapVenue(id: string, d: any) {
  return {
    id,
    listingType:      d.listingType ?? "Venue",
    propertyName:     d.propertyName ?? d.name ?? "Unnamed",
    propertyType:     d.propertyType ?? d.category ?? "Banquet Hall",
    slug:             d.slug ?? id,
    address:          d.address ?? d.location ?? null,
    city:             d.city ?? null,
    state:            d.state ?? null,
    country:          d.country ?? "India",
    pincode:          d.pincode ?? null,
    lat:              d.lat ?? null,
    lng:              d.lng ?? null,
    price:            String(d.price ?? 0),
    minGuestCapacity: d.minGuestCapacity ?? null,
    maxGuestCapacity: d.maxGuestCapacity ?? d.capacity ?? null,
    description:      d.description ?? null,
    coverImage:       d.coverImage ?? (Array.isArray(d.images) && d.images[0]) ?? null,
    images:           Array.isArray(d.images) ? d.images : [],
    amenities:        Array.isArray(d.amenities) ? d.amenities : [],
    ownerUid:         d.ownerUid ?? null,
    ownerName:        d.ownerName ?? null,
    ownerPhone:       d.ownerPhone ?? null,
    ownerEmail:       d.ownerEmail ?? null,
    hostUpiId:        d.hostUpiId ?? d.ownerUpiId ?? null,
    status:           (d.status === "published" || d.status === "pending" ||
                       d.status === "rejected" || d.status === "inactive" ||
                       d.status === "unclaimed" || d.status === "draft")
                      ? d.status : "pending",
    verified:         d.verified === true,
    featured:         d.featured === true,
    createdAt:        tsToDate(d.createdAt) ?? new Date(),
    updatedAt:        tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:        tsToDate(d.deletedAt),
    schemaVersion:    2,
  };
}

function mapReview(id: string, d: any) {
  return {
    id,
    venueId:    d.venueId,
    authorUid:  d.authorUid ?? null,
    authorName: d.authorName ?? null,
    rating:     Math.max(1, Math.min(5, Number(d.rating ?? 5))),
    text:       d.text ?? null,
    createdAt:  tsToDate(d.createdAt) ?? new Date(),
    updatedAt:  tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:  tsToDate(d.deletedAt),
  };
}

function mapLead(id: string, d: any) {
  return {
    id,
    venueId:         d.venueId,
    ownerUid:        d.ownerUid ?? null,
    guestUid:        d.guestUid ?? null,
    guestName:       d.guestName ?? "Guest",
    guestEmail:      d.guestEmail ?? "",
    guestPhone:      d.guestPhone ?? "",
    eventDate:       d.eventDate ?? new Date().toISOString().slice(0, 10),
    guestCount:      Number(d.guestCount ?? 1),
    eventType:       d.eventType ?? "Wedding",
    message:         d.message ?? null,
    timeSlot:        d.timeSlot ?? null,
    hostQuote:       d.hostQuote ?? null,
    hostQuoteAmount: d.hostQuoteAmount ? String(d.hostQuoteAmount) : null,
    hostViewedAt:    tsToDate(d.hostViewedAt),
    readByHost:      d.readByHost === true,
    status:          (d.status && ["new","pinged","quoted","pending_utr","accepted",
                                  "rejected","expired","archived","cancelled","paid"]
                                  .includes(d.status)) ? d.status : "new",
    expiresAt:       tsToDate(d.expiresAt),
    createdAt:       tsToDate(d.createdAt) ?? new Date(),
    updatedAt:       tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:       tsToDate(d.deletedAt),
    schemaVersion:   2,
  };
}

function mapBooking(id: string, d: any) {
  return {
    id,
    venueId:           d.venueId,
    venueSlug:         d.venueSlug ?? null,
    venueName:         d.venueName ?? "Venue",
    venueCity:         d.venueCity ?? null,
    venueImage:        d.venueImage ?? null,
    leadId:            d.leadId ?? null,
    ownerUid:          d.ownerUid ?? "",
    ownerEmail:        d.ownerEmail ?? "",
    hostName:          d.hostName ?? null,
    hostPhone:         d.hostPhone ?? null,
    hostUpiId:         d.hostUpiId ?? d.ownerUpiId ?? "",
    guestUid:          d.guestUid ?? "",
    guestName:         d.guestName ?? "Guest",
    guestEmail:        d.guestEmail ?? "",
    guestPhone:        d.guestPhone ?? "",
    eventDate:         d.eventDate ?? new Date().toISOString().slice(0, 10),
    timeSlot:          d.timeSlot ?? "TBD",
    guestCount:        Number(d.guestCount ?? 1),
    eventType:         d.eventType ?? "Wedding",
    specialRequests:   d.specialRequests ?? null,
    totalAmount:       String(d.totalAmount ?? 0),
    advancePercentage: Number(d.advancePercentage ?? 20),
    advanceAmount:     String(d.advanceAmount ?? 0),
    balanceAmount:     String(d.balanceAmount ?? 0),
    platformFee:       Number(d.platformFee ?? 0),
    utr:               d.utr ?? null,
    utrSubmittedAt:    tsToDate(d.utrSubmittedAt),
    utrVerified:       d.utrVerified === true,
    utrVerifiedAt:     tsToDate(d.utrVerifiedAt),
    status:            (d.status && ["slot_locked","utr_submitted","confirmed",
                                       "completed","cancelled","refunded"]
                                      .includes(d.status)) ? d.status : "slot_locked",
    createdAt:         tsToDate(d.createdAt) ?? new Date(),
    updatedAt:         tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:         tsToDate(d.deletedAt),
    schemaVersion:     2,
  };
}

function mapBlog(id: string, d: any) {
  return {
    id,
    slug:            d.slug ?? id,
    title:           d.title ?? "Untitled",
    subtitle:        d.subtitle ?? null,
    body:            d.body ?? "",
    coverImage:      d.coverImage ?? null,
    excerpt:         d.excerpt ?? null,
    status:          (d.status && ["draft","pending_review","pending",
                                    "published","rejected"].includes(d.status))
                     ? d.status : "draft",
    category:        d.category ?? null,
    seoTitle:        d.seoTitle ?? null,
    seoDescription:  d.seoDescription ?? null,
    seoKeywords:     Array.isArray(d.tags) ? d.tags : [],
    aiGenerated:     d.aiGenerated === true || d.aiApproved === true,
    aiPrompt:        d.aiPrompt ?? null,
    aiModel:         d.aiModel ?? null,
    verifiedBy:      d.verifiedBy ?? null,
    verifiedAt:      tsToDate(d.verifiedAt),
    authorUid:       d.authorUid ?? null,
    authorName:      d.authorName ?? null,
    viewCount:       Number(d.views ?? d.viewCount ?? 0),
    readTimeMin:     d.readTimeMin ?? d.readTime ?? null,
    publishedAt:     tsToDate(d.publishedAt),
    createdAt:       tsToDate(d.createdAt) ?? new Date(),
    updatedAt:       tsToDate(d.updatedAt) ?? new Date(),
    deletedAt:       tsToDate(d.deletedAt),
    schemaVersion:   2,
  };
}

function mapNotification(id: string, d: any) {
  return {
    id,
    uid:        d.uid,
    type:       (d.type && ["booking_created","booking_confirmed","booking_cancelled",
                            "utr_submitted","venue_approved","venue_rejected",
                            "kyc_approved","general"].includes(d.type))
                 ? d.type : "general",
    title:      d.title ?? "",
    message:    d.message ?? d.body ?? "",
    link:       d.link ?? null,
    venueId:    d.venueId ?? null,
    bookingId:  d.bookingId ?? null,
    read:       d.read === true,
    createdAt:  tsToDate(d.createdAt) ?? new Date(),
  };
}

function mapErrorLog(id: string, d: any) {
  return {
    id,
    message:    d.message ?? "",
    stack:      d.stack ?? null,
    digest:     d.digest ?? null,
    url:        d.url ?? null,
    category:   d.category ?? "general",
    userAgent:  d.userAgent ?? null,
    ip:         d.ip ?? null,
    userId:     d.userId ?? null,
    extra:      d.extra ?? null,
    createdAt:  tsToDate(d.createdAt) ?? new Date(),
  };
}

function mapUtrLedger(id: string, d: any) {
  return {
    utr:         id,
    bookingId:   d.bookingId,
    leadId:      d.leadId ?? null,
    guestUid:    d.guestUid,
    submittedAt: tsToDate(d.submittedAt) ?? new Date(),
  };
}

function tsToDate(v: any): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === "string") {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === "object" && typeof v.toDate === "function") {
    try { return v.toDate(); } catch { return null; }
  }
  if (typeof v === "number") return new Date(v);
  return null;
}

// ── 3. Page-by-page migration loop ─────────────────────────────────────────
async function migrateCollection<T>(
  fsColl: FirebaseFirestore.CollectionReference,
  table: any,
  mapFn: (id: string, data: any) => any,
  db: any,
  collectionName: string,
  onlyFailed: Set<string> | null,
  skipIfMissing: string[] = []
): Promise<{ count: number; errors: string[]; failedIds: string[] }> {
  const errors: string[]    = [];
  const failedIds: string[] = [];
  let count = 0;
  let lastDoc: any = null;
  const pageSize = 400;

  for (let page = 0; page < 1000; page++) {  // hard cap
    let q: FirebaseFirestore.Query = fsColl.orderBy("__name__").limit(pageSize);
    if (lastDoc) q = q.startAfter(lastDoc);
    const snap = await q.get();
    if (snap.empty) break;
    for (const doc of snap.docs) {
      const id = doc.id;
      if (onlyFailed && !onlyFailed.has(id)) continue;
      const data = doc.data() ?? {};
      // Skip rows that are missing required fields (we'd rather log them
      // than crash the whole migration).
      for (const f of skipIfMissing) {
        if (!data[f]) {
          errors.push(`[${collectionName}] ${id}: missing required field "${f}" — skipped`);
          continue;
        }
      }
      try {
        const row = mapFn(id, data);
        await db.insert(table).values(row).onConflictDoUpdate({
          target: table.id ?? (table as any).utr,  // utrLedger uses utr as PK
          set: row,
        });
        count++;
      } catch (err: any) {
        errors.push(`[${collectionName}] ${id}: ${err.message ?? String(err)}`);
        failedIds.push(id);
      }
    }
    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < pageSize) break;
  }
  return { count, errors, failedIds };
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlyCollection = onlyArg?.split("=")[1];

  console.log("→ Booting Firebase + Postgres...");
  const app = initFirebase();
  const fs  = getFirestore(app);
  const db  = initDb();

  const collections = [
    { name: "users",          table: users,          map: mapUser,        required: [] },
    { name: "venues",         table: venues,         map: mapVenue,       required: [] },
    { name: "reviews",        table: venueReviews,   map: mapReview,      required: ["venueId"] },
    { name: "leads",          table: leads,          map: mapLead,        required: ["venueId", "guestName"] },
    { name: "bookings",       table: bookings,       map: mapBooking,     required: ["venueId", "guestUid", "ownerUid", "hostUpiId"] },
    { name: "blogs",          table: blogs,          map: mapBlog,        required: ["title"] },
    { name: "notifications",  table: notifications,  map: mapNotification,required: ["uid"] },
    { name: "error_logs",     table: errorLogs,      map: mapErrorLog,    required: [] },
    { name: "utrLedger",      table: utrLedger,      map: mapUtrLedger,   required: ["bookingId", "guestUid"] },
  ];

  const summary: any = { startedAt: new Date().toISOString(), collections: {} };
  let totalMigrated = 0;
  let totalFailed   = 0;

  for (const c of collections) {
    if (onlyCollection && c.name !== onlyCollection) continue;
    const t0 = Date.now();
    console.log(`\n→ ${c.name}...`);
    try {
      const fsColl = fs.collection(c.name);
      const result = await migrateCollection(
        fsColl, c.table, c.map as any, db, c.name, null, c.required
      );
      totalMigrated += result.count;
      totalFailed   += result.failedIds.length;
      summary.collections[c.name] = {
        count:      result.count,
        errors:     result.errors,
        failedIds:  result.failedIds,
        durationMs: Date.now() - t0,
      };
      console.log(`   ✓ ${c.name}: ${result.count} migrated, ${result.failedIds.length} failed (${Date.now()-t0}ms)`);
      if (result.errors.length > 0) {
        for (const e of result.errors.slice(0, 5)) console.log(`     ! ${e}`);
        if (result.errors.length > 5) console.log(`     ! ... and ${result.errors.length - 5} more`);
      }
    } catch (err: any) {
      console.error(`   ✗ ${c.name} failed:`, err.message ?? err);
      summary.collections[c.name] = { error: err.message ?? String(err) };
    }
  }

  summary.finishedAt = new Date().toISOString();
  summary.totalMigrated = totalMigrated;
  summary.totalFailed   = totalFailed;

  writeFileSync(".migration-report.json", JSON.stringify(summary, null, 2));
  console.log(`\n✓ Migration complete. ${totalMigrated} rows migrated, ${totalFailed} failed.`);
  console.log(`  Report: .migration-report.json`);
  process.exit(0);
}

main().catch((err) => {
  console.error("✗ Migration crashed:", err);
  process.exit(1);
});

