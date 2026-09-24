"use client";
// ARCHITECTURE: Strict Silo RBAC, Client-Side Interceptors, Auth Wall
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import { AlertCircle } from "lucide-react";

type Tab = "guest" | "host" | "investor";

const TABS: { id: Tab; label: string; emoji: string }[] = [
  { id: "guest",    label: "I'm booking a venue",    emoji: "🎉" },
  { id: "host",     label: "I own a venue",          emoji: "🏛️" },
  { id: "investor", label: "I'm an investor",        emoji: "📈" },
];

const GUEST_STEPS = [
  { n: "01", title: "Search your city", body: "Type your city or browse by category. Every listing shows real pricing upfront. No 'call for quote' ever." },
  { n: "02", title: "Pick your date & book", body: "Select your event date and guest count. Your slot is locked instantly — no waiting for 'confirmation'." },
  { n: "03", title: "Pay 20% via UPI", body: "Send just 20% advance via GPay, PhonePe, or Paytm. Enter your 12-character alphanumeric UTR. That's it — booking confirmed." },
  { n: "04", title: "Pay the rest at the venue", body: "The remaining 80% is paid directly to the host on your event day. Citiviser never holds your money. Zero commission." },
];

const HOST_BENEFITS = [
  { icon: "₹0", title: "Zero commission. Forever.", body: "We never take a cut from your earnings. Every rupee a guest pays you goes directly to your UPI." },
  { icon: "📱", title: "Your venue on every phone", body: "Getting listed takes 5 minutes. Families searching will find your venue. AI writes your description." },
  { icon: "✅", title: "AI-Verified badge", body: "Our AI reviews your listing and awards a verified badge. It's the difference between a booking and a skip." },
  { icon: "📊", title: "Dedicated Partner Portal", body: "See all booking requests, confirm UTR payments, and track your calendar from one highly secure, siloed dashboard." },
];

const INVESTOR_POINTS = [
  { title: "The market nobody is serving", body: "Competitors focus on 8 metro cities. Citiviser is built for Tier-2 and Tier-3, where 63% of India's event demand originates." },
  { title: "AI-governed marketplace", body: "Every venue goes through AI moderation. Every booking uses atomic Postgres transactions with row-level locks. This is strict infrastructure." },
  { title: "UPI-native = 0 payment fee", body: "The platform operates via P2P UTR verification — no payment gateway fee. Gross margin on processing is mathematically sealed." },
  { title: "Lean architecture", body: "Built mobile-first, deployed on Vercel, stored on Supabase Postgres, AI on Groq. The lean architecture is the ultimate moat." },
];

