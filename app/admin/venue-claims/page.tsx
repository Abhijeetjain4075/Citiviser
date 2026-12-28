import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { authorizeAdmin } from "@/lib/adminAuthorization";
import { buildClaimRequestEmailMap } from "@/lib/venueClaimAudit";
import { requiresDualReview } from "@/lib/verification";
import { getDb } from "@/db/client";
import { auditLog, moderationLogs, users, venues } from "@/db/schema";
import ReviewClaimForm from "./ReviewClaimForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Venue Claim Reviews | Citiviser Admin",
  robots: { index: false, follow: false, nocache: true, noarchive: true },
};

type ClaimRequestScores = {
  authorityRelationship?: string;
  schemaVersion?: number;
};

export default async function VenueClaimReviewsPage() {
  try {
    await authorizeAdmin({ risk: "read" });
  } catch {
    notFound();
  }

  const db = getDb();
  const requestRows = await db
    .select()
    .from(moderationLogs)
    .where(eq(moderationLogs.type, "venue_claim_request"))
    .orderBy(desc(moderationLogs.createdAt))
    .limit(500);

  const requestIds = requestRows.map((row) => row.id);
  const claimantIds = Array.from(new Set(requestRows.map((row) => row.authorUid).filter((id): id is string => Boolean(id))));
  const venueIds = Array.from(new Set(requestRows.map((row) => row.docId)));

  const [reviewRows, venueRows, claimantRows, claimAuditRows] = await Promise.all([
    requestIds.length
      ? db.select({ requestId: moderationLogs.docId })
          .from(moderationLogs)
          .where(and(
            eq(moderationLogs.type, "venue_claim_review"),
            inArray(moderationLogs.docId, requestIds),
          ))
      : Promise.resolve([]),
    venueIds.length
      ? db.select({
          id: venues.id,
          propertyName: venues.propertyName,
          city: venues.city,
          state: venues.state,
          status: venues.status,
          ownerUid: venues.ownerUid,
          ownerEmail: venues.ownerEmail,
          ownerPhone: venues.ownerPhone,
          hostUpiId: venues.hostUpiId,
          deletedAt: venues.deletedAt,
        }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    claimantIds.length
      ? db.select({
          id: users.id,
          supabaseUid: users.supabaseUid,
          name: users.name,
          deletedAt: users.deletedAt,
        }).from(users).where(inArray(users.id, claimantIds))
      : Promise.resolve([]),
    requestIds.length
      ? db.select({
          actorUid: auditLog.actorUid,
          actorEmail: auditLog.actorEmail,
          targetId: auditLog.targetId,
          metadata: auditLog.metadata,
        }).from(auditLog).where(and(
          eq(auditLog.action, "venue.claim.requested"),
          eq(auditLog.targetType, "venue"),
          inArray(sql`${auditLog.metadata}->>'requestId'`, requestIds),
        ))
      : Promise.resolve([]),
  ]);

  const reviewedRequestIds = new Set(reviewRows.map((row) => row.requestId));
  const pendingRequests = requestRows.filter((request) =>
    request.decision === "submitted" && !reviewedRequestIds.has(request.id)
  );
  const venueById = new Map(venueRows.map((venue) => [venue.id, venue]));
  const claimantById = new Map(claimantRows.map((claimant) => [claimant.id, claimant]));
  const claimEmailByRequest = buildClaimRequestEmailMap(
    requestRows.map((request) => ({
      id: request.id,
      venueId: request.docId,
      claimantUid: request.authorUid,
    })),
    claimAuditRows,
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0A4D92]">Citiviser · Privileged review</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900">Venue claim requests</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              Verify the claimant’s authority independently before approving. An approved claim transfers ownership to the claimant but keeps the listing unpublished in pending review.
            </p>
          </div>
          <Link href="/admin" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100">
            Back to admin
          </Link>
        </header>

        <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
          <strong>Approval control:</strong> choose the ownership evidence type, enter an internal case reference that identifies the proof you actually reviewed, and declare any conflict of interest. This form does not upload documents. Do not approve based only on an email address, venue name, phone number, self-attestation, or knowledge of a listing ID. Claim approval is not physical inspection, government accreditation, payment verification, or publication approval.
        </section>

        {pendingRequests.length === 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <h2 className="text-lg font-black text-slate-900">No pending claim requests</h2>
            <p className="mt-2 text-sm text-slate-500">New requests will appear here after a verified host submits one.</p>
          </section>
        ) : (
          <section className="space-y-5">
            {pendingRequests.map((request) => {
              const venue = venueById.get(request.docId);
              const claimant = request.authorUid ? claimantById.get(request.authorUid) : undefined;
              const auditedRequestEmail = claimEmailByRequest.get(request.id) || null;
              const claimantEmail = auditedRequestEmail;
              const canonicalClaimantProfile = Boolean(
                claimant && !claimant.deletedAt && claimant.supabaseUid === claimant.id
              );
              const scores = (request.scores ?? {}) as ClaimRequestScores;
              const relationshipLabels: Record<string, string> = {
                owner: "Legal property owner",
              };
              const stillClaimable = Boolean(
                venue && !venue.ownerUid && !venue.deletedAt &&
                ["published", "unclaimed"].includes(venue.status) &&
                scores.authorityRelationship === "owner"
              );
              const dualReviewRequired = Boolean(
                venue && requiresDualReview({
                  legacyContactPresent: Boolean(venue.ownerEmail || venue.ownerPhone || venue.hostUpiId),
                })
              );

              return (
                <article key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-micro font-black uppercase tracking-widest text-slate-500">Request {request.id}</p>
                      <h2 className="mt-2 text-xl font-black text-slate-900">{venue?.propertyName ?? "Listing no longer available"}</h2>
                      <p className="mt-1 text-sm text-slate-500">{[venue?.city, venue?.state].filter(Boolean).join(", ") || "Location unavailable"}</p>
                      <p className="mt-3 text-xs text-slate-500">Submitted {request.createdAt.toISOString()}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
                      <p className="text-micro font-black uppercase tracking-widest text-slate-500">Claim state</p>
                      <p className="mt-1 font-bold text-slate-800">{stillClaimable ? "Ownerless · awaiting evidence review" : "Not currently claimable"}</p>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-micro font-black uppercase tracking-widest text-slate-500">Claimant</p>
                      <p className="mt-1 text-sm font-bold text-slate-900">{claimant?.name || "Name not provided"}</p>
                      <p className="text-sm text-slate-600">{claimantEmail || "Email unavailable"}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {canonicalClaimantProfile && auditedRequestEmail
                          ? "Request email is taken from the audit record; current Supabase Auth verification is rechecked at approval."
                          : "Canonical account or audited request email needs manual reconciliation."}
                      </p>
                    </div>
                    <div>
                      <p className="text-micro font-black uppercase tracking-widest text-slate-500">Claimant declaration</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">{relationshipLabels[scores.authorityRelationship ?? ""] ?? "Not specified"}</p>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">The claimant declared that they can provide independent evidence of authority. This is a self-declaration, not independent verification.</p>
                    </div>
                  </div>

                  <div className="mt-6 grid gap-5 lg:grid-cols-2">
                    <div className="rounded-xl border border-emerald-200 p-4">
                      <h3 className="text-sm font-black text-emerald-900">Approve after evidence review</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Approval assigns this listing to the claimant, clears legacy host contact and payout values, revokes old ownership and listing labels, and sets the listing to pending publication review.
                      </p>
                      {dualReviewRequired && (
                        <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                          This listing still carries legacy host email, phone or UPI details. Two different administrators must approve the transfer.
                        </p>
                      )}
                      {stillClaimable && canonicalClaimantProfile && auditedRequestEmail ? (
                        <ReviewClaimForm
                          requestId={request.id}
                          decision="approved"
                          dualReviewRequired={dualReviewRequired}
                        />
                      ) : (
                        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                          Approval is disabled because only a legal property owner may receive owner-level access through this workflow, or the claimant/listing needs manual reconciliation.
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-rose-200 p-4">
                      <h3 className="text-sm font-black text-rose-900">Decline request</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Give a clear reason. Rejection does not change listing ownership or publication state.
                      </p>
                      <ReviewClaimForm requestId={request.id} decision="rejected" />
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <p className="mt-8 text-xs text-slate-500">
          Showing up to 500 most recent request events. All decisions are recorded as separate moderation events and privileged audit actions.
        </p>
      </div>
    </main>
  );
}
