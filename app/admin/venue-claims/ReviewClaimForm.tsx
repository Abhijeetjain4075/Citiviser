"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reviewVenueClaimRequest } from "@/app/actions/venueClaims";

export default function ReviewClaimForm({
  requestId,
  decision,
}: {
  requestId: string;
  decision: "approved" | "rejected";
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
          <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
            <input
              type="checkbox"
              name="evidenceReviewed"
              required
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
            />
            <span>I independently reviewed the supporting authority evidence in the referenced case record and found it sufficient for this ownership decision. I am not relying on email, phone, venue name, or claimant self-attestation alone.</span>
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
          minLength={12}
          maxLength={1200}
          rows={3}
          placeholder={decision === "approved" ? "Summarize what authority evidence was reviewed." : "Explain what was insufficient or inconsistent."}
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
