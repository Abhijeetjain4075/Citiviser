/**
 * CITIVISER | GOD-MODE COMMAND CENTER (BLACKHOLE EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * Architecture: 100% Server Actions with Firebase Admin Storage Integration.
 * Security: Security by Obscurity (Fake 404s), Absolute De-Indexing.
 * Theme: Native Citiviser Light Mode (Enterprise CRM layout).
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
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin } from "@/lib/auth";
import type { Venue, Booking, Blog } from "@/types";

import { getStorage } from "firebase-admin/storage";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { FieldValue } from "firebase-admin/firestore";

export const dynamic = "force-dynamic";

// ── 1. ABSOLUTE DE-INDEXING (BLACKHOLE METADATA) ─────────────────────────────
export const metadata: Metadata = {
  title: "Not Found", 
  robots: { 
    index: false, follow: false, nocache: true, noarchive: true, nosnippet: true, 
    googleBot: { index: false, follow: false, noarchive: true, nosnippet: true, "max-image-preview": "none" } 
  }
};

// ── 2. THE FAKE 404 SHIELD ───────────────────────────────────────────────────
// FIX: Removed the SUPER_ADMIN literal + `admin.email !== SUPER_ADMIN` check.
// That pattern was a regression — it locked out any admin promoted via the
// multi-admin setAdminClaim() flow. requireAdmin() (lib/auth.ts) already
// checks BOTH the Firebase custom claim AND the bootstrap email match
// (ADMIN_EMAIL env var), which is the correct multi-admin behavior.
async function verifySuperAdmin() {
  let admin = null;
  try {
    admin = await requireAdmin();
  } catch (error: any) {}

  if (!admin) {
    notFound(); // 🌟 RETURNS A DEAD 404 ERROR.
  }
  return admin;
}

// ── UTILITIES ────────────────────────────────────────────────────────────────
const cleanSlug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

interface AISettings { systemPrompt: string; strictnessLevel: number; autoVerifyVenues: boolean; }
interface Guidelines { terms: string; privacy: string; cancellation: string; }

async function getGodModeData() {
  try {
    const [venuesSnap, bookingsSnap, blogsSnap, aiSnap, guidelinesSnap] = await Promise.all([
      adminDb.collection("venues").orderBy("createdAt", "desc").limit(500).get(),
      adminDb.collection("bookings").orderBy("createdAt", "desc").limit(500).get(),
      adminDb.collection("blogs").orderBy("createdAt", "desc").limit(200).get(),
      adminDb.collection("system_settings").doc("ai_core").get(),
      adminDb.collection("system_settings").doc("guidelines").get()
    ]);
    return {
      venues: venuesSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Venue)),
      bookings: bookingsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Booking)),
      blogs: blogsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Blog)),
      aiSettings: (aiSnap.exists ? aiSnap.data() : { autoVerifyVenues: false, systemPrompt: "", strictnessLevel: 8 }) as AISettings,
      guidelines: (guidelinesSnap.exists ? guidelinesSnap.data() : { terms: "", privacy: "", cancellation: "" }) as Guidelines
    };
  } catch (error: any) {
    return { venues: [], bookings: [], blogs: [], aiSettings: { autoVerifyVenues: false, systemPrompt: "", strictnessLevel: 8 }, guidelines: { terms: "", privacy: "", cancellation: "" } };
  }
}
// ── 3. CORE UPLOAD HELPER LOGIC ──────────────────────────────────────────────
async function processAndUploadFile(file: File, folder: string): Promise<string | null> {
  if (!file || file.size === 0 || file.name === "undefined") return null;
  try {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error("Missing Firebase Project ID");
    const bucket = getStorage().bucket(`${projectId}.appspot.com`);
    const buffer = Buffer.from(await file.arrayBuffer());
    const rawExt = file.name.split('.').pop() || "jpg";
    const safeExt = rawExt.replace(/[^a-zA-Z0-9]/g, "");
    const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${safeExt}`;
    const fileRef = bucket.file(fileName);
    await fileRef.save(buffer, { metadata: { contentType: file.type } });
    return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(fileName)}?alt=media`;
  } catch (error: any) { return null; }
}

// ── 4. OMNIPOTENT SERVER ACTIONS ─────────────────────────────────────────────
async function updateGuidelines(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try {
    await adminDb.collection("system_settings").doc("guidelines").set({
      terms: formData.get("terms"), privacy: formData.get("privacy"), cancellation: formData.get("cancellation"), updatedAt: Date.now()
    }, { merge: true });
  } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function updateAIEngine(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try {
    await adminDb.collection("system_settings").doc("ai_core").set({
      systemPrompt: formData.get("systemPrompt"), strictnessLevel: Number(formData.get("strictnessLevel")), autoVerifyVenues: formData.get("autoVerifyVenues") === "on", updatedAt: Date.now()
    }, { merge: true });
  } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin");
}

async function quickAddVenue(formData: FormData) {
  "use server"; await verifySuperAdmin(); 
  try {
    const propertyName = formData.get("propertyName") as string;
    const city = formData.get("city") as string;
    const slug = cleanSlug(`${propertyName}-${city}`);
    
    await adminDb.collection("venues").add({
      propertyName, slug, city, 
      category: formData.get("category") || "Banquet Hall", // 🌟 FIXED Bizarre "fitness" bug
      price: Number(formData.get("price")) || 0,
      ownerEmail: formData.get("ownerEmail"), ownerPhone: formData.get("ownerPhone") || "", 
      status: "active", bookingCount: 0, aiScore: 99, createdAt: Date.now(), updatedAt: Date.now(), images: []
    });
  } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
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
      await adminDb.collection("venues").doc(venueId).update({ images: FieldValue.arrayUnion(...uploadedUrls), updatedAt: Date.now() });
    }
  } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin");
}

async function quickEditVenuePrice(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try { await adminDb.collection("venues").doc(formData.get("venueId") as string).update({ price: Number(formData.get("price")), updatedAt: Date.now() }); } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin");
}

async function setVenueStatus(venueId: string, status: "active" | "pending" | "rejected") {
  "use server"; await verifySuperAdmin();
  try { await adminDb.collection("venues").doc(venueId).update({ status, updatedAt: Date.now() }); } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function deleteVenue(venueId: string) {
  "use server"; await verifySuperAdmin();
  try { await adminDb.collection("venues").doc(venueId).delete(); } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function publishBlog(formData: FormData) {
  "use server"; await verifySuperAdmin();
  try {
    const title = formData.get("title") as string;
    const coverImageUrl = await processAndUploadFile(formData.get("coverImage") as File, 'blogs');
    await adminDb.collection("blogs").add({
      title, slug: cleanSlug(title), category: formData.get("category"), authorName: formData.get("authorName"), content: formData.get("content"),
      coverImage: coverImageUrl || "", status: "published", createdAt: Date.now(), views: 0
    });
  } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin"); revalidatePath("/blog");
}

async function deleteBlog(blogId: string) {
  "use server"; await verifySuperAdmin(); 
  try { await adminDb.collection("blogs").doc(blogId).delete(); } catch (err: any) { console.error("[admin:publishBlog/uploadImages/other]", err); }
  revalidatePath("/admin"); revalidatePath("/blog");
    }
    // ── 5. DASHBOARD UI ──────────────────────────────────────────────────────────
export default async function GodModeAdminPage() {
  const admin = await verifySuperAdmin();
  const { venues, bookings, blogs, aiSettings, guidelines } = await getGodModeData();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 font-sans scroll-smooth">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-[90rem] mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5 text-[#0A4D92]" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 tracking-tight">Citiviser Admin</h1>
              <p className="text-xs text-slate-500 font-bold uppercase tracking-widest">{admin.email}</p>
            </div>
          </div>
          <div className="hidden md:flex gap-6 text-[10px] font-black uppercase tracking-widest bg-slate-50 px-5 py-2.5 rounded-full border border-slate-200 text-slate-600">
            <a href="#ai" className="hover:text-[#0A4D92] transition-colors">AI Core</a>
            <a href="#policies" className="hover:text-[#0A4D92] transition-colors">Policies</a>
            <a href="#venues" className="hover:text-[#0A4D92] transition-colors">Venues</a>
            <a href="#blogs" className="hover:text-[#0A4D92] transition-colors">Content</a>
          </div>
        </div>
      </header>

      <main className="max-w-[90rem] mx-auto px-6 py-8 space-y-10">
        
        {/* 🌟 NEW: COMMAND MODULES (Navigation to Sub-Folders) */}
        <section>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Primary Action: Leads */}
            <Link href="/admin/leads" className="bg-[#0A4D92] text-white p-6 rounded-3xl shadow-lg hover:shadow-xl hover:-translate-y-1 transition-all group relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-blue-500/20 rounded-full blur-3xl group-hover:bg-blue-500/30 transition-all" />
              <ShieldAlert className="w-8 h-8 mb-4 text-blue-300" />
              <h2 className="text-xl font-black tracking-tight">Lead Triage</h2>
              <p className="text-xs font-semibold text-blue-200 mt-1 uppercase tracking-widest">Process Guest Quotes</p>
            </Link>

            {/* Secondary Actions */}
            <Link href="/admin/add-venue" className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm hover:shadow-md hover:border-blue-300 hover:-translate-y-1 transition-all group">
              <MapPin className="w-8 h-8 mb-4 text-slate-400 group-hover:text-[#0A4D92] transition-colors" />
              <h2 className="text-xl font-black text-slate-900 tracking-tight">Advanced Venue Add</h2>
              <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-widest">Full Property Setup</p>
            </Link>

            <Link href="/admin/press-desk" className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm hover:shadow-md hover:border-orange-300 hover:-translate-y-1 transition-all group">
              <Megaphone className="w-8 h-8 mb-4 text-slate-400 group-hover:text-[#F26B21] transition-colors" />
              <h2 className="text-xl font-black text-slate-900 tracking-tight">Press Desk</h2>
              <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-widest">Announcements & PR</p>
            </Link>

            <Link href="/admin/error-logs" className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm hover:shadow-md hover:border-red-300 hover:-translate-y-1 transition-all group">
              <AlertOctagon className="w-8 h-8 mb-4 text-slate-400 group-hover:text-red-500 transition-colors" />
              <h2 className="text-xl font-black text-slate-900 tracking-tight">Error Logs</h2>
              <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-widest">System Health</p>
            </Link>

          </div>
        </section>
                {/* STATS ROW */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm hover:shadow-md transition-shadow">
            <Activity className="w-6 h-6 text-[#0A4D92] mb-4" />
            <div className="text-4xl font-black text-slate-900">{venues.length}</div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Active Venues</div>
          </div>
          <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm hover:shadow-md transition-shadow">
            <Database className="w-6 h-6 text-[#F26B21] mb-4" />
            <div className="text-4xl font-black text-slate-900">{bookings.length}</div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total Bookings</div>
          </div>
        </div>

        {/* AI & POLICIES ROW */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <section id="ai" className="scroll-mt-32">
            <div className="flex items-center gap-2 mb-4 px-2">
              <BrainCircuit className="w-5 h-5 text-[#0A4D92]" />
              <h2 className="text-xl font-black text-slate-900 uppercase tracking-wider">AI Engine</h2>
            </div>
            <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-sm h-full">
              <form action={updateAIEngine} className="space-y-6">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">System Prompt</label>
                  <textarea name="systemPrompt" defaultValue={aiSettings.systemPrompt} className="w-full h-32 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 focus:border-[#0A4D92] focus:ring-1 focus:ring-[#0A4D92] outline-none resize-none transition-all" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">Strictness (1-10)</label>
                    <input type="number" name="strictnessLevel" defaultValue={aiSettings.strictnessLevel} min="1" max="10" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-slate-900 font-bold focus:border-[#0A4D92] outline-none transition-all" />
                  </div>
                  <div className="flex flex-col justify-end pb-1">
                    <label className="flex items-center justify-between bg-slate-50 border border-slate-200 p-3.5 rounded-xl cursor-pointer">
                      <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Auto-Verify</span>
                      <div className="relative inline-flex items-center">
                        <input type="checkbox" name="autoVerifyVenues" defaultChecked={aiSettings.autoVerifyVenues} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#0A4D92]"></div>
                      </div>
                    </label>
                  </div>
                </div>
                <button type="submit" className="w-full py-4 bg-[#0A4D92] hover:bg-blue-800 text-white text-xs font-black uppercase tracking-widest rounded-xl transition-all shadow-md">Save AI State</button>
              </form>
            </div>
          </section>

          <section id="policies" className="scroll-mt-32">
            <div className="flex items-center gap-2 mb-4 px-2">
              <Scale className="w-5 h-5 text-[#0A4D92]" />
              <h2 className="text-xl font-black text-slate-900 uppercase tracking-wider">Global Guidelines</h2>
            </div>
            <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-sm h-full">
              <form action={updateGuidelines} className="space-y-6">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">Terms & Conditions</label>
                  <textarea name="terms" defaultValue={guidelines.terms} placeholder="Paste T&C here..." className="w-full h-20 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 focus:border-[#0A4D92] outline-none resize-none transition-all" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">Cancellation Policy</label>
                  <textarea name="cancellation" defaultValue={guidelines.cancellation} placeholder="Paste Cancellation Policy here..." className="w-full h-20 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 focus:border-[#0A4D92] outline-none resize-none transition-all" />
                </div>
                <button type="submit" className="w-full py-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-widest rounded-xl transition-all shadow-md">Publish Policies</button>
              </form>
            </div>
          </section>
        </div>
                {/* VENUES MATRIX */}
        <section id="venues" className="scroll-mt-32">
          <div className="flex items-center gap-2 mb-4 px-2">
             <h2 className="text-xl font-black text-slate-900 uppercase tracking-wider">🏢 Venue Matrix</h2>
          </div>
          <div className="bg-white border border-slate-200 rounded-t-3xl p-6 border-b-0 overflow-x-auto shadow-sm">
            <form action={quickAddVenue} className="flex flex-wrap gap-3 min-w-[700px]">
              <input required type="text" name="propertyName" placeholder="Venue Name" className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-slate-900 text-sm font-semibold focus:border-[#0A4D92] outline-none transition-all" />
              <input required type="email" name="ownerEmail" placeholder="Owner Email" className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-slate-900 text-sm font-semibold focus:border-[#0A4D92] outline-none transition-all" />
              <input required type="text" name="city" placeholder="City" className="w-36 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-slate-900 text-sm font-semibold focus:border-[#0A4D92] outline-none transition-all" />
              <input required type="number" name="price" placeholder="Price ₹" className="w-32 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-slate-900 text-sm font-semibold focus:border-[#0A4D92] outline-none transition-all" />
              <button type="submit" className="px-6 bg-[#F26B21] hover:bg-orange-600 text-white text-xs font-black uppercase tracking-widest rounded-xl flex items-center gap-2 shadow-md transition-all">
                <PlusCircle className="w-4 h-4" /> Add
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-b-3xl overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm min-w-[900px]">
              <thead className="bg-slate-50 border-b border-slate-200 font-black uppercase text-slate-500 text-[10px] tracking-widest">
                <tr><th className="p-5">Venue & Owner</th><th className="p-5">Status</th><th className="p-5">Edit Price</th><th className="p-5">Manage Photos</th><th className="p-5 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {venues.map((v: any) => (
                  <tr key={v.id} className="hover:bg-slate-50 transition-colors group">
                    <td className="p-5 font-bold text-slate-900">{v.propertyName} <br/><span className="text-xs text-slate-500 font-medium">{v.ownerEmail}</span></td>
                    <td className="p-5">
                      <span className={`px-3 py-1.5 rounded-lg font-black uppercase text-[10px] tracking-widest ${v.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {v.status}
                      </span>
                    </td>
                    <td className="p-5">
                      <form action={quickEditVenuePrice} className="flex items-center gap-2">
                        <input type="hidden" name="venueId" value={v.id} />
                        <input type="number" name="price" defaultValue={v.price} className="w-24 bg-white border border-slate-200 rounded-lg p-2 text-slate-900 text-sm font-bold outline-none focus:border-[#0A4D92]" />
                        <button type="submit" className="opacity-0 group-hover:opacity-100 p-2 bg-blue-50 text-[#0A4D92] rounded-lg transition-all hover:bg-[#0A4D92] focus:opacity-100 hover:text-white"><CheckCircle className="w-4 h-4" /></button>
                      </form>
                    </td>
                    <td className="p-5">
                      <form action={uploadImagesToVenue} className="flex items-center gap-2">
                        <input type="hidden" name="venueId" value={v.id} />
                        <input type="file" name="images" multiple accept="image/jpeg, image/png, image/webp" className="w-32 text-[10px] text-slate-500 file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:text-[10px] file:font-bold file:bg-[#0A4D92]/10 file:text-[#0A4D92] hover:file:bg-[#0A4D92]/20 cursor-pointer" />
                        <button type="submit" className="p-2 bg-[#0A4D92]/10 text-[#0A4D92] rounded-lg hover:bg-[#0A4D92] hover:text-white transition-all"><ImagePlus className="w-4 h-4" /></button>
                      </form>
                      <span className="text-[10px] text-slate-400 mt-1.5 block font-bold uppercase tracking-widest">{v.images?.length || 0} Photos Live</span>
                    </td>
                    <td className="p-5 flex justify-end gap-2">
                      {v.status !== 'active' && <form action={setVenueStatus.bind(null, v.id, "active")}><button aria-label="Approve" className="p-2 bg-emerald-50 text-emerald-600 rounded-lg hover:bg-emerald-100 transition-colors"><CheckCircle className="w-4 h-4"/></button></form>}
                      {v.status === 'active' && <form action={setVenueStatus.bind(null, v.id, "pending")}><button aria-label="Suspend" className="p-2 bg-amber-50 text-amber-600 rounded-lg hover:bg-amber-100 transition-colors"><XCircle className="w-4 h-4"/></button></form>}
                      <form action={deleteVenue.bind(null, v.id)}><button aria-label="Delete" className="p-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors"><Trash2 className="w-4 h-4"/></button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* CONTENT CMS */}
        <section id="blogs" className="scroll-mt-32">
          <div className="flex items-center gap-2 mb-4 px-2">
            <h2 className="text-xl font-black text-slate-900 uppercase tracking-wider">📝 Content CMS</h2>
          </div>
          
          <details className="bg-white border border-slate-200 rounded-3xl mb-8 shadow-sm group">
            <summary className="p-6 text-sm font-black text-slate-700 uppercase tracking-widest cursor-pointer list-none flex items-center gap-3 hover:bg-slate-50 rounded-3xl transition-colors">
              <div className="p-1.5 bg-blue-50 rounded-lg group-open:rotate-45 transition-transform"><PlusCircle className="w-5 h-5 text-[#0A4D92]" /></div> 
              Write New Blog Post
            </summary>
            <form action={publishBlog} className="p-8 border-t border-slate-100 space-y-5 bg-slate-50/50 rounded-b-3xl">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <input required type="text" name="title" placeholder="Blog Title" className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-4 text-slate-900 text-sm font-semibold outline-none focus:border-[#0A4D92]" />
                <input required type="text" name="category" placeholder="Category" className="bg-white border border-slate-200 rounded-xl p-4 text-slate-900 text-sm font-semibold outline-none focus:border-[#0A4D92]" />
                <input required type="text" name="authorName" placeholder="Author Name" className="bg-white border border-slate-200 rounded-xl p-4 text-slate-900 text-sm font-semibold outline-none focus:border-[#0A4D92]" />
                
                <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3">
                   <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-2">Cover Image:</label>
                   <input required type="file" name="coverImage" accept="image/jpeg, image/png, image/webp" className="flex-1 text-[10px] text-slate-500 file:mr-2 file:py-1.5 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:font-bold file:bg-blue-50 file:text-[#0A4D92] hover:file:bg-blue-100 cursor-pointer transition-colors" />
                </div>

                <textarea required name="content" placeholder="Write markdown blog content here..." className="md:col-span-3 h-48 bg-white border border-slate-200 rounded-xl p-4 text-slate-900 text-sm font-medium outline-none focus:border-[#0A4D92] resize-none" />
              </div>
              <button type="submit" className="w-full py-4 bg-[#0A4D92] hover:bg-blue-800 text-white text-sm font-black uppercase tracking-widest rounded-xl transition-all shadow-md">Publish Article Live</button>
            </form>
          </details>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {blogs.map((blog: any) => (
              <div key={blog.id} className="bg-white border border-slate-200 p-6 rounded-3xl flex flex-col justify-between shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <div className="text-[10px] font-black text-[#F26B21] mb-3 uppercase tracking-widest bg-orange-50 w-fit px-2.5 py-1 rounded-md">{blog.category}</div>
                  <h3 className="font-bold text-slate-900 text-base mb-1 line-clamp-3 leading-snug">{blog.title}</h3>
                </div>
                <form action={deleteBlog.bind(null, blog.id)} className="mt-5 pt-5 border-t border-slate-100 flex justify-end">
                  <button type="submit" aria-label="Delete Blog" className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-red-500 hover:text-red-700 bg-red-50 px-3 py-1.5 rounded-lg transition-colors"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
                </form>
              </div>
            ))}
          </div>
        </section>

      </main>
    </div>
  );
}
