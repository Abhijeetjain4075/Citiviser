"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  completeVenueAuthorityUpload,
  createVenueAuthorityUpload,
  getVenueAuthorityEvidenceDownloadUrl,
  reviewVenueAuthorityEvidenceAsAdmin,
  revokeVenueVerificationAsAdmin,
} from "@/app/actions/venue";
import { getSupabaseBrowser } from "@/lib/supabase/client";

type EvidenceStatus = "pending_review" | "approved" | "rejected" | "revoked";

type EvidenceItem = {
  id: string;
  method: string;
  status: EvidenceStatus;
  fileSize: number;
  createdAt: string | Date;
  reviewedAt: string | Date | null;
  createdBy: string;
};

type Props = {
  venueId: string;
  currentAdminUid: string;
  ownerUid: string | null;
  venueStatus: string;
  verified: boolean;
  evidence: EvidenceItem[];
};

const BUCKET = "venue-authority-evidence";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;

const METHODS = [
  ["government_registry", "Government registry"],
  ["official_website", "Official website"],
  ["authorization_document", "Authorization document"],
  ["live_video", "Live video review"],
  ["phone_confirmed", "Phone confirmed"],
] as const;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AdminAuthorityEvidenceControls({
  venueId,
  currentAdminUid,
  ownerUid,
  venueStatus,
  verified,
  evidence,
}: Props) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [method, setMethod] = useState<string>("government_registry");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeEvidence = useMemo(
    () => evidence.find(item => item.status === "pending_review" || item.status === "approved") ?? null,
    [evidence],
  );

  const canUpload =
    Boolean(ownerUid) &&
    !verified &&
    (venueStatus === "pending" || venueStatus === "inactive") &&
    !activeEvidence;

  async function uploadEvidence() {
    setError(null);
    setMessage(null);
    if (!file) {
      setError("Choose a PDF, PNG or JPEG evidence file first.");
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
    try {
      const request = new FormData();
      request.set("venueId", venueId);
      request.set("method", method);
      request.set("contentType", file.type);
      request.set("expectedSize", String(file.size));

      const issued = await createVenueAuthorityUpload(request);
      if (!issued.success || !issued.data) {
        throw new Error(issued.error || "Could not issue a private evidence upload.");
      }

      const supabase = getSupabaseBrowser();
      if (!supabase) {
        throw new Error("Citiviser storage is not configured in this browser. The upload was not completed.");
      }

      const upload = await supabase.storage
        .from(BUCKET)
        .uploadToSignedUrl(
          issued.data.objectPath,
          issued.data.token,
          file,
          { contentType: file.type, cacheControl: "60", upsert: false },
        );
      if (upload.error) {
        throw new Error("Private evidence upload failed. Create a new upload token and retry.");
      }

      const finalization = new FormData();
      finalization.set("uploadId", issued.data.uploadId);
      const completed = await completeVenueAuthorityUpload(finalization);
      if (!completed.success) {
        throw new Error(completed.error || "The uploaded file did not pass server-side validation.");
      }

      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setMessage("Evidence uploaded and queued for administrator review. It has not verified the venue.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evidence upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function openEvidence(evidenceId: string) {
    setError(null);
    setMessage(null);
    // Open synchronously during the user gesture; otherwise mobile browsers
    // may block a popup after the signed-URL action resolves asynchronously.
    const reviewWindow = window.open("about:blank", "_blank");
    if (!reviewWindow) {
      setError("The browser blocked the evidence tab. Allow popups for Citiviser and retry.");
      return;
    }
    reviewWindow.opener = null;
    setBusy(true);
    try {
      const result = await getVenueAuthorityEvidenceDownloadUrl(evidenceId);
      if (!result.success || !result.data?.url) {
        throw new Error(result.error || "Could not create a private review link.");
      }
      reviewWindow.location.replace(result.data.url);
      setMessage("The private evidence link expires in two minutes.");
    } catch (err) {
      reviewWindow.close();
      setError(err instanceof Error ? err.message : "Could not open evidence.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewEvidence(evidenceId: string, decision: "approve" | "reject") {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.set("evidenceId", evidenceId);
      form.set("decision", decision);
      const result = await reviewVenueAuthorityEvidenceAsAdmin(form);
      if (!result.success) throw new Error(result.error || "Evidence review was not saved.");
      setMessage(decision === "approve"
        ? "Authority evidence approved. The venue is now verified for publication review."
        : "Authority evidence rejected. The venue remains unverified.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evidence review failed.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeAuthority() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.set("venueId", venueId);
      form.set("reason", "manual_recheck");
      const result = await revokeVenueVerificationAsAdmin(form);
      if (!result.success) throw new Error(result.error || "Authority revocation failed.");
      setMessage("Authority review revoked; the venue is unverified and no longer published.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authority revocation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-black uppercase tracking-wide text-slate-700">
          Host authority evidence
        </span>
        <span className={verified
          ? "rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-800"
          : "rounded-full bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-800"}>
          {verified ? "Reviewed" : "Not reviewed"}
        </span>
      </div>

      {evidence.length > 0 ? (
        <ul className="space-y-2">
          {evidence.map(item => (
            <li key={item.id} className="rounded-lg border border-slate-200 bg-white p-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  {METHODS.find(([value]) => value === item.method)?.[1] ?? item.method}
                  {" · "}{formatBytes(item.fileSize)}
                </span>
                <span className="font-bold text-slate-600">{item.status.replace("_", " ")}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || item.status === "revoked"}
                  onClick={() => void openEvidence(item.id)}
                  className="min-h-8 rounded-md border border-slate-300 px-3 text-xs font-bold text-slate-700 disabled:opacity-50"
                >
                  Download evidence
                </button>
                {item.status === "pending_review" && item.createdBy !== currentAdminUid && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reviewEvidence(item.id, "approve")}
                      className="min-h-8 rounded-md bg-emerald-700 px-3 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Approve evidence
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reviewEvidence(item.id, "reject")}
                      className="min-h-8 rounded-md bg-rose-700 px-3 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Reject evidence
                    </button>
                  </>
                )}
                {item.status === "pending_review" && item.createdBy === currentAdminUid && (
                  <p className="mt-2 text-[11px] font-semibold text-amber-700">
                    Independent review required: the administrator who uploaded this evidence cannot approve or reject their own submission.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-600">No authority evidence has been submitted for this venue.</p>
      )}

      {canUpload && (
        <div className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-3">
          <label className="text-xs font-semibold text-slate-700" htmlFor={`authority-method-${venueId}`}>
            Evidence basis
          </label>
          <select
            id={`authority-method-${venueId}`}
            value={method}
            onChange={event => setMethod(event.target.value)}
            disabled={busy}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label className="text-xs font-semibold text-slate-700" htmlFor={`authority-file-${venueId}`}>
            Restricted supporting document (PDF / PNG / JPEG, maximum 10 MB)
          </label>
          <input
            id={`authority-file-${venueId}`}
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            disabled={busy}
            onChange={event => setFile(event.target.files?.[0] ?? null)}
            className="block min-h-10 w-full text-xs text-slate-700 file:mr-3 file:min-h-9 file:rounded-lg file:border-0 file:bg-slate-200 file:px-3 file:font-semibold"
          />
          <button
            type="button"
            disabled={busy || !file}
            onClick={() => void uploadEvidence()}
            className="min-h-10 rounded-lg bg-[#0A4D92] px-4 text-sm font-black text-white disabled:opacity-50"
          >
            {busy ? "Processing…" : "Upload private evidence"}
          </button>
          <p className="text-[11px] leading-relaxed text-slate-500">
            Uploading only queues evidence. The venue remains unverified until an administrator opens the file and explicitly approves it.
          </p>
        </div>
      )}

      {verified && activeEvidence?.status === "approved" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void revokeAuthority()}
          className="min-h-9 rounded-lg border border-rose-300 px-3 text-xs font-bold text-rose-700 disabled:opacity-50"
        >
          Revoke authority review
        </button>
      )}

      {message && <p role="status" className="text-xs font-semibold text-emerald-700">{message}</p>}
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
    </div>
  );
}
