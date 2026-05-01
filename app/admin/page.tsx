/**
 * CITIVISER | GOD-MODE COMMAND CENTER (V8.0 - FORT KNOX EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * Architecture: 100% Server Actions with Firebase Admin Storage Integration.
 * Security: Isolated try/catch boundaries, malicious file-extension sanitizers,
 * and trailing-hyphen SEO protection.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Metadata } from "next";
import { 
  ShieldAlert, Settings2, Trash2, CheckCircle, 
  XCircle, BrainCircuit, Activity, Database, PlusCircle, Scale, ImagePlus
} from "lucide-react";

import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin } from "@/lib/auth";
import type { Venue, Booking, Blog } from "@/types";

// Secure Firebase Admin Bucket integration for direct uploads
import { getStorage } from "firebase-admin/storage";
import { FieldValue } from "firebase-admin/firestore";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "God-Mode Dashboard | Citiviser",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
};

// ── 1. ABSOLUTE SECURITY LOCK ────────────────────────────────────────────────
const SUPER_ADMIN = "therealabhijeetjain@gmail.com";

async function verifySuperAdmin() {
  let admin;
  try {
    admin = await requireAdmin();
  } catch (error: any) {
    // 🌟 ERROR DETECTION FIX: Prevents swallowing Next.js internal redirects
    if (error?.digest?.startsWith("NEXT_REDIRECT")) {
      throw error;
    }
    redirect("/?auth=required");
  }

  if (admin.email !== SUPER_ADMIN) {
    redirect("/?error=unauthorized_god_mode");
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
      venues: venuesSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)),
      bookings: bookingsSnap.docs.map(d => ({ id: d.id, ...d.data() } as Booking)),
      blogs: blogsSnap.docs.map(d => ({ id: d.id, ...d.data() } as Blog)),
      aiSettings: (aiSnap.exists ? aiSnap.data() : { autoVerifyVenues: false, systemPrompt: "", strictnessLevel: 8 }) as AISettings,
      guidelines: (guidelinesSnap.exists ? guidelinesSnap.data() : { terms: "", privacy: "", cancellation: "" }) as Guidelines
    };
  } catch (error) {
    console.error("Critical Admin Fetch Error:", error);
    // Graceful fallback prevents the entire dashboard from white-screening
    return { venues: [], bookings: [], blogs: [], aiSettings: { autoVerifyVenues: false, systemPrompt: "", strictnessLevel: 8 }, guidelines: { terms: "", privacy: "", cancellation: "" } };
  }
}
// ── 2. CORE UPLOAD HELPER LOGIC (SECURE FIREBASE BUCKET) ─────────────────────
async function processAndUploadFile(file: File, folder: string): Promise<string | null> {
  if (!file || file.size === 0 || file.name === "undefined") return null;
  try {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error("CRITICAL: Missing Firebase Project ID in Environment Variables.");

    const bucketName = `${projectId}.appspot.com`;
    const bucket = getStorage().bucket(bucketName);
    
    // Secure Buffer Streaming
    const buffer = Buffer.from(await file.arrayBuffer());
    
    // 🌟 MALICIOUS EXTENSION SHIELD: Strips all non-alphanumeric chars from the extension
    const rawExt = file.name.split('.').pop() || "jpg";
    const safeExt = rawExt.replace(/[^a-zA-Z0-9]/g, ""); 
    
    const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${safeExt}`;
    const fileRef = bucket.file(fileName);

    await fileRef.save(buffer, { metadata: { contentType: file.type } });
    return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(fileName)}?alt=media`;
  } catch (error) {
    console.error(`Storage Engine Error for ${file.name}:`, error);
    return null;
  }
}
// ── 3. OMNIPOTENT SERVER ACTIONS (WITH ATOMIC ERROR CATCHING) ────────────────

async function updateGuidelines(formData: FormData) {
  "use server"; 
  await verifySuperAdmin(); // MUST be outside try/catch
  try {
    await adminDb.collection("system_settings").doc("guidelines").set({
      terms: formData.get("terms"), privacy: formData.get("privacy"), cancellation: formData.get("cancellation"), updatedAt: Date.now()
    }, { merge: true });
  } catch (err) { console.error("Guidelines Update Failed:", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function updateAIEngine(formData: FormData) {
  "use server"; 
  await verifySuperAdmin();
  try {
    await adminDb.collection("system_settings").doc("ai_core").set({
      systemPrompt: formData.get("systemPrompt"), strictnessLevel: Number(formData.get("strictnessLevel")), autoVerifyVenues: formData.get("autoVerifyVenues") === "on", updatedAt: Date.now()
    }, { merge: true });
  } catch (err) { console.error("AI Engine Update Failed:", err); }
  revalidatePath("/admin");
}

async function quickAddVenue(formData: FormData) {
  "use server"; 
  await verifySuperAdmin(); 
  try {
    const propertyName = formData.get("propertyName") as string;
    const city = formData.get("city") as string;
    const slug = cleanSlug(`${propertyName}-${city}`);
    
    await adminDb.collection("venues").add({
      propertyName, slug, city, category: formData.get("category") || "fitness", price: Number(formData.get("price")) || 0,
      ownerEmail: formData.get("ownerEmail"), ownerPhone: formData.get("ownerPhone") || "", status: "active", bookingCount: 0, aiScore: 99, createdAt: Date.now(), updatedAt: Date.now(), images: []
    });
  } catch (err) { console.error("Quick Add Venue Failed:", err); }
  revalidatePath("/admin"); revalidatePath("/"); 
}

async function uploadImagesToVenue(formData: FormData) {
  "use server"; 
  await verifySuperAdmin();
  try {
    const venueId = formData.get("venueId") as string;
    const files = formData.getAll("images") as File[];
    
    const uploadedUrls: string[] = [];
    for (const file of files) {
      const url = await processAndUploadFile(file, `venues/${venueId}`);
      if (url) uploadedUrls.push(url);
    }

    if (uploadedUrls.length > 0) {
      await adminDb.collection("venues").doc(venueId).update({
        images: FieldValue.arrayUnion(...uploadedUrls),
        updatedAt: Date.now()
      });
    }
  } catch (err) { console.error("Venue Image Upload Failed:", err); }
  revalidatePath("/admin");
}

async function quickEditVenuePrice(formData: FormData) {
  "use server"; 
  await verifySuperAdmin();
  try {
    await adminDb.collection("venues").doc(formData.get("venueId") as string).update({ price: Number(formData.get("price")), updatedAt: Date.now() });
  } catch (err) { console.error("Edit Price Failed:", err); }
  revalidatePath("/admin");
}

async function setVenueStatus(venueId: string, status: "active" | "pending" | "rejected") {
  "use server"; 
  await verifySuperAdmin();
  try {
    await adminDb.collection("venues").doc(venueId).update({ status, updatedAt: Date.now() });
  } catch (err) { console.error("Status Update Failed:", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function deleteVenue(venueId: string) {
  "use server"; 
  await verifySuperAdmin(); 
  try {
    await adminDb.collection("venues").doc(venueId).delete();
  } catch (err) { console.error("Delete Venue Failed:", err); }
  revalidatePath("/admin"); revalidatePath("/");
}

async function publishBlog(formData: FormData) {
  "use server"; 
  await verifySuperAdmin();
  try {
    const title = formData.get("title") as string;
    const coverImageFile = formData.get("coverImage") as File;
    const coverImageUrl = await processAndUploadFile(coverImageFile, 'blogs');

    await adminDb.collection("blogs").add({
      title, slug: cleanSlug(title),
      category: formData.get("category"), authorName: formData.get("authorName"), content: formData.get("content"),
      coverImage: coverImageUrl || "", 
      status: "published", createdAt: Date.now(), views: 0
    });
  } catch (err) { console.error("Publish Blog Failed:", err); }
  revalidatePath("/admin"); revalidatePath("/blog");
}

async function deleteBlog(blogId: string) {
  "use server"; 
  await verifySuperAdmin(); 
  try {
    await adminDb.collection("blogs").doc(blogId).delete();
  } catch (err) { console.error("Delete Blog Failed:", err); }
  revalidatePath("/admin"); revalidatePath("/blog");
}
// ── 4. DASHBOARD UI ──────────────────────────────────────────────────────────
export default async function GodModeAdminPage() {
  const admin = await verifySuperAdmin();
  const { venues, bookings, blogs, aiSettings, guidelines } = await getGodModeData();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 pb-24 selection:bg-[#F26B21] selection:text-white font-sans scroll-smooth">
      <header className="bg-black/80 border-b border-white/10 sticky top-0 z-50 backdrop-blur-xl">
        <div className="max-w-[90rem] mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-500/20 border border-red-500/50 flex items-center justify-center animate-pulse">
              <ShieldAlert className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight">God-Mode Protocol Active</h1>
              <p className="text-xs text-red-400 font-mono">Owner: {admin.email}</p>
            </div>
          </div>
          <div className="hidden md:flex gap-6 text-[10px] font-black uppercase tracking-widest bg-white/5 px-4 py-2 rounded-full border border-white/10">
            <a href="#ai" className="hover:text-[#F26B21] transition-colors">AI Core</a>
            <a href="#policies" className="hover:text-[#F26B21] transition-colors">Policies</a>
            <a href="#venues" className="hover:text-[#F26B21] transition-colors">Venues</a>
            <a href="#blogs" className="hover:text-[#F26B21] transition-colors">Content</a>
          </div>
        </div>
      </header>

      <main className="max-w-[90rem] mx-auto px-6 py-8 space-y-16">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-gradient-to-br from-slate-900 to-black border border-white/10 p-5 rounded-2xl shadow-2xl">
            <Activity className="w-5 h-5 text-[#F26B21] mb-2" />
            <div className="text-4xl font-black text-white">{venues.length}</div>
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Active Venues</div>
          </div>
          <div className="bg-gradient-to-br from-slate-900 to-black border border-white/10 p-5 rounded-2xl shadow-2xl">
            <Database className="w-5 h-5 text-blue-500 mb-2" />
            <div className="text-4xl font-black text-white">{bookings.length}</div>
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Total Bookings</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <section id="ai" className="scroll-mt-32">
            <div className="flex items-center gap-2 mb-4">
              <BrainCircuit className="w-5 h-5 text-purple-400" />
              <h2 className="text-xl font-black text-white uppercase tracking-wider">AI Engine</h2>
            </div>
            <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 shadow-2xl h-full">
              <form action={updateAIEngine} className="space-y-6">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">System Prompt</label>
                  <textarea name="systemPrompt" defaultValue={aiSettings.systemPrompt} className="w-full h-32 bg-black border border-white/10 rounded-xl p-4 text-xs text-green-400 font-mono focus:border-purple-500 outline-none resize-none" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Strictness (1-10)</label>
                    <input type="number" name="strictnessLevel" defaultValue={aiSettings.strictnessLevel} min="1" max="10" className="w-full bg-black border border-white/10 rounded-xl p-3 text-white font-bold outline-none focus:border-purple-500 text-sm" />
                  </div>
                  <div className="flex items-center justify-between bg-black border border-white/10 p-3 rounded-xl">
                    <div className="text-[10px] font-bold text-white uppercase tracking-widest">Auto-Verify</div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" name="autoVerifyVenues" defaultChecked={aiSettings.autoVerifyVenues} className="sr-only peer" />
                      <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-500"></div>
                    </label>
                  </div>
                </div>
                <button type="submit" aria-label="Save AI Protocols" className="w-full py-3 bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-widest rounded-xl transition-colors">Save AI State</button>
              </form>
            </div>
          </section>

          <section id="policies" className="scroll-mt-32">
            <div className="flex items-center gap-2 mb-4">
              <Scale className="w-5 h-5 text-blue-500" />
              <h2 className="text-xl font-black text-white uppercase tracking-wider">Global Guidelines</h2>
            </div>
            <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 shadow-2xl h-full">
              <form action={updateGuidelines} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Terms & Conditions</label>
                  <textarea name="terms" defaultValue={guidelines.terms} placeholder="Paste T&C here..." className="w-full h-20 bg-black border border-white/10 rounded-xl p-3 text-xs text-slate-300 focus:border-blue-500 outline-none resize-none" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Cancellation Policy</label>
                  <textarea name="cancellation" defaultValue={guidelines.cancellation} placeholder="Paste Cancellation Policy here..." className="w-full h-20 bg-black border border-white/10 rounded-xl p-3 text-xs text-slate-300 focus:border-blue-500 outline-none resize-none" />
                </div>
                <button type="submit" aria-label="Publish Policies" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest rounded-xl transition-colors">Publish Policies</button>
              </form>
            </div>
          </section>
        </div>

        <section id="venues" className="scroll-mt-32">
          <h2 className="text-xl font-black text-white uppercase tracking-wider mb-4">🏢 Venues</h2>
          <div className="bg-slate-900 border border-white/10 rounded-t-2xl p-6 border-b-0 overflow-x-auto">
            <form action={quickAddVenue} className="flex flex-wrap gap-2 min-w-[700px]">
              <input required type="text" name="propertyName" placeholder="Venue Name" className="flex-1 bg-black border border-white/10 rounded-lg p-3 text-white text-xs focus:border-[#F26B21] outline-none" />
              <input required type="email" name="ownerEmail" placeholder="Owner Email" className="flex-1 bg-black border border-white/10 rounded-lg p-3 text-white text-xs focus:border-[#F26B21] outline-none" />
              <input required type="text" name="city" placeholder="City" className="w-32 bg-black border border-white/10 rounded-lg p-3 text-white text-xs focus:border-[#F26B21] outline-none" />
              <input required type="number" name="price" placeholder="Price ₹" className="w-28 bg-black border border-white/10 rounded-lg p-3 text-white text-xs focus:border-[#F26B21] outline-none" />
              <button type="submit" aria-label="Add Venue" className="px-6 bg-[#F26B21] hover:bg-orange-600 text-white text-xs font-black uppercase tracking-widest rounded-lg flex items-center gap-2">
                <PlusCircle className="w-4 h-4" /> Add
              </button>
            </form>
          </div>
          <div className="bg-slate-900 border border-white/10 rounded-b-2xl overflow-x-auto shadow-2xl">
            <table className="w-full text-left text-xs min-w-[900px]">
              <thead className="bg-black border-b border-white/10 font-black uppercase text-slate-500 tracking-widest">
                <tr><th className="p-4">Venue</th><th className="p-4">Status</th><th className="p-4">Edit Price</th><th className="p-4">Manage Photos</th><th className="p-4 text-right">God Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {venues.map(v => (
                  <tr key={v.id} className="hover:bg-white/5 transition-colors group">
                    <td className="p-4 font-bold text-white">{v.propertyName} <br/><span className="text-[10px] text-slate-500 font-normal">{v.ownerEmail}</span></td>
                    <td className="p-4"><span className={`px-2 py-1 rounded-[4px] font-black uppercase text-[9px] tracking-widest ${v.status === 'active' ? 'bg-green-500/20 text-green-400' : 'bg-amber-500/20 text-amber-400'}`}>{v.status}</span></td>
                    <td className="p-4">
                      <form action={quickEditVenuePrice} className="flex items-center gap-2">
                        <input type="hidden" name="venueId" value={v.id} />
                        <input type="number" name="price" defaultValue={v.price} className="w-20 bg-black border border-white/10 rounded p-1.5 text-white text-xs outline-none focus:border-blue-500" />
                        <button type="submit" aria-label="Save Price" className="opacity-0 group-hover:opacity-100 p-1.5 bg-blue-500/20 text-blue-500 rounded transition-all hover:bg-blue-500 focus:opacity-100 hover:text-white" title="Save Price"><CheckCircle className="w-3.5 h-3.5" /></button>
                      </form>
                    </td>
                    <td className="p-4">
                      <form action={uploadImagesToVenue} className="flex items-center gap-2">
                        <input type="hidden" name="venueId" value={v.id} />
                        <input type="file" name="images" multiple accept="image/jpeg, image/png, image/webp" className="w-28 text-[10px] text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[9px] file:font-bold file:bg-[#F26B21]/10 file:text-[#F26B21] hover:file:bg-[#F26B21]/20 cursor-pointer" />
                        <button type="submit" aria-label="Upload Photos" className="p-1.5 bg-[#F26B21]/20 text-[#F26B21] rounded hover:bg-[#F26B21] hover:text-white transition-all"><ImagePlus className="w-3.5 h-3.5" /></button>
                      </form>
                      <span className="text-[9px] text-slate-500 mt-1 block uppercase tracking-widest">{v.images?.length || 0} Photos Live</span>
                    </td>
                    <td className="p-4 flex justify-end gap-2">
                      {v.status !== 'active' && <form action={setVenueStatus.bind(null, v.id, "active")}><button aria-label="Approve" className="p-2 bg-green-500/20 text-green-400 rounded hover:bg-green-500/40"><CheckCircle className="w-4 h-4"/></button></form>}
                      {v.status === 'active' && <form action={setVenueStatus.bind(null, v.id, "pending")}><button aria-label="Suspend" className="p-2 bg-amber-500/20 text-amber-400 rounded hover:bg-amber-500/40"><XCircle className="w-4 h-4"/></button></form>}
                      <form action={deleteVenue.bind(null, v.id)}><button aria-label="Delete" className="p-2 bg-red-500/20 text-red-400 rounded hover:bg-red-500/40"><Trash2 className="w-4 h-4"/></button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="blogs" className="scroll-mt-32">
          <h2 className="text-xl font-black text-white uppercase tracking-wider mb-4">📝 Content CMS</h2>
          <details className="bg-slate-900 border border-white/10 rounded-2xl mb-6 shadow-2xl group">
            <summary className="p-4 text-xs font-black text-white uppercase tracking-widest cursor-pointer list-none flex items-center gap-2 hover:bg-white/5 rounded-2xl transition-colors">
              <PlusCircle className="w-4 h-4 text-[#F26B21] group-open:rotate-45 transition-transform" /> Write New Blog Post
            </summary>
            <form action={publishBlog} className="p-6 border-t border-white/10 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input required type="text" name="title" placeholder="Blog Title" className="md:col-span-2 bg-black border border-white/10 rounded-lg p-3 text-white text-xs outline-none focus:border-[#F26B21]" />
                <input required type="text" name="category" placeholder="Category" className="bg-black border border-white/10 rounded-lg p-3 text-white text-xs outline-none focus:border-[#F26B21]" />
                <input required type="text" name="authorName" placeholder="Author Name" className="bg-black border border-white/10 rounded-lg p-3 text-white text-xs outline-none focus:border-[#F26B21]" />
                
                <div className="md:col-span-2 bg-black border border-white/10 rounded-lg p-2 flex items-center gap-3">
                   <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2">Cover Image:</label>
                   <input required type="file" name="coverImage" accept="image/jpeg, image/png, image/webp" className="flex-1 text-[10px] text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[9px] file:font-bold file:bg-[#F26B21]/10 file:text-[#F26B21] hover:file:bg-[#F26B21]/20 cursor-pointer" />
                </div>

                <textarea required name="content" placeholder="Write blog content here..." className="md:col-span-3 h-40 bg-black border border-white/10 rounded-lg p-3 text-white text-xs outline-none focus:border-[#F26B21] resize-none" />
              </div>
              <button type="submit" aria-label="Publish Article" className="w-full py-3 bg-[#F26B21] hover:bg-orange-600 text-white text-xs font-black uppercase tracking-widest rounded-lg transition-all">Publish Article Live</button>
            </form>
          </details>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {blogs.map(blog => (
              <div key={blog.id} className="bg-slate-900 border border-white/10 p-5 rounded-2xl flex flex-col justify-between shadow-xl">
                <div>
                  <div className="text-[10px] font-bold text-[#F26B21] mb-2 uppercase tracking-widest">{blog.category}</div>
                  <h3 className="font-bold text-white text-sm mb-1 line-clamp-2 leading-tight">{blog.title}</h3>
                </div>
                <form action={deleteBlog.bind(null, blog.id)} className="mt-4 pt-4 border-t border-white/5 flex justify-end">
                  <button type="submit" aria-label="Delete Blog" className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-red-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
                </form>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
      }
                        
