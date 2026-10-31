"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "@/components/Toast";
import { Loader2, RefreshCw, Send, MapPin, Calendar, Users, ShieldAlert, CheckCircle, Lock } from "lucide-react";

export default function AdminLeadsDashboard() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const router = useRouter();

  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [vendorPhones, setVendorPhones] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");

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

  const fetchLeads = async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch("/api/admin/leads", { credentials: "include" });
      if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
      const data = await res.json();
      setLeads(data.leads ?? []);
    } catch (error: unknown) {
      console.error("Secure fetch failed", error);
      setLoadError("Could not load leads. Check connection and retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthorized) fetchLeads();
  }, [isAuthorized]);

  const handlePhoneChange = (leadId: string, phone: string) => {
    setVendorPhones(prev => ({ ...prev, [leadId]: phone.replace(/\D/g, "") }));
  };

  const triggerWhatsAppPitch = async (lead: any) => {
    const phone = vendorPhones[lead.id] ?? "";
    if (!/^[6-9]\d{9}$/.test(phone)) {
      toast.error("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    // Open a blank tab synchronously within the click gesture. Opening
    // WhatsApp after the awaited API call was popup-blocked in many browsers.
    const whatsappWindow = window.open("about:blank", "_blank");
    if (!whatsappWindow) {
      toast.error("Allow pop-ups for Citiviser to open the WhatsApp handoff.");
      return;
    }

    const magicLink = `${window.location.origin}/host/quote/${lead.id}`;
    const message =
`Hi, a guest has submitted an inquiry for your venue (${lead.venueName ?? "your venue"}) for ${lead.eventDate} for ${lead.guestCount} guests.

This inquiry does not reserve the date or confirm a booking. Please review the request and submit your quote only if the venue is available.

View the requirements and submit your price quote here:
${magicLink}

– Citiviser Venue Management`;

    const whatsappUrl = `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`;

    setProcessingId(lead.id);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id, status: "pinged" }),
      });
      if (!res.ok) {
        whatsappWindow.close();
        toast.error("Could not record the outreach handoff. Please retry.");
        return;
      }
      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, status: "pinged" } : l));
      // Prevent the opened destination from retaining a reference to this tab.
      whatsappWindow.opener = null;
      whatsappWindow.location.href = whatsappUrl;
    } catch (error: unknown) {
      whatsappWindow.close();
      console.error("Failed to initiate host WhatsApp handoff:", error);
      toast.error("Could not initiate the WhatsApp handoff. Please retry.");
    } finally {
      setProcessingId(null);
    }
  };

  const archiveLegacyLeadForClaim = async (lead: any) => {
    if (lead.status !== "new" || lead.venueClaimable !== true) return;

    const confirmed = window.confirm(
      "Confirm that this guest inquiry has been reviewed and no response, reservation, or follow-up remains due. This archives the inquiry so the ownerless legacy listing can enter a host-claim review. It does not contact the guest or transfer guest details. Continue?",
    );
    if (!confirmed) return;

    setProcessingId(lead.id);
    try {
      const response = await fetch("/api/admin/leads", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: lead.id,
          status: "archived",
          reason: "legacy_ownerless_claim_reconciliation",
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.error === "string" ? body.error : "The legacy inquiry could not be resolved.");
      }

      setLeads(prev => prev.map(item =>
        item.id === lead.id ? { ...item, status: "archived", venueClaimable: false } : item,
      ));
      toast.success("Legacy inquiry archived with an audit record. The venue may now be eligible for a host claim.");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Could not archive the legacy inquiry.");
    } finally {
      setProcessingId(null);
    }
  };

  const getStatusBadge = (status: string) => {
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
    <div className="min-h-screen bg-slate-900 py-8 px-4 font-sans text-slate-100">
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

                {lead.status === "new" && lead.venueClaimable === true && (
                  <div className="pt-4 border-t border-slate-700">
                    <p className="text-xs leading-relaxed text-amber-200">
                      This inquiry belongs to an ownerless legacy listing. Do not route guest details to a claimant. Archive only after confirming the inquiry has been fully resolved.
                    </p>
                    <button
                      type="button"
                      onClick={() => void archiveLegacyLeadForClaim(lead)}
                      disabled={processingId === lead.id}
                      className="mt-3 min-h-10 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 text-xs font-black text-amber-100 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
                    >
                      {processingId === lead.id ? "Resolving…" : "Archive after manual review"}
                    </button>
                  </div>
                )}

                {lead.status === "new" && lead.venueClaimable !== true && (
                  <div className="pt-4 border-t border-slate-700">
                    <label className="text-[10px] text-slate-400 font-black uppercase tracking-widest block mb-2">
                      Vendor WhatsApp Target
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        placeholder="10-Digit Mobile"
                        value={vendorPhones[lead.id] || ""}
                        onChange={(e) => handlePhoneChange(lead.id, e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-600 rounded-xl px-4 text-sm font-bold text-white placeholder-slate-500 outline-none focus:border-blue-500 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => triggerWhatsAppPitch(lead)}
                        disabled={processingId === lead.id}
                        className="bg-green-600 hover:bg-green-500 text-white px-5 rounded-xl font-black shadow-lg shadow-green-900/20 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center"
                      >
                        {processingId === lead.id ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
