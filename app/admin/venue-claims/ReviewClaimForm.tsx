"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reviewVenueClaimRequest } from "@/app/actions/venueClaims";
import { VERIFICATION_FACTS } from "@/lib/verification";

const OWNERSHIP_EVIDENCE_OPTIONS = VERIFICATION_FACTS.ownership_authority.evidenceBasis;

export default function ReviewClaimForm({
  requestId,
  decision,
  dualReviewRequired = false,
}: {
  requestId: string;
  decision: "approved" | "rejected";
  dualReviewRequired?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setError("");
    try {
      const formData = new FormData(event.currentTarget);
      const result = await reviewVenueClaimRequest(formData);
      if (!result.success) {
        setError(result.error ?? "The review could not be completed.");
        return;
      }
      setMessage(decision === "approved" ? "Claim approved. Listing remains pending publication review." : "Claim request declined.");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The review could not be completed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="decision" value={decision} />
      {decision === "approved" && (
        <>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700" htmlFor={`evidence-type-${requestId}`}>
              Ownership evidence type reviewed
            </label>
            <select
              id={`evidence-type-${requestId}`}
              name="evidenceType"
              required
              defaultValue=""
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="" disabled>Choose the evidence type</option>
              {OWNERSHIP_EVIDENCE_OPTIONS.map((option) => (
                <option key={option} value={option}>{option.replaceAll("_", " ")}</option>
              ))}
            </select>
            <p className="mt-1 text-micro leading-relaxed text-slate-500">
              No document is uploaded here. Keep the document in the restricted case system and record only its reference.
            </p>
          </div>
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
            <input
              type="checkbox"
              name="evidenceReviewed"
              required
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
            />
            <span>I independently reviewed the supporting authority evidence in the referenced case record and found it sufficient for this ownership decision. I am not relying on email, phone, venue name, claimant self-attestation or an AI score.</span>
          </label>
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
            <input
              type="checkbox"
              name="conflictDeclared"
              required
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
            />
            <span>I declare no ownership, employment, family or financial conflict of interest on this listing or claimant.</span>
          </label>
          <div>
          <label className="mb-1 block text-xs font-bold text-slate-700" htmlFor={`evidence-${requestId}`}>
            Internal evidence / case reference
          </label>
          <input
            id={`evidence-${requestId}`}
            name="evidenceReference"
            required
            minLength={6}
            maxLength={160}
            placeholder="e.g. verified case reference"
            className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700" htmlFor={`second-reviewer-${requestId}`}>
              Second administrator user ID {dualReviewRequired ? "(required)" : "(optional)"}
            </label>
            <input
              id={`second-reviewer-${requestId}`}
              name="secondReviewerUid"
              required={dualReviewRequired}
              maxLength={128}
              placeholder="Second administrator user ID"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
            <p className="mt-1 text-micro leading-relaxed text-slate-500">
              Required for a listing that still carries legacy host email, phone or UPI details. The second reviewer must be a different active administrator.
            </p>
          </div>
        </>
      )}
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700" htmlFor={`reason-${requestId}-${decision}`}>
          {decision === "approved" ? "Review notes" : "Reason for declining"}
        </label>
        <textarea
          id={`reason-${requestId}-${decision}`}
          name="reason"
          required
          minLength={decision === "approved" ? 20 : 12}
          maxLength={1200}
          rows={3}
          placeholder={decision === "approved" ? "Say what you reviewed and why it is sufficient." : "Explain what was insufficient or inconsistent."}
          className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-100"
        />
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs font-semibold text-rose-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{message}</p>}
      <button
        type="submit"
        disabled={pending}
        className={`inline-flex min-h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-black text-white disabled:opacity-50 ${decision === "approved" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-rose-700 hover:bg-rose-800"}`}
      >
        {pending ? "Saving decision…" : decision === "approved" ? "Approve claim" : "Decline claim"}
      </button>
    </form>
  );
}
