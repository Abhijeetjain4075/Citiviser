"use client";
// app/admin/team/page.tsx — Multi-admin management UI
// Lets an existing admin grant or revoke admin access by email, closing
// the "single hardcoded admin" risk documented in docs/TRD.md §12.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { setAdminClaim, removeAdminClaim, checkAdminStatus } from "@/app/actions/admin";
import { Shield, ShieldCheck, ShieldOff, Loader2, Search, ArrowLeft, AlertTriangle } from "lucide-react";

export default function AdminTeamPage() {
  const router = useRouter();
  const { user, isAdmin, loading: authLoading } = useAuth();

  const [email,       setEmail]       = useState("");
  const [reason,      setReason]      = useState("");
  const [status,      setStatus]      = useState<{ isAdmin: boolean; uid: string } | null>(null);
  const [loading,     setLoading]     = useState(false);
  const [message,     setMessage]     = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleLookup = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setMessage(null);
    setStatus(null);
    try {
      const fd = new FormData();
      fd.append("targetEmail", email.trim());
      const result = await checkAdminStatus(fd);
      if (result.success && result.data) {
        setStatus(result.data);
      } else {
        setMessage({ type: "error", text: result.error || "Lookup failed." });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGrant = async () => {
    if (reason.trim().length < 8) {
      setMessage({ type: "error", text: "Enter a reason of at least 8 characters. It is recorded in the audit log." });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append("targetEmail", email.trim());
      fd.append("reason", reason.trim());
      const result = await setAdminClaim(fd);
      if (result.success) {
        setMessage({
          type: "success",
          text: `Admin access granted to ${email}. They must log out and back in (or wait for their session to refresh) before it takes effect.`,
        });
        setStatus(prev => prev ? { ...prev, isAdmin: true } : null);
      } else {
        setMessage({ type: "error", text: result.error || "Failed to grant access." });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async () => {
    if (reason.trim().length < 8) {
      setMessage({ type: "error", text: "Enter a reason of at least 8 characters. It is recorded in the audit log." });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append("targetEmail", email.trim());
      fd.append("reason", reason.trim());
      const result = await removeAdminClaim(fd);
      if (result.success) {
        setMessage({ type: "success", text: `Admin access revoked for ${email}.` });
        setStatus(prev => prev ? { ...prev, isAdmin: false } : null);
      } else {
        setMessage({ type: "error", text: result.error || "Failed to revoke access." });
      }
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-slate-500" /></div>;
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <Shield className="w-12 h-12 text-slate-300 mb-4" />
        <h1 className="text-xl font-bold text-slate-900 mb-2">Admin access required</h1>
        <p className="text-slate-500 text-sm mb-6">You need admin privileges to manage the admin team.</p>
        <button onClick={() => router.push("/")} className="px-6 py-3 bg-slate-900 text-white rounded-xl font-semibold">Go home</button>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-lg mx-auto">
        <button onClick={() => router.push("/admin")} className="flex items-center gap-2 text-sm text-slate-500 mb-6 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Back to Admin
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <Shield className="w-6 h-6 text-blue-600" />
            <h1 className="text-xl font-bold text-slate-900">Manage Admin Team</h1>
          </div>
          <p className="text-sm text-slate-500 mb-6">
            Grant or revoke admin access by email. Access is granted via Supabase app_metadata roles (mirrored to the users table) — it takes effect the next time the person logs in or their session refreshes, not instantly.
          </p>

          <div className="flex gap-2 mb-4">
            <input
              type="email"
              value={email}
              onChange={e => { setEmail(e.target.value); setStatus(null); setMessage(null); }}
              placeholder="person@example.com"
              className="flex-1 border border-slate-300 rounded-xl px-4 py-3 text-sm outline-none focus:border-blue-500"
              onKeyDown={e => e.key === "Enter" && handleLookup()}
            />
            <button
              onClick={handleLookup}
              disabled={loading || !email.trim()}
              className="px-4 py-3 bg-slate-100 text-slate-700 rounded-xl font-semibold text-sm disabled:opacity-50 flex items-center gap-2"
            >
              <Search className="w-4 h-4" /> Look up
            </button>
          </div>

          <div className="mb-4">
            <label htmlFor="role-change-reason" className="mb-1 block text-xs font-bold text-slate-700">
              Reason for this role change
            </label>
            <textarea
              id="role-change-reason"
              value={reason}
              onChange={e => setReason(e.target.value)}
              required
              minLength={8}
              maxLength={500}
              rows={2}
              placeholder="e.g. Incident 2026-12-23: approved by security review"
              className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
            />
            <p className="mt-1 text-xs text-slate-500">
              Recorded with the actor, target and outcome in the append-only audit log.
            </p>
          </div>

          {status && (
            <div className={`rounded-xl p-4 mb-4 flex items-center justify-between ${status.isAdmin ? "bg-green-50 border border-green-200" : "bg-slate-50 border border-slate-200"}`}>
              <div className="flex items-center gap-2">
                {status.isAdmin ? <ShieldCheck className="w-5 h-5 text-green-600" /> : <ShieldOff className="w-5 h-5 text-slate-500" />}
                <span className="text-sm font-medium text-slate-700">
                  {status.isAdmin ? "Currently an admin" : "Not currently an admin"}
                </span>
              </div>
              {status.isAdmin ? (
                <button onClick={handleRevoke} disabled={loading} className="text-sm font-semibold text-red-600 disabled:opacity-50">
                  Revoke
                </button>
              ) : (
                <button onClick={handleGrant} disabled={loading} className="text-sm font-semibold text-blue-600 disabled:opacity-50">
                  Grant Admin
                </button>
              )}
            </div>
          )}

          {message && (
            <div className={`rounded-xl p-4 text-sm flex items-start gap-2 ${message.type === "success" ? "bg-blue-50 text-blue-800 border border-blue-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
              {message.type === "error" && <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
              <span>{message.text}</span>
            </div>
          )}

          <div className="mt-6 pt-6 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              Note: the account matching the <code className="bg-slate-100 px-1 rounded">ADMIN_EMAIL</code> environment variable always retains admin access as a bootstrap fallback, even if its custom claim is ever removed or lost — see <code className="bg-slate-100 px-1 rounded">lib/auth.ts</code>.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
