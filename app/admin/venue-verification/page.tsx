import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users, venues } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { getVenuePublicationBlockers } from "@/lib/venuePublication";
import VerifyVenueForm from "./VerifyVenueForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Venue Verification Review | Citiviser Admin",
  robots: { index: false, follow: false, nocache: true, noarchive: true },
};

export default async function VenueVerificationPage() {
  try {
    await requireAdmin();
  } catch {
    notFound();
  }

  const db = getDb();
  const pending = await db
    .select()
    .from(venues)
    .where(and(
      eq(venues.status, "pending"),
      eq(venues.verified, false),
      isNull(venues.deletedAt),
    ))
    .orderBy(desc(venues.updatedAt))
    .limit(200);

  const ownerIds = Array.from(new Set(pending.map((venue) => venue.ownerUid).filter((uid): uid is string => Boolean(uid))));
  const owners = ownerIds.length
    ? await db.select({
        id: users.id,
        supabaseUid: users.supabaseUid,
        role: users.role,
        isHost: users.isHost,
        deletedAt: users.deletedAt,
      }).from(users).where(inArray(users.id, ownerIds))
    : [];
  const ownerById = new Map(owners.map((owner) => [owner.id, owner]));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0A4D92]">Citiviser · Privileged review</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900">Venue verification and publication</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
              A listing is published only after its canonical host account, owner-supplied details, explicit price unit, photographs and payment routing are ready, and an administrator records an independent evidence review.
            </p>
          </div>
          <Link href="/admin" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100">
            Back to admin
          </Link>
        </header>

        <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
          <strong>Scope and limitation:</strong> this workflow records a review of host authority evidence and listing details. It is not a physical site inspection, government accreditation, safety certification, payment guarantee or availability guarantee. Enter a case reference that identifies evidence actually reviewed and retained under the applicable process. Do not approve based only on email, phone, property name, UPI ID or the claimant's declaration.
        </section>

        {pending.length === 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <h2 className="text-lg font-black text-slate-900">No pending publication reviews</h2>
            <p className="mt-2 text-sm text-slate-500">New host submissions appear here after the host has claimed or created the listing.</p>
          </section>
        ) : (
          <section className="space-y-5">
            {pending.map((venue) => {
              const owner = venue.ownerUid ? ownerById.get(venue.ownerUid) : undefined;
              const canonicalHost = Boolean(
                owner &&
                !owner.deletedAt &&
                owner.id === venue.ownerUid &&
                owner.supabaseUid === venue.ownerUid &&
                owner.isHost &&
                (owner.role === "host" || owner.role === "admin")
              );
              const blockers = getVenuePublicationBlockers(venue);
              const hasReviewableImage = (venue.images ?? []).some((url) => {
                if (typeof url !== "string") return false;
                try {
                  const parsed = new URL(url);
                  return parsed.protocol === "https:" &&
                    ["res.cloudinary.com", "firebasestorage.googleapis.com", "storage.googleapis.com"].includes(parsed.hostname.toLowerCase()) &&
                    !parsed.username && !parsed.password && !parsed.hash;
                } catch { return false; }
              });
              const allBlockers = [
                ...blockers,
                ...(!canonicalHost ? [{ code: "host-identity", message: "The listing owner does not have a canonical active host profile." }] : []),
                ...(!hasReviewableImage ? [{ code: "property-photo", message: "Add at least one real property photo stored in Cloudinary or Firebase Storage. AI-generated and stock photo URLs are not accepted as property evidence." }] : []),
              ];

              return (
                <article key={venue.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Listing {venue.id}</p>
                      <h2 className="mt-2 text-xl font-black text-slate-900">{venue.propertyName}</h2>
                      <p className="mt-1 text-sm text-slate-500">{[venue.listingType, venue.city, venue.state].filter(Boolean).join(" · ")}</p>
                      <p className="mt-2 text-sm font-semibold text-slate-700">
                        {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(venue.price) || 0)}
                        {" · "}{venue.priceUnit?.replaceAll("_", " ") || "unit missing"}
                      </p>
                    </div>
                    <span className="rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900">
                      Pending · not publicly bookable
                    </span>
                  </div>

                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">Host identity gate</h3>
                      <p className="mt-2 text-sm font-semibold text-slate-800">{canonicalHost ? "Canonical profile matched" : "Identity reconciliation required"}</p>
                      <p className="mt-1 text-xs text-slate-500">Ownership link is checked against Supabase Auth again during the publication transaction.</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">Listing completeness</h3>
                      <p className="mt-2 text-sm font-semibold text-slate-800">{allBlockers.length === 0 ? "All required fields are present" : String(allBlockers.length) + " blocker(s) remain"}</p>
                      {allBlockers.length > 0 && (
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-rose-800">
                          {allBlockers.map((blocker) => <li key={blocker.code}>{blocker.message}</li>)}
                        </ul>
                      )}
                    </div>
                  </div>

                  {allBlockers.length === 0 ? (
                    <VerifyVenueForm venueId={venue.id} />
                  ) : (
                    <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs font-semibold leading-relaxed text-amber-900">
                      Publication is blocked until the host corrects the fields and uploads a property photograph in My Listings. No admin override is available for these requirements.
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )}

        <p className="mt-8 text-xs text-slate-400">
          Showing up to 200 pending listing candidates. All approvals are recorded in moderation logs and the append-only privileged audit trail.
        </p>
      </div>
    </main>
  );
}
