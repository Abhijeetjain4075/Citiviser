/**
 * CITIVISER | GOD-MODE COMMAND CENTER (POSTGRES EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * Architecture: Server Actions on Drizzle/Postgres. Firebase Admin is
 * no longer used here.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { ReactNode, InputHTMLAttributes } from "react";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ShieldAlert, Trash2, CheckCircle,
  XCircle, Activity, Database, PlusCircle,
  Megaphone, MapPin, type LucideIcon
} from "lucide-react";
import { authorizeAdmin, type AdminRisk } from "@/lib/adminAuthorization";
import { eq, isNull, sql } from "drizzle-orm";
import { getDb, dbAtomic } from "@/db/client";
import { venues, bookings, blogs } from "@/db/schema";
import { createBlog, hardDeleteBlog } from "@/db/repo/blogs";
import { hardDeleteVenue } from "@/db/repo/venues";
import {
  updateBookingStatus,
  updateBookingAmount,
  hardDeleteBooking,
  completeBooking,
  reassignBookingOwner,
} from "@/db/repo/bookings";
import { auditTx, auditMandatory } from "@/lib/audit";
import { BookingPolicyError } from "@/lib/bookingStateMachine";
import { bookingStatusLabel, deriveRefundState } from "@/lib/paymentState";
import { formatDate } from "@/lib/utils";
import { uploadToCloudinarySignedServer } from "@/lib/cloudinaryServer";
import type { BlogCategory } from "@/types";

/** Safe, user-facing validation error for privileged admin forms. */
class AdminInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminInputError";
  }
}

export const dynamic = "force-dynamic";

// ── 1. ABSOLUTE DE-INDEXING ────────────────────────────────────────────────
export const metadata: Metadata = {
  title: "Not Found",
  robots: {
    index: false, follow: false, nocache: true, noarchive: true, nosnippet: true,
    googleBot: { index: false, follow: false, noarchive: true, nosnippet: true, "max-image-preview": "none" }
  }
};

// ── 2. FAKE 404 SHIELD ─────────────────────────────────────────────────────
// One authorization contract for the dashboard and every action on it.
// `read` renders the page; `moderate` changes reversible state; `high`
// covers irreversible or high-impact operations (MFA policy applies).
async function verifySuperAdmin(risk: AdminRisk = "read") {
  let authorization: Awaited<ReturnType<typeof authorizeAdmin>> | null = null;
  try { authorization = await authorizeAdmin({ risk }); } catch { /* fail closed below */ }
  if (!authorization) notFound();
  return authorization.caller;
}





type AdminData = {
  venues:   (typeof venues.$inferSelect)[];
  bookings: (typeof bookings.$inferSelect)[];
  blogs:    (typeof blogs.$inferSelect)[];
};

