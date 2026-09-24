"use client";
import { useRouter } from "next/navigation";

/**
 * CITIVISER | B2C GUEST PORTAL & CONTRACT LEDGER (OMNI-MATRIX EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION:
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useRealtimeBookings } from "@/hooks/useRealtime";
import type { Booking } from "@/types";
import { formatINR, formatDate } from "@/lib/utils";
import LoginModal from "@/components/LoginModal";
import Link from "next/link";

// 1. SEO & 7. VSO: All visual assets and icons imported safely for strict TS compilation
import { 
  Calendar, MapPin, CreditCard, Clock, CheckCircle2, 
  XCircle, AlertCircle, ChevronRight, Search, Phone, 
  ShieldCheck, ArrowLeft, Receipt 
} from "lucide-react";

// 4. VEO & 15. TECHNICAL SEO: RankEngine imports for Voice and Schema injection
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

// 2. AEO (Answer Engine Optimization): Clear, deterministic dictionaries mapping statuses
const STATUS_STYLES: Record<string, string> = {
  utr_submitted: "bg-amber-50 text-amber-700 border-amber-200",
  confirmed:     "bg-green-50 text-green-700 border-green-200",
  completed:     "bg-slate-50 text-slate-700 border-slate-200",
  cancelled:     "bg-red-50 text-red-700 border-red-200",
  refunded:      "bg-purple-50 text-purple-700 border-purple-200",
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  utr_submitted: <Clock className="w-4 h-4" />,
  confirmed:     <CheckCircle2 className="w-4 h-4" />,
  completed:     <CheckCircle2 className="w-4 h-4" />,
  cancelled:     <XCircle className="w-4 h-4" />,
  refunded:      <Receipt className="w-4 h-4" />,
};

const STATUS_LABELS: Record<string, string> = {
  utr_submitted: "Verification Pending",
  confirmed:     "Booking Confirmed",
  completed:     "Event Completed",
  cancelled:     "Cancelled",
  refunded:      "Refund Issued",
};

export default function GuestBookingsPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/guest");
  }, [router]);
  // 10. SSO (State Sync Optimization): Realtime data hooks handling server-state on the client
  const { user, loading: authLoading } = useAuth();
  const { bookings, loading } = useRealtimeBookings(user?.uid ?? null, "guest");
  
  const [showLogin, setShowLogin] = useState(false);
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Booking | null>(null);

  const needsLogin = !authLoading && !user;
  const filtered = filter === "all" ? bookings : bookings.filter(b => b.status === filter);

  // 14. GHO (Green Hosting Optimization): Early return to prevent heavy DOM rendering for unauthenticated users
  if (needsLogin) return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-[80vh] flex flex-col items-center justify-center bg-slate-50/50 px-4">
        {/* 5. EEAT: High-trust authentication wall */}
        <div className="text-center max-w-md mx-auto p-8 md:p-10 bg-white rounded-[2rem] shadow-xl border border-slate-100">
          <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
            <ShieldCheck className="w-10 h-10 text-[#0A4D92]" />
          </div>
          <h2 className="font-display font-black text-2xl md:text-3xl text-slate-900 mb-3 tracking-tight">Access Your Itinerary</h2>
          <p className="text-slate-500 font-medium mb-8 leading-relaxed">Sign in to view your upcoming events, verify UPI payments, and access host contact details.</p>
          {/* 11. CRO & 4. VEO: High-conversion, voice-optimized CTA */}
          <button 
            onClick={() => setShowLogin(true)} 
            className="w-full py-4 bg-[#0A4D92] text-white font-black text-lg rounded-xl hover:-translate-y-1 shadow-[0_10px_20px_rgba(10,77,146,0.2)] hover:shadow-[0_15px_30px_rgba(10,77,146,0.3)] transition-all"
            {...generateVoiceProps("Sign In", "Access Guest Itinerary")}
          >
            Authenticate Securely
          </button>
        </div>
      </div>
    </>
  );

  return (
    // 15. TECHNICAL SEO: Semantic main wrapper for the primary content
    <main className="min-h-screen bg-slate-50/50 pb-20">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {/* 3. GEO & 15. TECHNICAL SEO: Native JSON-LD Injection for user profile/collection page */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(generateGodLevelSchema("WebPage"))
        }}
      />

      {/* ── CONTRACT INSPECTOR MODAL ── */}
      {selected && (
        <div 
          className="fixed inset-0 z-50 bg-[#0b1120]/80 backdrop-blur-md flex items-center justify-center p-4 md:p-6"
          onClick={e => { if (e.target === e.currentTarget) setSelected(null); }}
          aria-modal="true"
        >
          <div className="bg-white rounded-[2rem] w-full max-w-lg shadow-2xl animate-fade-up overflow-hidden border border-slate-200 max-h-[90vh] overflow-y-auto">
            
            <div className="sticky top-0 z-10 p-5 md:p-6 border-b border-slate-100 flex items-center justify-between bg-white/90 backdrop-blur-xl">
              <div>
                <h3 className="font-display font-black text-xl text-slate-900 tracking-tight">Contract Details</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Ref: {selected.id.slice(0, 10)}</p>
              </div>
              <button 
                onClick={() => setSelected(null)} 
                className="w-10 h-10 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center font-bold text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-all shadow-sm"
                aria-label="Close details"
              >
                ✕
              </button>
            </div>

            <div className="p-6 md:p-8 space-y-8">
              
              {/* 5. EEAT: Clear Status Communication */}
              <div className={`flex flex-col items-center justify-center p-6 rounded-[1.5rem] border text-center ${STATUS_STYLES[selected.status]}`}>
                <div className="w-12 h-12 rounded-full bg-white/50 flex items-center justify-center mb-3 shadow-sm">
                  {STATUS_ICONS[selected.status]}
                </div>
                <span className="font-black text-lg tracking-tight mb-1">{STATUS_LABELS[selected.status] ?? selected.status}</span>
                {selected.status === "utr_submitted" && (
                  <p className="text-xs font-semibold opacity-80 max-w-xs mx-auto">The host is currently verifying your UTR with their bank. Check back shortly.</p>
                )}
              </div>

              {/* 6. Local SEO & Logistics */}
              <div className="space-y-5">
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest border-b border-slate-100 pb-2">Logistics</h4>
                <div className="bg-slate-50 rounded-[1.5rem] p-5 border border-slate-100 space-y-4">
                  <div className="flex items-start gap-4">
                    <MapPin className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Venue</span>
                      <span className="font-black text-slate-900 text-sm">{selected.venueName}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-4">
                    <Calendar className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Date & Time</span>
                      <span className="font-bold text-slate-900 text-sm">{selected.eventDate} <span className="text-slate-400 mx-1">|</span> {selected.timeSlot}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Financials Ledger */}
              <div className="space-y-5">
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest border-b border-slate-100 pb-2">Financial Summary</h4>
                <div className="bg-[#0b1120] text-white rounded-[1.5rem] p-6 shadow-xl">
                  <div className="space-y-3 mb-5">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400 font-medium">Total Contract Value</span>
                      <span className="font-bold">{formatINR(selected.totalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400 font-medium">Advance Paid (20%)</span>
                      <span className="font-bold text-green-400">{formatINR(selected.advanceAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm border-t border-slate-700/50 pt-3">
                      <span className="font-bold text-white">Balance Due at Venue</span>
                      <span className="font-black text-amber-400 text-lg tracking-tight">{formatINR(selected.balanceAmount)}</span>
                    </div>
                  </div>

                  <div className="bg-slate-800/50 rounded-xl p-3 flex justify-between items-center border border-slate-700">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Your UTR Code</span>
                    <span className="font-mono font-black text-white text-xs tracking-wider">{selected.utr || "N/A"}</span>
                  </div>
                </div>
              </div>

              {/* 13. CRO: Secondary Conversion Loop (Host Contact) */}
              {selected.status === "confirmed" && (
                <div className="p-5 bg-blue-50 border border-blue-100 rounded-[1.5rem]">
                  <h4 className="font-black text-sm text-[#0A4D92] mb-2 flex items-center gap-2"><Phone className="w-4 h-4" /> Need assistance?</h4>
                  <p className="text-xs font-medium text-blue-800/80 mb-4 leading-relaxed">Your booking is confirmed. You can now coordinate directly with the host regarding decor, catering, and entry logistics.</p>
                  <a 
                    href={`tel:${selected.hostPhone || ''}`}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-white border border-blue-200 text-[#0A4D92] font-black text-sm rounded-xl shadow-sm hover:shadow-md transition-all"
                  >
                    Contact Host Support
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── MAIN DASHBOARD HEADER ── */}
      <header className="bg-gradient-to-br from-[#0b1120] to-[#1e293b] py-12 md:py-16 relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[url('/noise.png')] opacity-[0.03] mix-blend-overlay"></div>
        <div className="container px-5 mx-auto max-w-5xl relative z-10">
          <Link href="/" className="inline-flex items-center gap-2 text-slate-400 hover:text-white text-xs font-bold uppercase tracking-widest transition-colors mb-6 bg-white/5 w-fit px-3 py-1.5 rounded-lg backdrop-blur-sm border border-white/10">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Search
          </Link>
          <h1 className="font-display font-black text-3xl md:text-5xl text-white tracking-tight mb-3">My Itinerary</h1>
          <p className="text-slate-400 text-sm md:text-base max-w-xl font-medium leading-relaxed">
            Track your verified venue reservations, monitor payment statuses, and manage your upcoming events in one secure location.
          </p>
        </div>
      </header>

      <section className="container px-5 mx-auto max-w-5xl py-10">
        
        {/* 8. ASO & 9. MO: Filter Tabs (Mobile Optimized Touch Targets) */}
        <nav className="flex flex-wrap gap-2 mb-8 border-b border-slate-200 pb-6" aria-label="Filter your bookings">
          {[
            ["all",          "All Bookings"],
            ["utr_submitted","Verification Pending"],
            ["confirmed",    "Confirmed Events"],
            ["completed",    "Past Events"],
          ].map(([val, label]) => (
            <button 
              key={val} 
              onClick={() => setFilter(val)}
              className={`px-5 py-2.5 rounded-xl text-[11px] md:text-xs font-black uppercase tracking-wider transition-all shadow-sm ${filter === val ? "bg-[#0A4D92] text-white shadow-[#0A4D92]/20 border border-[#0A4D92]" : "bg-white border border-slate-200 text-slate-500 hover:border-[#0A4D92] hover:text-[#0A4D92]"}`}
              {...generateVoiceProps("Filter", `Filter by ${label}`)}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* 12. Programmatic SEO & Data Rendering Loop */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white rounded-[1.5rem] border border-slate-100 p-6 shadow-sm">
                <div className="flex justify-between mb-4">
                  <div className="animate-pulse bg-slate-100 h-6 w-1/3 rounded-md" />
                  <div className="animate-pulse bg-slate-100 h-6 w-24 rounded-full" />
                </div>
                <div className="space-y-3">
                  <div className="animate-pulse bg-slate-100 h-4 w-3/4 rounded" />
                  <div className="animate-pulse bg-slate-100 h-4 w-1/2 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-24 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 px-6 max-w-2xl mx-auto shadow-sm">
            <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner border border-slate-100">
              <Search className="w-8 h-8 text-slate-300" />
            </div>
            <h3 className="font-display font-black text-2xl text-slate-900 mb-3 tracking-tight">Your Itinerary is Empty</h3>
            <p className="text-slate-500 font-medium mb-8 leading-relaxed max-w-sm mx-auto">
              {filter === "all" ? "You haven't made any bookings yet. Discover zero-commission venues and start planning!" : `No events found under the '${filter}' category.`}
            </p>
            {/* 11. CRO: Primary Call to Action for empty states */}
            <Link 
              href="/venues" 
              className="inline-flex items-center justify-center px-8 py-4 bg-[#0A4D92] text-white font-black text-base rounded-xl hover:-translate-y-1 shadow-lg hover:shadow-[#0A4D92]/30 transition-all gap-2"
              {...generateVoiceProps("Explore", "Explore Verified Venues")}
            >
              Explore Verified Venues <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filtered.map(b => (
              <article 
                key={b.id}
                className="bg-white rounded-[1.5rem] border border-slate-200 p-6 hover:shadow-xl hover:border-blue/30 transition-all cursor-pointer group flex flex-col relative overflow-hidden"
                onClick={() => setSelected(b)}
                {...generateVoiceProps("View Booking", `View booking details for ${b.venueName}`)}
              >
                {/* Visual Status Indicator Bar */}
                <div className={`absolute top-0 left-0 right-0 h-1.5 ${STATUS_STYLES[b.status].split(' ')[0]}`} />

                <div className="flex items-start justify-between mb-5 pt-2">
                  <div className="pr-4">
                    <h3 className="font-black text-lg text-slate-900 tracking-tight group-hover:text-[#0A4D92] transition-colors line-clamp-1">{b.venueName}</h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1 flex items-center gap-1"><MapPin className="w-3 h-3" /> Location Confirmed</p>
                  </div>
                  <span className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg border shrink-0 ${STATUS_STYLES[b.status]}`}>
                    {STATUS_ICONS[b.status]} <span className="hidden sm:inline">{STATUS_LABELS[b.status] ?? b.status}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-6 bg-slate-50 rounded-xl p-4 border border-slate-100">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Event Date</p>
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-slate-400" /> {b.eventDate}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total Value</p>
                    <p className="text-sm font-black text-slate-900 flex items-center gap-1.5"><CreditCard className="w-3.5 h-3.5 text-slate-400" /> {formatINR(b.totalAmount)}</p>
                  </div>
                </div>

                <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between">
                  {b.status === "utr_submitted" ? (
                    <span className="text-xs font-bold text-amber-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Awaiting Host Verification</span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">Tap to view contract</span>
                  )}
                  <div className="w-8 h-8 rounded-full bg-slate-50 group-hover:bg-[#0A4D92] flex items-center justify-center transition-colors">
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-white transition-colors" />
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
          }
                

