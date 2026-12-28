"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  recordVerificationDecision,
  resolveVenueTrustCase,
  revealEvidenceReference,
  suspendVenueForTrust,
} from "@/app/actions/venueTrust";
import {
  VERIFICATION_FACT_KEYS,
  VERIFICATION_FACTS,
  isApprovableFact,
} from "@/lib/verification";

type VenueOption = { id: string; propertyName: string; status: string };

function Feedback({ error, message }: { error: string; message: string }) {
  return (
    <>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs font-semibold text-rose-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{message}</p>}
    </>
  );
}

export function RecordDecisionForm({ venues }: { venues: VenueOption[] }) {
  const router = useRouter();
  const [fact, setFact] = useState("ownership_authority");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const definition = VERIFICATION_FACTS[fact as keyof typeof VERIFICATION_FACTS];
  const approvable = isApprovableFact(fact as (typeof VERIFICATION_FACT_KEYS)[number]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await recordVerificationDecision(new FormData(event.currentTarget));
      if (!result.success) {
        setError(result.error ?? "The decision could not be saved.");
        return;
      }
      setMessage("Decision recorded. Internal evidence stayed in the case system.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold text-slate-700">
          Listing
          <select name="venueId" required defaultValue="" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="" disabled>Choose a listing</option>
            {venues.map((venue) => (
              <option key={venue.id} value={venue.id}>{venue.propertyName} · {venue.status}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-700">
          Fact
          <select
            name="fact"
            required
            value={fact}
            onChange={(event) => setFact(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {VERIFICATION_FACT_KEYS.map((key) => (
              <option key={key} value={key}>{key.replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
        {definition.question} {definition.reviewerNote}
        {!approvable && <strong className="mt-1 block text-rose-800">This fact cannot be approved by an administrator.</strong>}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold text-slate-700">
          Decision
          <select name="decision" required defaultValue="approved" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="revoked">Revoked</option>
          </select>
        </label>
        <label className="text-xs font-bold text-slate-700">
          Evidence type
          <select name="evidenceType" defaultValue="" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">None</option>
            {definition.evidenceBasis.map((option) => (
              <option key={option} value={option}>{option.replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-xs font-bold text-slate-700">
        Internal evidence / case reference
        <input name="caseReference" maxLength={160} placeholder="CASE-2026-0001" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" />
        <span className="mt-1 block text-micro font-normal text-slate-500">Do not paste a document, ID number, bank detail or link.</span>
      </label>
      <label className="block text-xs font-bold text-slate-700">
        Reviewer rationale (20 characters or more)
        <textarea name="reason" required minLength={20} maxLength={1200} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" />
      </label>
      <label className="flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950">
        <input type="checkbox" name="evidenceReviewed" className="mt-0.5 h-4 w-4" />
        <span>I reviewed the evidence myself. Email, phone, declaration, listing ID and AI output are not proof.</span>
      </label>
      <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
        <input type="checkbox" name="conflictDeclared" className="mt-0.5 h-4 w-4" />
        <span>I have no ownership, employment, family or financial conflict on this listing.</span>
      </label>
      <label className="block text-xs font-bold text-slate-700">
        Second administrator user ID (required when legacy host contact is present)
        <input name="secondReviewerUid" maxLength={128} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" />
      </label>
      <Feedback error={error} message={message} />
      <button type="submit" disabled={pending} className="min-h-11 rounded-lg bg-emerald-700 px-4 text-sm font-black text-white disabled:opacity-50">
        {pending ? "Saving…" : "Record decision"}
      </button>
    </form>
  );
}

export function SuspendForm({ venues }: { venues: VenueOption[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await suspendVenueForTrust(new FormData(event.currentTarget));
      if (!result.success) {
        setError(result.error ?? "The listing could not be suspended.");
        return;
      }
      setMessage("Listing suspended. Verification records and audit rows are preserved.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block text-xs font-bold text-slate-700">
        Listing
        <select name="venueId" required defaultValue="" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <option value="" disabled>Choose a listing</option>
          {venues.map((venue) => (
            <option key={venue.id} value={venue.id}>{venue.propertyName} · {venue.status}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-bold text-slate-700">
        Suspicion summary (20 characters or more)
        <textarea name="reason" required minLength={20} maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" />
      </label>
      <label className="block text-xs font-bold text-slate-700">
        Case reference (optional)
        <input name="caseReference" maxLength={160} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" />
      </label>
      <Feedback error={error} message={message} />
      <button type="submit" disabled={pending} className="min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-black text-white disabled:opacity-50">
        {pending ? "Suspending…" : "Suspend listing"}
      </button>
    </form>
  );
}

export function ResolveCaseForm({ caseId }: { caseId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await resolveVenueTrustCase(new FormData(event.currentTarget));
      if (!result.success) {
        setError(result.error ?? "The case could not be resolved.");
        return;
      }
      setMessage("Case closed.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-2">
      <input type="hidden" name="caseId" value={caseId} />
      <div className="flex flex-wrap gap-2">
        <select name="outcome" required defaultValue="upheld" className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs">
          <option value="upheld">Upheld</option>
          <option value="rejected">Rejected</option>
        </select>
        <input name="reason" required minLength={20} maxLength={1200} placeholder="Resolution reason (20+ characters)" className="min-h-9 flex-1 rounded-lg border border-slate-300 px-2 text-xs" />
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-700">
        <input type="checkbox" name="reinstate" className="h-4 w-4" />
        Reinstate listing to pending review (labels stay revoked)
      </label>
      <Feedback error={error} message={message} />
      <button type="submit" disabled={pending} className="min-h-9 rounded-lg bg-slate-800 px-3 text-xs font-black text-white disabled:opacity-50">
        {pending ? "Saving…" : "Close case"}
      </button>
    </form>
  );
}

export function RevealEvidenceButton({ recordId }: { recordId: string }) {
  const [pending, setPending] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  async function reveal() {
    setPending(true);
    setError("");
    const result = await revealEvidenceReference(recordId);
    if (result.success && result.data) setValue(result.data.caseReference);
    else setError(result.error ?? "The reference is hidden.");
    setPending(false);
  }

  if (value) return <span className="font-mono text-xs">{value}</span>;
  return (
    <span>
      <button type="button" onClick={reveal} disabled={pending} className="text-xs font-bold text-indigo-700 underline disabled:opacity-50">
        {pending ? "Loading…" : "Reveal (audited)"}
      </button>
      {error && <span className="ml-1 text-micro text-rose-700">{error}</span>}
    </span>
  );
}
