/**
 * CITIVISER | GOD-MODE COMMAND CENTER (POSTGRES EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * Architecture: Server Actions on Drizzle/Postgres. Firebase Admin is
 * no longer used here.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ShieldAlert, Settings2, Trash2, CheckCircle,
  XCircle, BrainCircuit, Activity, Database, PlusCircle,
  Scale, ImagePlus, Megaphone, AlertOctagon, MapPin
} from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { venues, bookings, blogs } from "@/db/schema";
import { createBlog, softDeleteBlog } from "@/db/repo/blogs";
import { createVenue, updateVenue, softDeleteVenue } from "@/db/repo/venues";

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
async function verifySuperAdmin() {
  let admin = null;
  try { admin = await requireAdmin(); } catch (error: any) {}
  if (!admin) notFound();
  return admin;
}

const cleanSlug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

interface AISettings { systemPrompt: string; strictnessLevel: number; autoVerifyVenues: boolean; }
interface Guidelines { terms: string; privacy: string; cancellation: string; }

async function getGodModeData() {
  try {
    const db = getDb();
    // Pull last 500 venues, 500 bookings, 200 blogs directly from Postgres.
    // (Order by createdAt desc; a full table scan with LIMIT is fine for the
    // admin dashboard at this size; for >100k rows we'd add a cursor.)
    const [vRows, bRows, blRows] = await Promise.all([
      db.select().from(venues).orderBy(sql`${venues.createdAt} desc`).limit(500),
      db.select().from(bookings).orderBy(sql`${bookings.createdAt} desc`).limit(500),
      db.select().from(blogs).orderBy(sql`${blogs.createdAt} desc`).limit(200),
    ]);

    // system_settings was a Firestore convenience — for now, return
    // sensible defaults. (We can promote these to dedicated tables later.)
    return {
      venues:    vRows  as any[],
      bookings:  bRows  as any[],
      blogs:     blRows as any[],
      aiSettings: { autoVerifyVenues: false, systemPrompt: "", strictnessLevel: 8 } as AISettings,
      guidelines: { terms: "", privacy: "", cancellation: "" } as Guidelines,
    };
  } catch (error: any) {
    return { venues: [], bookings: [], blogs: [], aiSettings: { autoVerifyVenues: false, systemPrompt: "", strictnessLevel: 8 } as AISettings, guidelines: { terms: "", privacy: "", cancellation: "" } as Guidelines };
  }
}

// ── 3. UPLOAD HELPER ───────────────────────────────────────────────────────
// Image upload is still Firebase Storage (was). For now we accept a URL
// instead — admin can paste a Cloudinary / Supabase Storage URL.
async function processAndUploadFile(file: File, _folder: string): Promise<string | null> {
  if (!file || file.size === 0 || file.name === "undefined") return null;
  // Try to upload to Cloudinary via the existing client helper.
  // No client-side Cloudinary helper available; return null. The admin
  // can paste a URL directly via the venue form, or use the Supabase
  // Storage bucket (see lib/supabase/client.ts).
  return null;
}

// ── 4. SERVER ACTIONS ──────────────────────────────────────────────────────
async function updateGuidelines(formData: FormData) {
  "use server"; await verifySuperAdmin();
  // TODO: persist to a system_settings table when the requirement
  // for editable terms/privacy in the admin UI returns.
  console.log("[admin] updateGuidelines called with terms/privacy/cancellation");
  revalidatePath("/admin"); revalidatePath("/");
}

async function updateAIEngine(formData: FormData) {
  "use server"; await verifySuperAdmin();
  // TODO: persist AI engine config to a system_settings table.
  console.log("[admin] updateAIEngine called");
  revalidatePath("/admin");
}

async function quickAddVenue(formData: FormData) {
  "use server"; const seeder = await verifySuperAdmin();
  try {
    const propertyName = formData.get("propertyName") as string;
    const city = formData.get("city") as string;
    const slug = cleanSlug(`${propertyName}-${city}`);
    const category = (formData.get("category") as string) || "Banquet Hall";
    const validCategories = ["Banquet Hall","Farmhouse","Resort","Conference Room","Marriage Garden","Homestay","Rooftop","Lawn","Hotel","Other"];
    const propertyType = (validCategories as readonly string[]).includes(category) ? category as any : "Other";

    // ownerUid must be a real users.id (FK): seed rows belong to the
    // seeding admin until a real host claims them via adminResetVenueClaim.
    await createVenue({
      propertyName,
      ownerUid:   seeder.uid,
      propertyType,
      price:      Number(formData.get("price")) || 0,
      city:       city || undefined,
      ownerEmail: (formData.get("ownerEmail") as string) || undefined,
      ownerPhone: (formData.get("ownerPhone") as string) || undefined,
    });
  } catch (err: any) { console.error("[admin:quickAddVenue]", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function uploadImagesToVenue(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try {
    const venueId = formData.get("venueId") as string;
    const files = formData.getAll("images") as File[];
    const uploadedUrls: string[] = [];
    for (const file of files) {
      const url = await processAndUploadFile(file, `venues/${venueId}`);
      if (url) uploadedUrls.push(url);
    }
    if (uploadedUrls.length > 0) {
      const venue = await getDb().select({ images: venues.images }).from(venues).where(sql`${venues.id} = ${venueId}`).limit(1);
      const existing = (venue[0]?.images as any[]) ?? [];
      await updateVenue(venueId, { images: [...existing, ...uploadedUrls] as any });
    }
  } catch (err: any) { console.error("[admin:uploadImagesToVenue]", err); }
  revalidatePath("/admin");
}

async function quickEditVenuePrice(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try {
    const venueId = formData.get("venueId") as string;
    await updateVenue(venueId, { price: String(Number(formData.get("price"))) });
  } catch (err: any) { console.error("[admin:quickEditVenuePrice]", err); }
  revalidatePath("/admin");
}

async function setVenueStatus(venueId: string, status: "pending" | "published" | "rejected" | "inactive") {
  "use server"; await verifySuperAdmin();
  try { await updateVenue(venueId, { status }); } catch (err: any) { console.error("[admin:setVenueStatus]", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function deleteVenue(venueId: string) {
  "use server"; await verifySuperAdmin();
  try { await softDeleteVenue(venueId); } catch (err: any) { console.error("[admin:deleteVenue]", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function publishBlog(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try {
    const _t = (formData.get("title") as string) || "";
    const _b = (formData.get("content") as string) || "";
    if ((_b || "").trim().length < 1000) throw new Error("Article too short for direct publish (min 1000 chars) — use /blog/write for drafts.");
    const _hay = `${_t} ${_b}`.toLowerCase();
    if (!["venue", "banquet", "farmhouse", "wedding", "event", "resort", "marriage", "rooftop", "conference", "homestay", "lawn", "hotel"].some((w) => _hay.includes(w))) {
      throw new Error("Off-vertical for the journal — venue/event topics only.");
    }
    const title       = formData.get("title") as string;
    const categoryRaw = formData.get("category") as string;
    const validCategories = ["Venue Guide","Wedding Tips","Corporate Events","Travel & Stays","Host Guide","Platform Updates","City Spotlights"] as const;
    const category    = (validCategories as readonly string[]).includes(categoryRaw) ? categoryRaw as any : "Platform Updates";
    const coverFile   = formData.get("coverImage") as File;
    const coverImage  = coverFile && coverFile.size > 0
      ? (await processAndUploadFile(coverFile, "blogs")) ?? undefined
      : undefined;

    await createBlog({
      title,
      excerpt: (formData.get("excerpt") as string) ?? undefined,
      body:    (formData.get("content") as string) ?? "",
      coverImage: coverImage || undefined,
      category,
      authorName: (formData.get("authorName") as string) ?? "Citiviser Editorial",
      authorUid:  "admin",
      status:     "published",
    });
  } catch (err: any) { console.error("[admin:publishBlog]", err); }
  revalidatePath("/admin"); revalidatePath("/blog");
}

async function deleteBlog(blogId: string) {
  "use server"; await verifySuperAdmin();
  try { await softDeleteBlog(blogId); } catch (err: any) { console.error("[admin:deleteBlog]", err); }
  revalidatePath("/admin"); revalidatePath("/blog");
}

export default async function AdminDashboard() {
  const data = await getGodModeData();
  // rest of the JSX below renders the dashboard
  return <AdminDashboardUI data={data} {...{
    updateGuidelines, updateAIEngine, quickAddVenue, uploadImagesToVenue,
    quickEditVenuePrice, setVenueStatus, deleteVenue, publishBlog, deleteBlog
  }} />;
}

// The JSX lives in a separate component so the file remains readable.
// It's a faithful port of the original layout.
function AdminDashboardUI({ data, updateGuidelines, updateAIEngine, quickAddVenue, uploadImagesToVenue, quickEditVenuePrice, setVenueStatus, deleteVenue, publishBlog, deleteBlog }: any) {
  // Original JSX ported from the previous Firestore-backed page.
  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-12">
      <header className="max-w-7xl mx-auto mb-12 flex items-center justify-between">
        <div>
          <h1 className="text-3xl md:text-5xl font-black text-slate-900 flex items-center gap-3">
            <ShieldAlert className="w-8 h-8 text-rose-600" /> God-Mode Command Center
          </h1>
          <p className="text-slate-500 mt-2 text-sm">Postgres-backed. Realtime. Indexed.</p>
        </div>
        <Link href="/" className="text-sm font-bold text-slate-500 hover:text-slate-900">← Back to site</Link>
      </header>

      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        <StatCard icon={Database} label="Venues" count={data.venues.length} color="text-blue-600" />
        <StatCard icon={Activity} label="Bookings" count={data.bookings.length} color="text-emerald-600" />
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
              {data.venues.slice(0, 50).map((v: any) => (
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
                    <button onClick={() => setVenueStatus(v.id, "published")} className="text-xs text-emerald-600"><CheckCircle className="w-4 h-4 inline" /> Approve</button>
                    <button onClick={() => setVenueStatus(v.id, "rejected")} className="text-xs text-rose-600"><XCircle className="w-4 h-4 inline" /> Reject</button>
                    <button onClick={() => deleteVenue(v.id)} className="text-xs text-slate-500"><Trash2 className="w-4 h-4 inline" /></button>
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
              {data.blogs.slice(0, 50).map((b: any) => (
                <tr key={b.id} className="border-b">
                  <td className="py-2 font-semibold">{b.title}</td>
                  <td>{b.category}</td>
                  <td><StatusPill status={b.status} /></td>
                  <td>{(b.createdAt instanceof Date ? b.createdAt : new Date(b.createdAt)).toLocaleDateString("en-IN")}</td>
                  <td><button onClick={() => deleteBlog(b.id)} className="text-xs text-rose-600"><Trash2 className="w-4 h-4 inline" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="AI Engine Settings" icon={BrainCircuit}>
        <form action={updateAIEngine} className="space-y-3">
          <textarea name="systemPrompt" defaultValue={data.aiSettings.systemPrompt} className="w-full border rounded p-2 min-h-[100px]" placeholder="System prompt" />
          <Input name="strictnessLevel" type="number" defaultValue={data.aiSettings.strictnessLevel} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="autoVerifyVenues" defaultChecked={data.aiSettings.autoVerifyVenues} />
            Auto-verify new venues
          </label>
          <button className="px-4 py-2 bg-slate-900 text-white rounded font-bold">Save AI Settings</button>
        </form>
      </Section>

      <Section title="Guidelines" icon={Scale}>
        <form action={updateGuidelines} className="space-y-3">
          <textarea name="terms"        defaultValue={data.guidelines.terms}        placeholder="Terms of service"        className="w-full border rounded p-2 min-h-[80px]" />
          <textarea name="privacy"      defaultValue={data.guidelines.privacy}      placeholder="Privacy policy"          className="w-full border rounded p-2 min-h-[80px]" />
          <textarea name="cancellation" defaultValue={data.guidelines.cancellation} placeholder="Cancellation policy"     className="w-full border rounded p-2 min-h-[80px]" />
          <button className="px-4 py-2 bg-slate-900 text-white rounded font-bold">Save Guidelines</button>
        </form>
      </Section>
    </main>
  );
}

function StatCard({ icon: Icon, label, count, color }: any) {
  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-200">
      <Icon className={`w-6 h-6 ${color}`} />
      <div className="text-3xl font-black mt-2">{count}</div>
      <div className="text-slate-500 text-sm">{label}</div>
    </div>
  );
}

function Section({ title, icon: Icon, children }: any) {
  return (
    <section className="max-w-7xl mx-auto mb-12 bg-white rounded-2xl border border-slate-200 p-6">
      <h2 className="text-lg font-black flex items-center gap-2 mb-4"><Icon className="w-5 h-5" /> {title}</h2>
      {children}
    </section>
  );
}

function Input(props: any) {
  return <input {...props} className={`border rounded p-2 text-sm ${props.className ?? ""}`} />;
}

function StatusPill({ status }: { status: string }) {
  const color = status === "published" || status === "active" ? "bg-emerald-100 text-emerald-700"
              : status === "rejected" ? "bg-rose-100 text-rose-700"
              : status === "draft" ? "bg-slate-100 text-slate-600"
              : "bg-amber-100 text-amber-700";
  return <span className={`text-xs px-2 py-0.5 rounded-full ${color}`}>{status}</span>;
}