async function getGodModeData(): Promise<AdminData> {
  try {
    const db = getDb();
    // Pull last 500 venues, 500 bookings, 200 blogs directly from Postgres.
    // (Order by createdAt desc; a full table scan with LIMIT is fine for the
    // admin dashboard at this size; for >100k rows we'd add a cursor.)
    const [vRows, bRows, blRows] = await Promise.all([
      db.select().from(venues).where(isNull(venues.deletedAt)).orderBy(sql`${venues.createdAt} desc`).limit(500),
      db.select().from(bookings).where(isNull(bookings.deletedAt)).orderBy(sql`${bookings.createdAt} desc`).limit(500),
      db.select().from(blogs).where(isNull(blogs.deletedAt)).orderBy(sql`${blogs.createdAt} desc`).limit(200),
    ]);

    // system_settings was a Firestore convenience — for now, return
    // sensible defaults. (We can promote these to dedicated tables later.)
    return {
      venues:    vRows,
      bookings:  bRows,
      blogs:     blRows,
      // NOTE: former AI-settings/guidelines controls removed 2026-09-26 —
      // they only console.logged (no backing store, no consumers).
    };
  } catch (err) {
    // F-049: never present a failed query as an empty dashboard. Log only
    // safe diagnostic metadata with a correlation id, and fail visibly.
    const correlationId = crypto.randomUUID();
    console.error("[admin:getGodModeData] failed", {
      correlationId,
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
    throw new Error(`Admin data is temporarily unavailable. Reference: ${correlationId}`);
  }
}

// ── 3. UPLOAD HELPER ───────────────────────────────────────────────────────
// Image upload is still Firebase Storage (was). For now we accept a URL
// instead — admin can paste a Cloudinary / Supabase Storage URL.
const ALLOWED_ADMIN_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const MAX_ADMIN_IMAGE_BYTES = 10 * 1024 * 1024;

async function processAndUploadFile(file: File, folder: string): Promise<string | null> {
  if (!file || file.size === 0 || file.name === "undefined") return null;
  if (!ALLOWED_ADMIN_IMAGE_TYPES.has(file.type)) {
    throw new Error("Cover image must be JPEG, PNG, WebP or AVIF.");
  }
  if (file.size > MAX_ADMIN_IMAGE_BYTES) {
    throw new Error("Cover image must be 10 MB or smaller.");
  }
  const normalizedFolder = folder.startsWith("citiviser/") ? folder : `citiviser/${folder}`;
  try {
    return await uploadToCloudinarySignedServer(file, normalizedFolder);
  } catch {
    return null;
  }
}

// ── 4. SERVER ACTIONS ──────────────────────────────────────────────────────




async function quickAddVenue(formData: FormData) {
  "use server";
  await verifySuperAdmin("high");
  // Admin-created seeds are unclaimed and must carry a mandatory audit row.
  // Use the shared action so validation, slug handling, status policy and the
  // transactional audit trail stay in one place.
  const { adminCreateVenue } = await import("@/app/actions/admin");
  const result = await adminCreateVenue(formData);
  if (!result.success) {
    throw new Error(result.error || "Could not add venue.");
  }
  revalidatePath("/admin"); revalidatePath("/");
}

async function quickEditVenuePrice(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("moderate");
  const venueId = String(formData.get("venueId") ?? "");
  const amount = Number(formData.get("price"));
  if (!venueId || !Number.isFinite(amount) || amount < 0) {
    throw new AdminInputError("Venue price must be a non-negative number.");
  }
  try {
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({ id: venues.id, price: venues.price, deletedAt: venues.deletedAt })
        .from(venues)
        .where(eq(venues.id, venueId))
        .limit(1)
        .for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt) throw new AdminInputError("Venue not found.");
      await tx
        .update(venues)
        .set({ price: String(amount), updatedAt: new Date() })
        .where(eq(venues.id, venueId));
      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.price",
        target: { type: "venue", id: venueId },
        metadata: { before: venue.price, after: String(amount) },
      });
    });
  } catch (err: unknown) {
    console.error("[admin:quickEditVenuePrice]", err);
    if (err instanceof AdminInputError) throw err;
    throw new Error("Could not update venue price.");
  }
  revalidatePath("/admin"); revalidatePath("/");
}

// FormData actions: this page is a SERVER component, so its controls must be
// <form action={...}> submissions. Event handlers (onClick) cannot cross the
// server/client boundary and previously made /admin throw for every admin.
const VENUE_STATUSES = ["pending", "published", "rejected", "inactive"] as const;

