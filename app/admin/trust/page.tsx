import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { authorizeAdmin } from "@/lib/adminAuthorization";
import {
  listTrustCases,
  listVenueOptions,
  listVerificationRecords,
} from "@/db/repo/venueVerification";
import {
  CITIVISER_DOES_NOT_VERIFY,
  OWNERSHIP_DUAL_REVIEW_RULE,
  VERIFICATION_FACT_KEYS,
  VERIFICATION_FACTS,
} from "@/lib/verification";
import { RecordDecisionForm, ResolveCaseForm, RevealEvidenceButton, SuspendForm } from "./TrustForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Trust review | Citiviser Admin",
  robots: { index: false, follow: false, nocache: true, noarchive: true },
};

function formatDate(value: Date | null): string {
  if (!value) return "—";
  return value.toISOString().slice(0, 10);
}

export default async function TrustReviewPage() {
  try {
    await authorizeAdmin({ risk: "read" });
  } catch {
    notFound();
  }

  const [records, cases, venues] = await Promise.all([
    listVerificationRecords(100),
    listTrustCases(100),
    listVenueOptions(100),
  ]);

  const venueOptions = venues.map((venue) => ({
    id: venue.id,
    propertyName: venue.propertyName,
    status: venue.status,
  }));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0A4D92]">Citiviser · Privileged review</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900">Trust and verification review</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
              Each fact below is separate. A verified email is not ownership proof. A host declaration is not independent proof.
              An AI score is not evidence. Citiviser never verifies payments.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/venue-claims" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100">
              Claim reviews
            </Link>
            <Link href="/admin" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100">
              Back to admin
            </Link>
          </div>
        </header>

        <section className="mb-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-950">
          <strong>Evidence rule:</strong> keep the evidence document in the restricted case system. Record only its type and an internal
          case reference here. References are revealed through an audited button and are cleared after 365 days. {OWNERSHIP_DUAL_REVIEW_RULE}
        </section>

        <section className="mb-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="px-4 pt-4 text-left text-sm font-black text-slate-900">Verification taxonomy</caption>
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Fact</th>
                <th className="px-4 py-3">Question</th>
                <th className="px-4 py-3">Reviewer</th>
                <th className="px-4 py-3">Recheck</th>
                <th className="px-4 py-3">Public wording when approved</th>
              </tr>
            </thead>
            <tbody>
              {VERIFICATION_FACT_KEYS.map((key) => {
                const fact = VERIFICATION_FACTS[key];
                return (
                  <tr key={key} className="border-t border-slate-100 align-top">
                    <td className="px-4 py-3 font-bold text-slate-900">{key.replaceAll("_", " ")}</td>
                    <td className="px-4 py-3 text-slate-600">{fact.question}</td>
                    <td className="px-4 py-3 text-slate-600">{fact.reviewerRole.replaceAll("_", " ")}</td>
                    <td className="px-4 py-3 text-slate-600">{fact.recheckDays ? `${fact.recheckDays} days` : "never"}</td>
                    <td className="px-4 py-3 text-slate-600">{fact.publicLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <div className="mb-8 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-900">Record a fact decision</h2>
            <p className="mt-1 mb-4 text-xs leading-relaxed text-slate-600">
              Approval changes a public label only. It does not publish the listing and does not verify the other facts.
            </p>
            <RecordDecisionForm venues={venueOptions} />
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-900">Suspend a listing</h2>
            <p className="mt-1 mb-4 text-xs leading-relaxed text-slate-600">
              Suspension hides the listing and revokes the public badge. Verification records, moderation events and audit rows stay.
            </p>
            <SuspendForm venues={venueOptions} />
            <div className="mt-5 rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
              <p className="font-black text-slate-800">Citiviser does not verify</p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                {CITIVISER_DOES_NOT_VERIFY.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          </section>
        </div>

        <section className="mb-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[900px] text-sm">
            <caption className="px-4 pt-4 text-left text-sm font-black text-slate-900">Recent decisions (internal)</caption>
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Listing</th>
                <th className="px-4 py-3">Fact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Evidence</th>
                <th className="px-4 py-3">Case reference</th>
                <th className="px-4 py-3">Reviewer</th>
                <th className="px-4 py-3">Reviewed</th>
                <th className="px-4 py-3">Recheck</th>
              </tr>
            </thead>
            <tbody>
              {records.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-6 text-slate-500">No verification decisions recorded yet.</td></tr>
              ) : records.map((record) => (
                <tr key={record.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3 font-semibold text-slate-900">{record.venueName}</td>
                  <td className="px-4 py-3 text-slate-600">{record.fact.replaceAll("_", " ")}</td>
                  <td className="px-4 py-3 text-slate-600">{record.status}</td>
                  <td className="px-4 py-3 text-slate-600">{record.evidenceType?.replaceAll("_", " ") ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {record.evidencePurgedAt
                      ? `Purged ${formatDate(record.evidencePurgedAt)}`
                      : record.hasCaseReference
                        ? <RevealEvidenceButton recordId={record.id} />
                        : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{record.reviewerEmail ?? record.reviewerUid ?? "—"}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(record.reviewedAt)}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(record.recheckAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <caption className="px-4 pt-4 text-left text-sm font-black text-slate-900">Appeals, disputes and suspensions</caption>
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Listing</th>
                <th className="px-4 py-3">Kind</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Opened</th>
                <th className="px-4 py-3">Decision</th>
              </tr>
            </thead>
            <tbody>
              {cases.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-slate-500">No trust cases open.</td></tr>
              ) : cases.map((trustCase) => (
                <tr key={trustCase.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3 font-semibold text-slate-900">{trustCase.venueName}</td>
                  <td className="px-4 py-3 text-slate-600">{trustCase.kind}</td>
                  <td className="px-4 py-3 text-slate-600">{trustCase.status}</td>
                  <td className="px-4 py-3 text-slate-600">{trustCase.summary}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(trustCase.openedAt)}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {trustCase.resolvedAt
                      ? <span>{trustCase.status} · {formatDate(trustCase.resolvedAt)}</span>
                      : <ResolveCaseForm caseId={trustCase.id} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <p className="mt-8 text-xs text-slate-500">
          Showing up to 100 recent records. Internal notes and evidence are never rendered on public pages, SEO metadata or AI answers.
        </p>
      </div>
    </main>
  );
}
