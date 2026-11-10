"use client";

import { useState } from "react";
import { verifyAndPublishVenue } from "@/app/actions/venue";

export default function VerifyVenueForm({ venueId }: { venueId: string }) {
  const [evidenceReference, setEvidenceReference] = useState("");
  const [reason, setReason] = useState("Reviewed the host's authority evidence and the listing details against the referenced case.");
  const [evidenceReviewed, setEvidenceReviewed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const data = new FormData();
      data.set("venueId", venueId);
      data.set("evidenceReference", evidenceReference);
      data.set("reason", reason);
      if (evidenceReviewed) data.set("evidenceReviewed", "on");
      const result = await verifyAndPublishVenue(data);
      if (!result.success) throw new Error(result.error ?? "The venue could not be published.");
      setSuccess("Verification review recorded. The listing is published and its current host owner is linked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The venue review failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#0A4D92] focus:ring-2 focus:ring-blue-100";
  const labelClass = "mb-1 block text-xs font-bold text-slate-700";

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
      <label className="block">
        <span className={labelClass}>Internal evidence / case reference</span>
        <input
          required
          minLength={6}
          maxLength={160}
          pattern="[A-Za-z0-9][A-Za-z0-9._:/-]{5,159}"
          value={evidenceReference}
          onChange={(e) => setEvidenceReference(e.target.value)}
          className={inputClass}
          placeholder="CASE-OWNERSHIP-2026-001"
        />
      </label>
      <label className="block">
        <span className={labelClass}>Review decision and scope</span>
        <textarea
          required
          minLength={12}
          maxLength={1200}
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="flex items-start gap-2 text-xs leading-relaxed text-slate-700">
        <input
          type="checkbox"
          checked={evidenceReviewed}
          onChange={(e) => setEvidenceReviewed(e.target.checked)}
          required
          className="mt-0.5"
        />
        I independently reviewed the referenced ownership/authority evidence and the current listing details. The reference identifies evidence actually reviewed; it is not a self-attestation or substitute for retaining the source record.
      </label>
      {error && <p role="alert" className="rounded-lg bg-rose-100 p-2 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-100 p-2 text-sm text-emerald-900">{success}</p>}
      <button
        type="submit"
        disabled={submitting || !evidenceReviewed || evidenceReference.trim().length < 6}
        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? "Recording review…" : "Approve evidence and publish"}
      </button>
    </form>
  );
}
