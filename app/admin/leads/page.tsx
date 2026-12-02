"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "@/components/Toast";
import { Loader2, RefreshCw, Send, Calendar, Users, ShieldAlert, CheckCircle, Lock } from "lucide-react";

/** Subset of a lead row the dashboard renders (payload of /api/admin/leads). */
type AdminLead = {
  id: string;
  venueName?: string | null;
  eventDate?: string | null;
  guestCount?: number | null;
  status?: string;
};

export default function AdminLeadsDashboard() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const router = useRouter();

  const [leads, setLeads] = useState<AdminLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [vendorPhones, setVendorPhones] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [pendingPingId, setPendingPingId] = useState<string | null>(null);
  const [pendingWhatsAppUrl, setPendingWhatsAppUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user || !isAdmin) {
      setIsAuthorized(false);
      setLoading(false);
      router.replace("/");
      return;
    }
    setIsAuthorized(true);
  }, [user, isAdmin, authLoading, router]);

  const fetchLeads = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch("/api/admin/leads", { credentials: "include" });
      if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
      const data = await res.json();
      setLeads(data.leads ?? []);
      setNextCursor(typeof data.nextCursor === "string" ? data.nextCursor : null);
      setLoadMoreError("");
    } catch (error: unknown) {
      console.error("Secure fetch failed", error);
      setLoadError("Could not load leads. Check connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    if (isAuthorized) fetchLeads();
  }, [isAuthorized, fetchLeads]);

  const fetchOlderLeads = async () => {
    if (!isAuthorized || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError("");
    try {
      const res = await fetch(`/api/admin/leads?cursor=${encodeURIComponent(nextCursor)}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
      const data = await res.json();
      const incoming: AdminLead[] = Array.isArray(data.leads) ? (data.leads as AdminLead[]) : [];
      setLeads((current) => {
        const knownIds = new Set(current.map((lead) => lead.id));
        return [...current, ...incoming.filter((lead) => !knownIds.has(lead.id))];
      });
      setNextCursor(typeof data.nextCursor === "string" ? data.nextCursor : null);
    } catch (error: unknown) {
      console.error("Older lead page failed", error instanceof Error ? error.name : "UnknownError");
      setLoadMoreError("Could not load older leads. Retry to continue the queue.");
    } finally {
      setLoadingMore(false);
    }
  };

  const handlePhoneChange = (leadId: string, phone: string) => {
    setVendorPhones(prev => ({ ...prev, [leadId]: phone.replace(/\D/g, "") }));
    // A draft must be regenerated when its destination number changes.
    if (pendingPingId === leadId) {
      setPendingPingId(null);
      setPendingWhatsAppUrl(null);
    }
  };

  const triggerWhatsAppPitch = (lead: AdminLead) => {
    const phone = vendorPhones[lead.id] ?? "";
    if (!/^[6-9]\d{9}$/.test(phone)) {
      toast.error("Enter a valid 10-digit Indian mobile number.");
      return;
    }

    const magicLink = `${window.location.origin}/host/quote/${lead.id}`;
    const message =
`Hi, a guest is requesting booking details for your venue (${lead.venueName ?? "your venue"}) for ${lead.eventDate} for ${lead.guestCount} guests.

We are holding this request for a short time.

You can view the exact requirements and submit your price quote directly here:
${magicLink}

– Citiviser Venue Management`;

    const whatsappUrl = `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`;
    setPendingPingId(lead.id);
    setPendingWhatsAppUrl(whatsappUrl);
    toast.success("WhatsApp draft prepared. Open it, send the message, then confirm below.");
  };

  const confirmWhatsAppSent = async (lead: AdminLead) => {
    if (pendingPingId !== lead.id || !pendingWhatsAppUrl) {
      toast.error("Prepare and open the WhatsApp draft before confirming.");
      return;
    }

    setProcessingId(lead.id);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: lead.id,
          status: "pinged",
          confirmedSent: true,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(typeof body.error === "string" ? body.error : "Lead status could not be updated.");
        return;
      }

      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, status: "pinged" } : l));
      setPendingPingId(null);
      setPendingWhatsAppUrl(null);
      toast.success("Lead marked as pinged. The admin action has been audited.");
    } catch (error: unknown) {
      console.error("Failed to confirm WhatsApp outreach:", error instanceof Error ? error.name : "UnknownError");
      toast.error("Lead status could not be updated. Retry the confirmation.");
    } finally {
      setProcessingId(null);
    }
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case "new": return <span className="px-3 py-1 bg-red-100 text-red-700 text-[10px] font-black uppercase tracking-widest rounded-full animate-pulse">Action Required</span>;
      case "pinged": return <span className="px-3 py-1 bg-amber-100 text-amber-700 text-[10px] font-black uppercase tracking-widest rounded-full">Awaiting Quote</span>;
      case "quoted": return <span className="px-3 py-1 bg-blue-100 text-blue-700 text-[10px] font-black uppercase tracking-widest rounded-full">Quote Sent</span>;
      case "pending_utr": return <span className="px-3 py-1 bg-amber-100 text-amber-700 text-[10px] font-black uppercase tracking-widest rounded-full">Awaiting host check</span>;
      case "accepted": return <span className="px-3 py-1 bg-blue-100 text-blue-700 text-[10px] font-black uppercase tracking-widest rounded-full">Quote accepted</span>;
      case "confirmed": return <span className="px-3 py-1 bg-green-100 text-green-700 text-[10px] font-black uppercase tracking-widest rounded-full flex items-center gap-1"><CheckCircle className="w-3 h-3" /> Booking confirmed</span>;
      default: return <span className="px-3 py-1 bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-widest rounded-full">{status}</span>;
    }
  };

  if (authLoading || (!isAuthorized && loading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <Loader2 className="w-10 h-10 text-slate-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 text-slate-500 font-sans">
        <Lock className="w-12 h-12 mb-4 opacity-50" />
        <p className="text-sm font-bold uppercase tracking-widest">Restricted Sector</p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-900 py-8 px-4 font-sans text-slate-100">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-blue-500" /> Lead Triage
            </h1>
            <p className="text-xs text-slate-400 mt-1 font-bold uppercase tracking-widest">Postgres-backed. Realtime-ready.</p>
          </div>
          <button
            onClick={fetchLeads}
            disabled={loading}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Sync
          </button>
        </div>

        <div className="space-y-4">
          {loadError && !loading ? (
            <div className="text-center py-12 bg-red-950/40 rounded-2xl border border-red-800" role="alert">
              <p className="text-red-300 font-bold">{loadError}</p>
              <button onClick={fetchLeads} className="mt-4 px-5 py-2.5 bg-red-600 text-white text-sm font-bold rounded-xl">Retry</button>
            </div>
          ) : leads.length === 0 && !loading ? (
            <div className="text-center py-12 bg-slate-800 rounded-2xl border border-slate-700">
              <p className="text-slate-400 font-bold">No active leads in the pipeline.</p>
            </div>
          ) : (
            leads.map((lead) => (
              <div key={lead.id} className="bg-slate-800 rounded-2xl border border-slate-700 p-5 shadow-xl relative overflow-hidden">
                {lead.status === "new" && <div className="absolute top-0 left-0 w-1 h-full bg-red-500" />}

                <div className="flex justify-between items-start mb-4">
                  <div className="min-w-0 pr-4">
                    <h2 className="text-lg font-black text-white truncate">{lead.venueName ?? "Venue"}</h2>
                    <p className="text-xs text-slate-400 font-medium mt-1">Lead ID: <span className="font-mono text-slate-300">{lead.id.split("_")[2]?.toUpperCase() ?? lead.id}</span></p>
                  </div>
                  <div className="flex-shrink-0">{getStatusBadge(lead.status)}</div>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-5 bg-slate-900 rounded-xl p-3 border border-slate-700/50">
                  <div className="space-y-1">
                    <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest flex items-center gap-1"><Calendar className="w-3 h-3" /> Event Date</p>
                    <p className="text-sm font-bold text-slate-200">{lead.eventDate}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest flex items-center gap-1"><Users className="w-3 h-3" /> Guests</p>
                    <p className="text-sm font-bold text-slate-200">{lead.guestCount}</p>
                  </div>
                </div>

                {lead.status === "new" && (
                  <div className="pt-4 border-t border-slate-700">
                    <label className="text-[10px] text-slate-400 font-black uppercase tracking-widest block mb-2">
                      Vendor WhatsApp Target
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        placeholder="10-Digit Mobile"
                        value={vendorPhones[lead.id] || ""}
                        onChange={(e) => handlePhoneChange(lead.id, e.target.value)}
                        className="min-h-11 flex-1 bg-slate-900 border border-slate-600 rounded-xl px-4 text-sm font-bold text-white placeholder-slate-500 outline-none focus:border-blue-500 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => triggerWhatsAppPitch(lead)}
                        disabled={processingId === lead.id}
                        className="inline-flex min-h-11 items-center justify-center gap-2 bg-green-600 hover:bg-green-500 text-white px-5 rounded-xl font-black shadow-lg shadow-green-900/20 transition-all active:scale-95 disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" /> Prepare WhatsApp
                      </button>
                    </div>
                    {pendingPingId === lead.id && pendingWhatsAppUrl && (
                      <div className="mt-3 rounded-xl border border-green-800 bg-green-950/40 p-3">
                        <a
                          href={pendingWhatsAppUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-green-700 px-4 text-xs font-black text-white hover:bg-green-600"
                        >
                          Open WhatsApp draft
                        </a>
                        <p className="mt-2 text-xs leading-relaxed text-slate-300">
                          The lead remains “new” until you send the message and confirm below.
                        </p>
                        <button
                          type="button"
                          onClick={() => confirmWhatsAppSent(lead)}
                          disabled={processingId === lead.id}
                          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0A4D92] px-4 text-xs font-black text-white hover:bg-[#0b5aa8] disabled:opacity-50"
                        >
                          {processingId === lead.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                          I sent the WhatsApp message — mark pinged
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {loadMoreError && (
          <div className="mt-4 rounded-xl border border-red-800 bg-red-950/40 p-4 text-sm text-red-300" role="alert">
            <p>{loadMoreError}</p>
            <button
              type="button"
              onClick={fetchOlderLeads}
              disabled={loadingMore}
              className="mt-3 rounded-lg bg-red-700 px-4 py-2 text-xs font-black text-white disabled:opacity-50"
            >
              Retry loading older leads
            </button>
          </div>
        )}

        {nextCursor && (
          <div className="mt-6 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={fetchOlderLeads}
              disabled={loadingMore}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-700 px-6 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-slate-600 disabled:opacity-50"
            >
              {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Load older leads
            </button>
            <p className="text-[11px] text-slate-400">Older records are loaded in stable pages of 100.</p>
          </div>
        )}
      </div>
    </main>
  );
}