async function setVenueStatus(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("moderate");
  const venueId = String(formData.get("venueId") ?? "");
  const requested = String(formData.get("status") ?? "");
  if (!venueId || !(VENUE_STATUSES as readonly string[]).includes(requested)) return;
  const status = requested as (typeof VENUE_STATUSES)[number];
  const reason = String(formData.get("reason") ?? "").trim() || `Administrator set venue status to ${status}`;
  try {
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({ id: venues.id, status: venues.status, ownerUid: venues.ownerUid, deletedAt: venues.deletedAt })
        .from(venues)
        .where(eq(venues.id, venueId))
        .limit(1)
        .for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt) throw new AdminInputError("Venue not found.");
      // F-047: publication requires a genuine host owner. An admin-owned seed
      // cannot be published. Publication approval does not set verified.
      if (status === "published" && (!venue.ownerUid || venue.ownerUid === admin.uid)) {
        throw new AdminInputError("Venue cannot be published until a genuine host claim is approved.");
      }
      await tx.update(venues).set({ status, updatedAt: new Date() }).where(eq(venues.id, venueId));
      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.status",
        target: { type: "venue", id: venueId },
        metadata: { before: venue.status, after: status, reason },
      });
    });
  } catch (err: unknown) {
    console.error("[admin:setVenueStatus]", err);
    if (err instanceof AdminInputError) throw err;
    throw new Error("Could not update venue status.");
  }
  revalidatePath("/admin"); revalidatePath("/");
}

async function deleteVenue(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  const venueId = String(formData.get("venueId") ?? "");
  if (!venueId) return;
  try {
    await hardDeleteVenue(venueId, {
      actor: { uid: admin.uid, email: admin.email ?? undefined },
      reason: "Deleted from admin dashboard",
    });
  } catch (err: unknown) {
    console.error("[admin:deleteVenue]", err);
    throw new Error("Could not delete venue.");
  }
  revalidatePath("/admin"); revalidatePath("/");
}

async function toggleVenueFeatured(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("moderate");
  const venueId = String(formData.get("venueId") ?? "");
  const featured = String(formData.get("featured") ?? "") === "true";
  if (!venueId) return;
  try {
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({ id: venues.id, featured: venues.featured, deletedAt: venues.deletedAt })
        .from(venues)
        .where(eq(venues.id, venueId))
        .limit(1)
        .for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt) throw new AdminInputError("Venue not found.");
      await tx.update(venues).set({ featured, updatedAt: new Date() }).where(eq(venues.id, venueId));
      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.featured",
        target: { type: "venue", id: venueId },
        metadata: { before: venue.featured, after: featured },
      });
    });
  } catch (err: unknown) {
    console.error("[admin:toggleVenueFeatured]", err);
    if (err instanceof AdminInputError) throw err;
    throw new Error("Could not update featured flag.");
  }
  revalidatePath("/admin"); revalidatePath("/");
}

async function setVenueVerified(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  const venueId = String(formData.get("venueId") ?? "");
  const verified = String(formData.get("verified") ?? "") === "true";
  const reason = String(formData.get("reason") ?? "").trim();
  if (!venueId) return;
  if (reason.length < 8) {
    throw new AdminInputError("A verification reason with evidence is required.");
  }
  try {
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({ id: venues.id, verified: venues.verified, ownerUid: venues.ownerUid, deletedAt: venues.deletedAt })
        .from(venues)
        .where(eq(venues.id, venueId))
        .limit(1)
        .for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt) throw new AdminInputError("Venue not found.");
      // F-047: the verified badge requires a genuine, claimed host listing and
      // an explicit evidence reason recorded in the audit log.
      if (verified && (!venue.ownerUid || venue.ownerUid === admin.uid)) {
        throw new AdminInputError("Verified status requires a genuine host-claimed venue.");
      }
      await tx.update(venues).set({ verified, updatedAt: new Date() }).where(eq(venues.id, venueId));
      await auditTx(tx, {
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "venue.verified",
        target: { type: "venue", id: venueId },
        metadata: { before: venue.verified, after: verified, reason },
      });
    });
  } catch (err: unknown) {
    console.error("[admin:setVenueVerified]", err);
    if (err instanceof AdminInputError) throw err;
    throw new Error("Could not update verified flag.");
  }
  revalidatePath("/admin"); revalidatePath("/");
}

