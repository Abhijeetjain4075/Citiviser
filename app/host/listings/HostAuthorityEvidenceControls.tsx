"use client";

import { useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle, FileCheck2, Loader2, ShieldCheck, Upload } from "lucide-react";
import {
  completeVenueAuthorityUpload,
  createVenueAuthorityUpload,
} from "@/app/actions/venue";
import { getSupabaseBrowser } from "@/lib/supabase/client";

type EvidenceStatus = "pending_review" | "approved" | "rejected" | "revoked";

type EvidenceSummary = {
  method: string;
  status: EvidenceStatus;
  fileSize: number;
  createdAt: string | Date;
  reviewedAt: string | Date | null;
};

type Props = {
  venueId: string;
  venueStatus: string;
  verified: boolean;
  evidence: EvidenceSummary[];
  onComplete: () => Promise<void>;
};

const BUCKET = "venue-authority-evidence";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;

const METHODS = [
  ["government_registry", "Government registry"],
  ["official_website", "Official website"],
  ["authorization_document", "Authorization document"],
  ["live_video", "Live video review record"],
  ["phone_confirmed", "Phone confirmation record"],
] as const;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1) return "Unknown size";
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function HostAuthorityEvidenceControls({
  venueId,
  venueStatus,
  verified,
  evidence,
  onComplete,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [method, setMethod] = useState<string>("government_registry");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeEvidence = useMemo(
    () => evidence.find(item => item.status === "pending_review" || item.status === "approved") ?? null,
    [evidence],
  );
  const latestEvidence = useMemo(
    () => [...evidence].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0] ?? null,
    [evidence],
  );

  const canSubmit =
    !verified &&
    (venueStatus === "pending" || venueStatus === "inactive") &&
    !activeEvidence;

  async function submitEvidence() {
    setError(null);
    setMessage(null);

    if (!file) {
      setError("Choose a supporting document first.");
      return;
    }
    if (!(ALLOWED_TYPES as readonly string[]).includes(file.type)) {
      setError("Only PDF, PNG and JPEG evidence files are accepted.");
      return;
    }
    if (file.size < 1 || file.size > MAX_FILE_SIZE) {
      setError("Evidence files must be between 1 byte and 10 MB.");
      return;
    }

    setBusy(true);
    let uploadId: string | null = null;
    try {
      const request = new FormData();
      request.set("venueId", venueId);
      request.set("method", method);
      request.set("contentType", file.type);
      request.set("expectedSize", String(file.size));

      const issued = await createVenueAuthorityUpload(request);
      if (!issued.success || !issued.data) {
        throw new Error(issued.error || "Could not start a private evidence upload.");
      }
      uploadId = issued.data.uploadId;

      const supabase = getSupabaseBrowser();
      if (!supabase) {
        throw new Error("Secure storage is not configured in this browser.");
      }

      const upload = await supabase.storage
        .from(BUCKET)
        .uploadToSignedUrl(
          issued.data.objectPath,
          issued.data.token,
          file,
          { contentType: file.type, cacheControl: "60", upsert: false },
        );

      const finalize = new FormData();
      finalize.set("uploadId", issued.data.uploadId);
      const completed = await completeVenueAuthorityUpload(finalize);

      // The server's private-object read is authoritative. It can safely
      // recover an ambiguous browser upload response if the object was stored.
      if (!completed.success) {
        throw new Error(upload.error
          ? "The private file upload failed and could not be recovered. Create a new upload and retry."
          : completed.error || "The file did not pass server-side validation.");
      }

      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      setMessage("Evidence submitted. Your listing remains unverified until an independent administrator reviews and approves it.");
      await onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evidence upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="Host authority evidence">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-black text-slate-900">
          <ShieldCheck className="h-4 w-4 text-[#0A4D92]" />
          Venue authority review
        </h3>
        <span className={verified
          ? "rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
          : "rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800"}>
          {verified ? "Verified" : "Not verified"}
        </span>
      </div>

      {activeEvidence?.status === "pending_review" && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-amber-800">
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0" />
          Your supporting document has been received and is awaiting an independent administrator review. It does not make the listing verified or bookable.
        </p>
      )}
      {activeEvidence?.status === "approved" && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-emerald-800">
          <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Authority evidence has been approved for this host and venue. Listing publication remains subject to the normal moderation and completeness checks.
        </p>
      )}
      {!activeEvidence && latestEvidence?.status === "rejected" && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          The previous submission was not approved. Review the administrator's feedback or contact support before submitting new evidence.
        </p>
      )}
      {!latestEvidence && (
        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          Submit one supporting document so Citiviser can review whether you are authorised to manage this venue listing.
        </p>
      )}

      {canSubmit ? (
        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-200 pt-4">
          <label className="text-xs font-semibold text-slate-700" htmlFor={`host-authority-method-${venueId}`}>
            Evidence basis
          </label>
          <select
            id={`host-authority-method-${venueId}`}
            value={method}
            onChange={event => setMethod(event.target.value)}
            disabled={busy}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {METHODS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <label className="text-xs font-semibold text-slate-700" htmlFor={`host-authority-file-${venueId}`}>
            Supporting document (PDF / PNG / JPEG, maximum 10 MB)
          </label>
          <input
            id={`host-authority-file-${venueId}`}
            ref={fileRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            disabled={busy}
            onChange={event => setFile(event.target.files?.[0] ?? null)}
            className="block min-h-10 w-full text-xs text-slate-700 file:mr-3 file:min-h-9 file:rounded-lg file:border-0 file:bg-slate-200 file:px-3 file:font-semibold"
          />

          <button
            type="button"
            disabled={busy || !file}
            onClick={() => void submitEvidence()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#0A4D92] px-4 text-sm font-black text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {busy ? "Submitting privately…" : "Submit authority evidence"}
          </button>
          <p className="text-[11px] leading-relaxed text-slate-500">
            Documents are stored in a private bucket. Only authorised reviewers can open them. Submission does not verify the venue, certify its condition, or guarantee availability.
          </p>
        </div>
      ) : !verified && venueStatus !== "pending" && venueStatus !== "inactive" ? (
        <p className="mt-3 text-xs text-slate-600">
          This listing is not currently in an eligible review state. Contact Citiviser support if you believe a submission is required.
        </p>
      ) : null}

      {message && <p role="status" className="mt-3 text-xs font-semibold text-emerald-700">{message}</p>}
      {error && <p role="alert" className="mt-3 text-xs font-semibold text-rose-700">{error}</p>}
      {latestEvidence && <p className="mt-2 text-[11px] text-slate-500">Latest document: {formatBytes(latestEvidence.fileSize)}</p>}
      <div className="sr-only" aria-live="polite">
        {busy ? "Evidence submission in progress" : ""}
      </div>
      <FileCheck2 className="sr-only" aria-hidden="true" />
    </section>
  );
}
