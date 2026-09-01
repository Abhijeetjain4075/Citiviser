"use client";
// components/RejectUTRModal.tsx — reason input + confirm/cancel for UTR rejection.
// Kept colocated with the host ledger; purely presentational (state owned by
// the host bookings page).

import { useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";

interface Props {
  onCancel:   () => void;
  onConfirm:  (reason: string) => void;
  processing: boolean;
}

export default function RejectUTRModal({ onCancel, onConfirm, processing }: Props) {
  const [reason, setReason] = useState("");

  return (
    <>
      <label className="block">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Reason (shared with the guest)</span>
        <textarea
          value={reason}
          onChange={e => setReason(e.target.value.slice(0, 200))}
          rows={2}
          maxLength={200}
          placeholder="e.g. Payment not received in my account"
          className="mt-1.5 w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-red-300 transition-colors resize-none"
        />
      </label>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-3.5 bg-slate-100 text-slate-700 font-black rounded-xl active:scale-95 transition-all text-sm"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onConfirm(reason.trim())}
          disabled={processing}
          className="flex-1 py-3.5 bg-red-500 text-white font-black rounded-xl hover:bg-red-600 active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
        >
          {processing ? <><Loader2 className="w-4 h-4 animate-spin" /> Rejecting…</> : <><ShieldAlert className="w-4 h-4" /> Reject UTR</>}
        </button>
      </div>
    </>
  );
}