async function publishBlog(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  try {
    const title = String(formData.get("title") ?? "").trim();
    const body = String(formData.get("content") ?? "").trim();
    if (title.length < 3) throw new Error("Article title is too short.");
    if (body.length < 1000) throw new Error("Article too short for direct publish (min 1000 chars) — use /blog/write for drafts.");
    const _hay = `${title} ${body}`.toLowerCase();
    if (!["venue", "banquet", "farmhouse", "wedding", "event", "resort", "marriage", "rooftop", "conference", "homestay", "lawn", "hotel"].some((w) => _hay.includes(w))) {
      throw new Error("Off-vertical for the journal — venue/event topics only.");
    }
    const categoryRaw = String(formData.get("category") ?? "");
    const validCategories = ["Venue Guide","Wedding Tips","Corporate Events","Travel & Stays","Host Guide","Platform Updates","City Spotlights"] as const;
    const category    = (validCategories as readonly string[]).includes(categoryRaw) ? categoryRaw as BlogCategory : "Platform Updates";
    const coverFile   = formData.get("coverImage") as File | null;
    const coverImage  = coverFile && coverFile.size > 0
      ? (await processAndUploadFile(coverFile, "blogs")) ?? undefined
      : undefined;

    const blogId = await createBlog({
      title,
      excerpt: (String(formData.get("excerpt") ?? "").trim()) || undefined,
      body,
      coverImage: coverImage || undefined,
      category,
      authorName: (String(formData.get("authorName") ?? "").trim()) || "Citiviser Editorial",
      // Must be a real users.id (FK on blogs.author_uid).
      authorUid:  admin.uid,
      status:     "published",
    });

    // Mandatory audit for a public, privileged publication. Roll the post back
    // when the audit record cannot be written, so nothing publishes unlogged.
    try {
      await auditMandatory({
        actor: { uid: admin.uid, email: admin.email ?? undefined },
        action: "blog.admin.publish",
        target: { type: "blog", id: blogId },
        metadata: { category, outcome: "applied" },
      });
    } catch (auditError) {
      try {
        await hardDeleteBlog(blogId);
      } catch {
        console.error("[admin:publishBlog] audit rollback delete failed.", { blogId });
      }
      throw new Error("Blog was not published because its audit record could not be written.");
    }
  } catch (err: unknown) {
    console.error("[admin:publishBlog] Failed:", err instanceof Error ? err.message : "UnknownError");
    // Never hide a failed publication attempt from the caller. Policy
    // rejections and database failures must both surface.
    if (err instanceof Error) throw err;
    throw new Error("Blog publication failed.");
  }
  revalidatePath("/admin"); revalidatePath("/blog"); revalidatePath("/");
}

async function deleteBlog(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  const blogId = String(formData.get("blogId") ?? "");
  if (!blogId) return;
  const auditBase = {
    actor: { uid: admin.uid, email: admin.email ?? undefined },
    target: { type: "blog" as const, id: blogId },
  };
  // The delete is irreversible. Write the intent record first so the action
  // cannot start without an audit trail, and record the outcome afterwards.
  await auditMandatory({ ...auditBase, action: "blog.admin.delete.requested", metadata: { outcome: "requested" } });
  try { await hardDeleteBlog(blogId); } catch (err: unknown) {
    console.error("[admin:deleteBlog]", err);
    throw new Error("Could not delete blog post.");
  }
  try {
    await auditMandatory({ ...auditBase, action: "blog.admin.delete", metadata: { outcome: "applied" } });
  } catch {
    console.error("[admin:deleteBlog] outcome audit failed after delete.", { blogId });
  }
  revalidatePath("/admin"); revalidatePath("/blog"); revalidatePath("/");
}

// Administrators may cancel an active booking here. Completion and refunds
// have their own guarded forms, so this list stays deliberately narrow.
const BOOKING_STATUSES = ["cancelled"] as const;