export default function AboutClient() {
  const router = useRouter();
  const { user, role: authRole, loading: authLoading } = useAuth();
  
  const [active, setActive] = useState<Tab>("guest");
  const [showLogin, setShowLogin] = useState(false);
  const [role, setRole] = useState<"guest" | "host" | null>(null);
  const [siloError, setSiloError] = useState("");

  // 🌟 STRICT SILO: Role comes straight from the verified auth context
  // (Supabase claims / ADMIN_EMAIL). The legacy per-user Firestore read is
  // gone — one identity source, zero extra network round-trips.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setRole(null);
      return;
    }
    setRole(authRole === "host" || authRole === "admin" ? "host" : "guest");
  }, [user, authLoading, authRole]);

  // 🌟 CLICK INTERCEPTORS
  const handleGuestAction = (e: React.MouseEvent) => {
    e.preventDefault();
    setSiloError("");
    if (role === "host") {
      setSiloError("You are logged in as a Partner. Please use a separate Guest account to book venues.");
      return;
    }
    router.push("/venues");
  };

  const handleHostAction = (e: React.MouseEvent) => {
    e.preventDefault();
    setSiloError("");
    if (!user) {
      setShowLogin(true); // Pop the High-Intent Auth Wall
      return;
    }
    if (role === "guest") {
      setSiloError("You are logged in as a Guest. Please log out and create a Partner account to list venues.");
      return;
    }
    router.push("/host/listings");
  };
    return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      
      <section className="py-12 px-5">
        <div className="max-w-4xl mx-auto">
          {/* Tab Switcher */}
          <div role="tablist" aria-label="About sections" className="flex border-b border-[#dddddd] mb-10 overflow-x-auto">
            {TABS.map(tab => (
              <button
                key={tab.id}
                onClick={() => { setActive(tab.id); setSiloError(""); }}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-semibold whitespace-nowrap transition-all border-b-2 -mb-px ${
                  active === tab.id ? "border-[#222222] text-[#222222]" : "border-transparent text-[#6a6a6a] hover:text-[#222222]"
                }`}
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={active === tab.id}
                aria-controls={`panel-${tab.id}`}
              >
                <span aria-hidden="true">{tab.emoji}</span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* GUEST PANEL */}
          {active === "guest" && (
            <div role="tabpanel" id={`panel-$guest`} aria-labelledby={`tab-$guest`} className="animate-fade-in">
              <h2 className="font-display font-black text-2xl text-[#222222] mb-2">Book any venue in India in under 2 minutes.</h2>
              <p className="text-[#6a6a6a] mb-10 leading-relaxed">No calls. No middlemen. No surprises. Real prices, instant confirmation, UPI payment.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                {GUEST_STEPS.map(s => (
                  <div key={s.n} className="flex gap-4">
                    <span className="font-display font-black text-3xl text-[#dddddd] flex-shrink-0 w-10">{s.n}</span>
                    <div>
                      <h3 className="font-semibold text-[#222222] text-base mb-1">{s.title}</h3>
                      <p className="text-[#6a6a6a] text-sm leading-relaxed">{s.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* HOST PANEL */}
          {active === "host" && (
            <div role="tabpanel" id={`panel-$host`} aria-labelledby={`tab-$host`} className="animate-fade-in">
              <h2 className="font-display font-black text-2xl text-[#222222] mb-2">Fill your calendar. Keep every rupee.</h2>
              <p className="text-[#6a6a6a] mb-10 leading-relaxed">Citiviser is the only platform that charges you nothing — ever.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                {HOST_BENEFITS.map(b => (
                  <div key={b.title} className="border border-[#dddddd] rounded-[14px] p-6 hover:shadow-[rgba(0,0,0,0.1)_0_4px_8px] transition-shadow">
                    <span className="text-2xl block mb-3" aria-hidden="true">{b.icon}</span>
                    <h3 className="font-semibold text-[#222222] text-base mb-2">{b.title}</h3>
                    <p className="text-[#6a6a6a] text-sm leading-relaxed">{b.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* INVESTOR PANEL */}
          {active === "investor" && (
            <div role="tabpanel" id={`panel-$investor`} aria-labelledby={`tab-$investor`} className="animate-fade-in">
              <h2 className="font-display font-black text-2xl text-[#222222] mb-2">The Airbnb for Bharat&apos;s event venues.</h2>
              <p className="text-[#6a6a6a] mb-10 leading-relaxed">A pre-revenue, pre-funding marketplace built ground-up for India&apos;s 640,000 cities.</p>
              <div className="space-y-5 mb-10">
                {INVESTOR_POINTS.map(p => (
                  <div key={p.title} className="border-l-4 border-ember pl-5 py-1">
                    <h3 className="font-semibold text-[#222222] mb-1">{p.title}</h3>
                    <p className="text-[#6a6a6a] text-sm leading-relaxed">{p.body}</p>
                  </div>
                ))}
              </div>
              <a href="mailto:citiviser@gmail.com?subject=Investment Inquiry" className="inline-flex items-center gap-2 px-7 py-3.5 bg-ember text-white font-bold text-sm rounded-[8px] hover:-translate-y-0.5 transition-all shadow-ember">
                Get in Touch →
              </a>
            </div>
          )}
        </div>
      </section>

      {/* 🌟 FINAL CTA SPLIT: With Strict Silo Interception */}
      <section className="bg-[#f7f7f7] py-16 px-5 border-t border-[#dddddd]">
        <div className="max-w-4xl mx-auto">
          
          {/* Silo Error Banner */}
          {siloError && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-600 text-sm font-bold rounded-[14px] flex items-center gap-2 animate-fade-in">
              <AlertCircle className="w-5 h-5 flex-shrink-0" /> {siloError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-[20px] border border-[#dddddd] p-8 hover:border-slate-300 transition-colors">
              <p className="text-2xl mb-3" aria-hidden="true">🏛️</p>
              <h3 className="font-display font-black text-xl text-[#222222] mb-2">Find a venue</h3>
              <p className="text-[#6a6a6a] text-sm leading-relaxed mb-6">
                Browse AI-verified banquet halls, farmhouses, and resorts. See real prices. Book with 20% UPI advance.
              </p>
              <button onClick={handleGuestAction} className="inline-flex items-center gap-2 px-6 py-3 bg-ember text-white font-bold text-sm rounded-[8px] hover:bg-ember-light transition-all hover:-translate-y-0.5 shadow-ember">
                Browse Venues →
              </button>
            </div>
            
            <div className="bg-white rounded-[20px] border border-[#dddddd] p-8 hover:border-slate-300 transition-colors">
              <p className="text-2xl mb-3" aria-hidden="true">🏢</p>
              <h3 className="font-display font-black text-xl text-[#222222] mb-2">List your venue free</h3>
              <p className="text-[#6a6a6a] text-sm leading-relaxed mb-6">
                Get discovered by thousands of event planners. Zero listing fee. Zero commission. Direct UPI payouts.
              </p>
              <button onClick={handleHostAction} className="inline-flex items-center gap-2 px-6 py-3 bg-[#222222] text-white font-bold text-sm rounded-[8px] hover:bg-[#3f3f3f] transition-all hover:-translate-y-0.5">
                Start Listing →
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
                }
          
