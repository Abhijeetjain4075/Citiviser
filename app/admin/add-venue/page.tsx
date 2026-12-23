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

import { authorizeAdmin } from "@/lib/adminAuthorization";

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
// Read-only render guard. The publish action itself is high-risk and is
// authorized again inside adminCreateVenue (audit + MFA policy).
async function verifySuperAdmin() {
  let authorization: Awaited<ReturnType<typeof authorizeAdmin>> | null = null;
  try {
    authorization = await authorizeAdmin({ risk: "read" });
  } catch {
    redirect("/?auth=required");
  }
  if (!authorization) redirect("/?auth=required");
  return authorization.caller;
}

// ── SERVER ACTION: FORCE PUBLISH VENUE (Postgres) ────────────────────────────
async function forcePublishVenue(formData: FormData) {
  "use server";
  
  // 1. Check Auth OUTSIDE the try/catch to prevent swallowing the NEXT_REDIRECT
  await verifySuperAdmin(); 

  // 2. Push to Postgres via the admin-gated action (validates inputs,
  //    generates a collision-safe slug, publishes directly)
  const { adminCreateVenue } = await import("@/app/actions/admin");
  const result = await adminCreateVenue(formData);
  if (!result.success) {
    console.error("Failed to create venue:", result.error);
  }
  
  // 3. Revalidate cache and redirect back to dashboard
  revalidatePath("/");
  revalidatePath("/admin");
  redirect("/admin");
}

// ── UI DASHBOARD ─────────────────────────────────────────────────────────────
export default async function AddVenuePage() {
  await verifySuperAdmin();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-300 pb-24 font-sans selection:bg-[#c2410c] selection:text-white">
      {/* HEADER */}
      <header className="bg-black/50 border-b border-white/10 sticky top-0 z-nav backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/admin" className="p-2 bg-white/5 hover:bg-white/10 rounded-lg transition-colors">
              <ArrowLeft className="w-5 h-5 text-white" />
            </Link>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#c2410c]" /> Force-Publish Venue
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
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Property Name</label>
              <input required type="text" name="propertyName" placeholder="e.g. Shapes Of You Fitness Club" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#c2410c] transition-colors" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">City / Area</label>
              <input required type="text" name="city" placeholder="e.g. Okhla, New Delhi" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#c2410c] transition-colors" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Category</label>
              <select required name="category" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#c2410c] transition-colors appearance-none">
                <option value="Banquet Hall">Banquet Hall</option>
                <option value="Farmhouse">Farmhouse</option>
                <option value="Resort">Resort</option>
                <option value="Conference Room">Conference Room</option>
                <option value="Marriage Garden">Marriage Garden</option>
                <option value="Homestay">Homestay</option>
                <option value="Rooftop">Rooftop</option>
                <option value="Lawn">Lawn</option>
                <option value="Hotel">Hotel</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Price (per session/day)</label>
              <input required type="number" name="price" placeholder="e.g. 1500" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#c2410c] transition-colors" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Owner Phone</label>
              <input required type="text" name="ownerPhone" placeholder="e.g. 9876543210" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#c2410c] transition-colors" />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Owner Email (Binds Venue to their Account)</label>
              <input required type="email" name="ownerEmail" placeholder="gym.owner@email.com" className="w-full bg-black border border-white/10 rounded-lg p-3 text-white font-bold outline-none focus:border-[#c2410c] transition-colors" />
            </div>
          </div>

          <div className="pt-6 border-t border-white/10">
            <button type="submit" className="w-full py-4 bg-[#c2410c] hover:bg-orange-600 text-white font-black text-lg rounded-xl transition-colors flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20">
              <UploadCloud className="w-6 h-6" /> Publish Live to Citiviser
            </button>
            <p className="text-center text-xs text-slate-500 font-bold mt-4 uppercase">Status will automatically be set to Active</p>
          </div>

        </form>
      </main>
    </div>
  );
}