async function setBookingStatus(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("moderate");
  const bookingId = String(formData.get("bookingId") ?? "");
  const requested = String(formData.get("status") ?? "");
  if (!bookingId || !(BOOKING_STATUSES as readonly string[]).includes(requested)) return;
  const reason = String(formData.get("reason") ?? "").trim();
  try {
    await updateBookingStatus(bookingId, requested as (typeof BOOKING_STATUSES)[number], {
      actor: { uid: admin.uid, email: admin.email ?? undefined },
      reason,
    });
  } catch (err: unknown) {
    console.error("[admin:setBookingStatus]", err);
    if (err instanceof BookingPolicyError) throw err;
    throw new Error("Could not update booking status.");
  }
  revalidatePath("/admin");
  revalidatePath("/");
}

async function updateBookingValue(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  const bookingId = String(formData.get("bookingId") ?? "");
  const amount = Number(formData.get("totalAmount"));
  if (!bookingId) throw new AdminInputError("Missing booking.");
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AdminInputError("Booking amount must be a positive number.");
  }
  const reason = String(formData.get("reason") ?? "").trim();
  try {
    await updateBookingAmount(bookingId, amount, {
      actor: { uid: admin.uid, email: admin.email ?? undefined },
      reason,
    });
  } catch (err: unknown) {
    console.error("[admin:updateBookingValue]", err);
    if (err instanceof BookingPolicyError) throw err;
    throw new Error("Booking value update failed.");
  }
  revalidatePath("/admin");
  revalidatePath("/");
}

async function deleteBooking(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return;
  try {
    await hardDeleteBooking(bookingId, {
      actor: { uid: admin.uid, email: admin.email ?? undefined },
      reason: "Deleted from admin dashboard",
    });
  } catch (err: unknown) {
    console.error("[admin:deleteBooking]", err);
    throw new Error("Booking deletion failed.");
  }
  revalidatePath("/admin");
  revalidatePath("/");
}

