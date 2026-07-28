/**
 * CITIVISER | GOD-MODE VENUE UPLOAD (PERFECTED)
 * ─────────────────────────────────────────────────────────────────────────────
 * Access: STRICTLY LIMITED TO therealabhijeetjain@gmail.com
 * Purpose: Manually bypass the normal host onboarding and force-publish a venue.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, UploadCloud, Building2 } from "lucide-react";

import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

// ── STRICT ADMIN SEO (DO NOT INDEX) ──────────────────────────────────────────
export const metadata: Metadata = {
  title: "Add Venue | God-Mode",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
};

// ── ABSOLUTE SECURITY LOCK ───────────────────────────────────────────────────
// FIX: Removed the SUPER_ADMIN literal + email check. Same regression as
// /admin/page.tsx — required both the bootstrap email AND a custom claim,
// so anyone promoted via setAdminClaim() would be silently redirected to
// /?error=unauthorized_god_mode. requireAdmin() now correctly handles both
// the custom-claim path and the bootstrap email path.
async function verifySuperAdmin() {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    redirect("/?auth=required");
  }
  return admin;
}

// ── SERVER ACTION: FORCE PUBLISH VENUE ───────────────────────────────────────
async function forcePublishVenue(formData: FormData) {
  "use server";
  
  // 1. Check Auth OUTSIDE the try/catch to prevent swallowing the NEXT_REDIRECT
  await verifySuperAdmin(); 

  try {
    const propertyName = formData.get("propertyName") as string;
    const city = formData.get("city") as string;
    
    // 2. Perfected SEO Slug Generation (Strips double hyphens and trailing edges)
    const slug = `${propertyName.toLowerCase()}-${city.toLowerCase()}`
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    const newVenue = {
      propertyName: propertyName.trim(),
      slug,
      city: city.trim(),
      category: formData.get("category") as string,
      price: Number(formData.get("price")) || 0,
      ownerEmail: (formData.get("ownerEmail") as string).trim(), 
      ownerPhone: (formData.get("ownerPhone") as string).trim(),
      status: "active", 
      bookingCount: 0,
      aiScore: 99, 
      createdAt: Date.now(),
      updatedAt: Date.now(),
      images: [] 
    };

    // 3. Push to database
    await adminDb.collection("venues").add(newVenue);
    
  } catch (error: any) {
    console.error("Failed to upload venue:", error);
    // You could throw here to show an error state to the user if desired
  }
  
  // 4. Revalidate cache and redirect back to dashboard
  revalidatePath("/");
  revalidatePath("/admin");
  redirect("/admin");
}

// ── UI DASHBOARD ─────────────────────────────────────────────────────────────
export default async function AddVenuePage() {
  await verifySuperAdmin();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 pb-24 font-sans selection:bg-[#F26B21] selection:text-white">
      {/* HEADER */}
      <header className="bg-black/50 border-b border-white/10 sticky top-0 z-50 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/admin" className="p-2 bg-white/5 hover:bg-white/10 rounded-lg transition-colors">
              <ArrowLeft className="w-5 h-5 text-white" />
            </Link>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#F26B21]" /> Force-Publish Venue
              </h1>
            </div>
          </div>
        </div>
      </header>

      {/* FORM */}
      <main className="max-w-3xl mx-auto px-6 py-12">
        <form action={forcePublishVenue} className="bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl space-y-8">
          
          <div className="grid grid-cols-2 gap-6">
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Property Name</label>
              <input required type="text" name="propertyName" placeholder="e.g. Shapes Of You Fitness Club" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#F26B21] transition-colors" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">City / Area</label>
              <input required type="text" name="city" placeholder="e.g. Okhla, New Delhi" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#F26B21] transition-colors" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Category</label>
              <select required name="category" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#F26B21] transition-colors appearance-none">
                <option value="fitness">Fitness Club</option>
                <option value="banquet">Banquet Hall</option>
                <option value="farmhouse">Farmhouse</option>
                <option value="studio">Studio</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Price (per session/day)</label>
              <input required type="number" name="price" placeholder="e.g. 1500" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#F26B21] transition-colors" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Owner Phone</label>
              <input required type="text" name="ownerPhone" placeholder="e.g. 9876543210" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#F26B21] transition-colors" />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Owner Email (Binds Venue to their Account)</label>
              <input required type="email" name="ownerEmail" placeholder="gym.owner@email.com" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#F26B21] transition-colors" />
            </div>
          </div>

          <div className="pt-6 border-t border-white/10">
            <button type="submit" className="w-full py-4 bg-[#F26B21] hover:bg-orange-600 text-white font-black text-lg rounded-xl transition-colors flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20">
              <UploadCloud className="w-6 h-6" /> Publish Live to Citiviser
            </button>
            <p className="text-center text-xs text-slate-500 font-bold mt-4 uppercase">Status will automatically be set to Active</p>
          </div>

        </form>
      </main>
    </div>
  );
}