// Moves an active booking to the venue's current owner after a claim changed
// ownership. Guest and host confirmation fail closed until this runs.
async function reassignOwner(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("high");
  const bookingId = String(formData.get("bookingId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!bookingId) throw new AdminInputError("Missing booking.");
  try {
    await reassignBookingOwner(bookingId, {
      actor: { uid: admin.uid, email: admin.email ?? undefined },
      reason,
    });
  } catch (err: unknown) {
    console.error("[admin:reassignOwner]", err);
    if (err instanceof BookingPolicyError) throw err;
    throw new Error("Booking reassignment failed.");
  }
  revalidatePath("/admin");
  revalidatePath("/host/bookings");
}

async function markBookingCompleted(formData: FormData) {
  "use server"; const admin = await verifySuperAdmin("moderate");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) throw new AdminInputError("Missing booking.");
  try {
    await completeBooking(bookingId, {
      actor: { uid: admin.uid, email: admin.email ?? undefined },
      reason: "Completed from admin dashboard",
    });
  } catch (err: unknown) {
    console.error("[admin:markBookingCompleted]", err);
    if (err instanceof BookingPolicyError) throw err;
    throw new Error("Booking completion failed.");
  }
  revalidatePath("/admin");
  revalidatePath("/guest");
}

export default async function AdminDashboard() {
  await verifySuperAdmin();
  const data = await getGodModeData();
  // Server actions are module-level "use server" functions, so the UI can
  // reference them directly in form actions. No function props cross a
  // server/client boundary, and the dashboard degrades to plain HTML forms.
  return <AdminDashboardUI data={data} />;
}

// The JSX lives in a separate component so the file remains readable.
// It's a faithful port of the original layout.
interface AdminDashboardProps {
  data: AdminData;
}

function AdminDashboardUI({ data }: AdminDashboardProps) {
  // Original JSX ported from the previous Firestore-backed page.
  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-12">
      <header className="max-w-page mx-auto mb-12 flex items-center justify-between">
        <div>
          <h1 className="text-3xl md:text-5xl font-black text-slate-900 flex items-center gap-3">
            <ShieldAlert className="w-8 h-8 text-rose-600" /> God-Mode Command Center
          </h1>
          <p className="text-slate-500 mt-2 text-sm">Postgres-backed. Realtime. Indexed.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/admin/venue-claims" className="inline-flex min-h-11 items-center rounded-xl bg-[#0A4D92] px-4 text-sm font-bold text-white hover:bg-[#083d75]">
            Venue claim reviews
          </Link>
          <Link href="/" className="text-sm font-bold text-slate-500 hover:text-slate-900">← Back to site</Link>
        </div>
      </header>

      <nav aria-label="Admin sections" className="max-w-page mx-auto mb-8 flex flex-wrap gap-3">
        {[
          ["/admin/add-venue", "Add venue"],
          ["/admin/venue-claims", "Venue claims"],
          ["/admin/leads", "Leads"],
          ["/admin/press-desk", "Press desk"],
          ["/admin/error-logs", "Error logs"],
          ["/admin/team", "Admin team"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100">
            {label}
          </Link>
        ))}
      </nav>

      <div className="max-w-page mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        <StatCard icon={Database} label="Venues" count={data.venues.length} color="text-blue-600" />
        <StatCard icon={Activity} label="Bookings" count={data.bookings.length} color="text-emerald-700" />
        <StatCard icon={Megaphone} label="Blog Posts" count={data.blogs.length} color="text-amber-600" />
      </div>

      <Section title="Quick-Add Venue" icon={PlusCircle}>
        <form action={quickAddVenue} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <Input name="propertyName" placeholder="Property name" className="md:col-span-2" required />
          <Input name="city" placeholder="City" required />
          <Input name="category" placeholder="Category" defaultValue="Banquet Hall" />
          <Input name="price" placeholder="Price" type="number" defaultValue="0" />
          <Input name="ownerEmail" placeholder="Owner email" type="email" required />
          <Input name="ownerPhone" placeholder="Owner phone" />
          <button type="submit" className="md:col-span-6 px-4 py-2 bg-blue-600 text-white rounded font-bold">Add Venue</button>
        </form>
      </Section>

      <Section title="Publish Blog" icon={Megaphone}>
        <form action={publishBlog} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <Input name="title" placeholder="Title" className="md:col-span-3" required />
          <Input name="authorName" placeholder="Author" className="md:col-span-2" defaultValue="Citiviser Editorial" />
          <Input name="category" placeholder="Category" defaultValue="Platform Updates" />
          <Input name="excerpt" placeholder="Excerpt (optional)" className="md:col-span-6" />
          <textarea name="content" placeholder="Body (Markdown)" className="md:col-span-6 border rounded p-2 min-h-[120px]" />
          <input name="coverImage" type="file" accept="image/*" className="md:col-span-6 text-sm" />
          <button type="submit" className="md:col-span-6 px-4 py-2 bg-amber-600 text-white rounded font-bold">Publish</button>
        </form>
      </Section>

      <Section title="Venues" icon={MapPin}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500 border-b">
              <tr><th>Name</th><th>City</th><th>Category</th><th>Status</th><th>Price</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {data.venues.slice(0, 50).map((v) => (
                <tr key={v.id} className="border-b">
                  <td className="py-2 font-semibold">{v.propertyName}</td>
                  <td>{v.city}</td>
                  <td>{v.propertyType}</td>
                  <td><StatusPill status={v.status} /></td>
                  <td>₹{v.price}</td>
                  <td className="space-x-2">
                    <form action={quickEditVenuePrice} className="inline">
                      <input type="hidden" name="venueId" value={v.id} />
                      <input type="number" name="price" defaultValue={Number(v.price)} className="w-20 border rounded p-1" />
                      <button className="text-xs text-blue-600 ml-1">Save</button>
                    </form>
                    <form action={setVenueStatus} className="inline">
                      <input type="hidden" name="venueId" value={v.id} />
                      <input type="hidden" name="status" value="published" />
                      <button type="submit" className="text-xs text-emerald-700"><CheckCircle className="w-4 h-4 inline" /> Approve</button>
                    </form>
                    <form action={setVenueStatus} className="inline">
                      <input type="hidden" name="venueId" value={v.id} />
                      <input type="hidden" name="status" value="rejected" />
                      <button type="submit" className="text-xs text-rose-600"><XCircle className="w-4 h-4 inline" /> Reject</button>
                    </form>
                    <form action={toggleVenueFeatured} className="inline">
                      <input type="hidden" name="venueId" value={v.id} />
                      <input type="hidden" name="featured" value={v.featured ? "false" : "true"} />
                      <button type="submit" className="text-xs text-purple-600">{v.featured ? "Unfeature" : "Feature"}</button>
                    </form>
                    <form action={setVenueVerified} className="inline-flex items-center gap-1">
                      <input type="hidden" name="venueId" value={v.id} />
                      <input type="hidden" name="verified" value={v.verified ? "false" : "true"} />
                      <input name="reason" required minLength={8} placeholder="Verification evidence" aria-label={`Verification evidence for ${v.propertyName}`} className="w-32 border rounded p-1 text-xs" />
                      <button type="submit" className="text-xs text-indigo-600">{v.verified ? "Unverify" : "Verify"}</button>
                    </form>
                    <form action={deleteVenue} className="inline">
                      <input type="hidden" name="venueId" value={v.id} />
                      <button type="submit" aria-label={`Delete ${v.propertyName}`} className="text-xs text-slate-500"><Trash2 className="w-4 h-4 inline" /></button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Bookings" icon={Activity}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500 border-b">
              <tr><th>ID</th><th>Venue</th><th>Guest</th><th>Date</th><th>Status</th><th>Total</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {data.bookings.slice(0, 50).map((b) => (
                <tr key={b.id} className="border-b">
                  <td className="py-2 font-mono text-xs">{b.id.slice(0, 8).toUpperCase()}</td>
                  <td>{b.venueName}</td>
                  <td>{b.guestName}</td>
                  <td>{b.checkoutDate ? `${b.eventDate} → ${b.checkoutDate} (${b.nights ?? "?"}n)` : b.eventDate}</td>
                  {/* A legacy `refunded` row must never read as a completed refund. */}
                  <td><StatusPill status={bookingStatusLabel(b)} /></td>
                  <td>₹{b.totalAmount}</td>
                  <td className="space-x-2">
                    <form action={setBookingStatus} className="inline flex items-center gap-2">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <input type="hidden" name="status" value="cancelled" />
                      <input name="reason" required minLength={3} placeholder="Reason" aria-label={`Cancellation reason for ${b.id}`} className="w-24 border rounded p-1 text-xs" />
                      <button type="submit" className="text-xs text-blue-600">Cancel</button>
                    </form>
                    <form action={updateBookingValue} className="inline flex items-center gap-1">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <input type="number" name="totalAmount" defaultValue={Number(b.totalAmount)} step="0.01" min="0.01" className="w-24 border rounded p-1 text-xs" />
                      <input name="reason" required minLength={3} placeholder="Reason" aria-label={`Amount change reason for ${b.id}`} className="w-24 border rounded p-1 text-xs" />
                      <button type="submit" className="text-xs text-emerald-700">Save value</button>
                    </form>
                    {(b.status === "cancelled" || b.status === "refunded") && (() => {
                      const refund = deriveRefundState(b);
                      // A legacy `refunded` row keeps its old admin record visible, marked unverified.
                      if (refund.state === "legacy_admin_record") {
                        return (
                          <span className="text-xs text-slate-600" title="An administrator recorded this refund without host evidence. Citiviser cannot verify a bank transfer.">
                            {refund.legacyAmount != null
                              ? `Past admin note: ₹${refund.legacyAmount}`
                              : "Past admin note: refund recorded"}
                            {refund.legacyRecordedAt ? ` on ${formatDate(refund.legacyRecordedAt)}` : ""}
                            {" · not verified, host did not report"}
                          </span>
                        );
                      }
                      if (refund.state === "not_applicable") return null;
                      return (
                        <span className="text-xs text-slate-600" title="Citiviser cannot verify a bank transfer. Only the host can report a refund.">
                          {refund.state === "refund_reported_by_host"
                            ? `Refund reported by host: ₹${refund.reportedAmount ?? "?"}`
                            : refund.state === "refund_due"
                              ? `Refund due: ₹${refund.dueAmount} · not reported by host`
                              : "No refund due under the policy"}
                        </span>
                      );
                    })()}
                    {(b.status === "utr_submitted" || b.status === "confirmed") && (
                      <form action={reassignOwner} className="inline flex items-center gap-1">
                        <input type="hidden" name="bookingId" value={b.id} />
                        <input name="reason" required minLength={3} placeholder="Ownership reason" aria-label={`Ownership reason for ${b.id}`} className="w-24 border rounded p-1 text-xs" />
                        <button type="submit" className="text-xs text-amber-700">Reassign owner</button>
                      </form>
                    )}
                    {b.status === "confirmed" && (
                      <form action={markBookingCompleted} className="inline">
                        <input type="hidden" name="bookingId" value={b.id} />
                        <button type="submit" className="text-xs text-emerald-700">Complete</button>
                      </form>
                    )}
                    <form action={deleteBooking} className="inline">
                      <input type="hidden" name="bookingId" value={b.id} />
                      <button type="submit" aria-label={`Delete booking ${b.id}`} className="text-xs text-rose-600"><Trash2 className="w-4 h-4 inline" /></button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Blog Posts" icon={Megaphone}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500 border-b">
              <tr><th>Title</th><th>Category</th><th>Status</th><th>Created</th><th></th></tr>
            </thead>
            <tbody>
              {data.blogs.slice(0, 50).map((b) => (
                <tr key={b.id} className="border-b">
                  <td className="py-2 font-semibold">{b.title}</td>
                  <td>{b.category}</td>
                  <td><StatusPill status={b.status} /></td>
                  <td>{(b.createdAt instanceof Date ? b.createdAt : new Date(b.createdAt)).toLocaleDateString("en-IN")}</td>
                  <td>
                    <form action={deleteBlog} className="inline">
                      <input type="hidden" name="blogId" value={b.id} />
                      <button type="submit" aria-label={`Delete ${b.title}`} className="text-xs text-rose-600"><Trash2 className="w-4 h-4 inline" /></button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>


    </main>
  );
}

function StatCard({ icon: Icon, label, count, color }: { icon: LucideIcon; label: string; count: number; color: string }) {
  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-200">
      <Icon className={`w-6 h-6 ${color}`} />
      <div className="text-3xl font-black mt-2">{count}</div>
      <div className="text-slate-500 text-sm">{label}</div>
    </div>
  );
}

function Section({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="max-w-page mx-auto mb-12 bg-white rounded-2xl border border-slate-200 p-6">
      <h2 className="text-lg font-black flex items-center gap-2 mb-4"><Icon className="w-5 h-5" /> {title}</h2>
      {children}
    </section>
  );
}

function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`border rounded p-2 text-sm ${props.className ?? ""}`} />;
}

function StatusPill({ status }: { status: string }) {
  const color = status === "published" || status === "active" ? "bg-emerald-100 text-emerald-700"
              : status === "rejected" ? "bg-rose-100 text-rose-700"
              : status === "draft" ? "bg-slate-100 text-slate-600"
              : "bg-amber-100 text-amber-700";
  return <span className={`text-xs px-2 py-0.5 rounded-full ${color}`}>{status}</span>;
}
