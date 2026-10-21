"use client";
// ARCHITECTURE: Strict Silo RBAC, Client-Side Interceptors, Auth Wall
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";

type Tab = "guest" | "host" | "investor";

const TABS: { id: Tab; label: string; emoji: string }[] = [
  { id: "guest",    label: "I'm booking a venue",    emoji: "🎉" },
  { id: "host",     label: "I own a venue",          emoji: "🏛️" },
  { id: "investor", label: "I'm an investor",        emoji: "📈" },
];

const GUEST_STEPS = [
  { n: "01", title: "Explore listings", body: "Search by city and category. Listing prices are supplied by hosts; the final price and terms come from the host's quote." },
  { n: "02", title: "Request a quote", body: "Send your event date and guest count. This is an inquiry, not a reserved or confirmed time slot. Agree the exact time and availability with the host." },
  { n: "03", title: "Pay the host directly", body: "If you accept the host's quote, pay the stated advance directly through your UPI app and submit the UTR. The host manually checks the transfer and confirms the booking." },
  { n: "04", title: "Agree remaining terms", body: "Citiviser does not hold the money. Confirm the remaining balance, event time, and other terms directly with the host." },
];

const HOST_BENEFITS = [
  { icon: "₹0", title: "List with clear terms", body: "The current published terms set a ₹0 listing fee and 0% platform commission. Guests transfer money directly to the host; check the current terms for details." },
  { icon: "📱", title: "Submit a listing", body: "Provide your listing details and photos for review. AI may help draft copy; it does not verify the property, owner, or identity." },
  { icon: "✅", title: "Publication review", body: "Listings are reviewed before publication. A published listing is not a physical inspection or a guarantee of availability or accuracy." },
  { icon: "📊", title: "Host dashboard", body: "Manage listing details and booking requests. Check any submitted UTR against your own bank statement before confirming a booking." },
];

const INVESTOR_POINTS = [
  { title: "A marketplace for event venues", body: "Citiviser is building venue discovery and quote-request tools for hosts and guests in India. Coverage and availability vary by city." },
  { title: "AI-assisted tools", body: "AI features may help with copy, search, and content review; they do not verify a venue or guarantee the factual accuracy of a listing." },
  { title: "Direct UPI between guest and host", body: "Citiviser does not process or verify payments. Guests pay the host directly; the host checks any submitted UTR against their bank statement. Any bank or UPI-provider charges depend on that provider." },
  { title: "Lean architecture", body: "Citiviser uses a mobile-first website, Vercel hosting, Supabase Postgres, and Groq-powered AI features." },
];

export default function AboutClient() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  
  const [active, setActive] = useState<Tab>("guest");
  const [showLogin, setShowLogin] = useState(false);

  // No hard guest/host silo: one account does both (listing a venue
  // promotes it to host automatically). Interceptors only route.
  const handleGuestAction = (e: React.MouseEvent) => {
    e.preventDefault();
    router.push("/venues");
  };

  const handleHostAction = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) {
      setShowLogin(true); // Pop the High-Intent Auth Wall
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
                onClick={() => setActive(tab.id)}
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
            <div role="tabpanel" id="panel-guest" aria-labelledby="tab-guest" className="animate-fade-in">
              <h2 className="font-display font-black text-2xl text-[#222222] mb-2">Discover listings and request a host quote.</h2>
              <p className="text-[#6a6a6a] mb-10 leading-relaxed">Review host-supplied listing details, agree terms directly with the host, and wait for host confirmation before treating a booking as confirmed.</p>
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
            <div role="tabpanel" id="panel-host" aria-labelledby="tab-host" className="animate-fade-in">
              <h2 className="font-display font-black text-2xl text-[#222222] mb-2">Fill your calendar. Keep every rupee.</h2>
              <p className="text-[#6a6a6a] mb-10 leading-relaxed">The current published terms set no listing fee and 0% platform commission. Review the current terms for any changes.</p>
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
            <div role="tabpanel" id="panel-investor" aria-labelledby="tab-investor" className="animate-fade-in">
              <h2 className="font-display font-black text-2xl text-[#222222] mb-2">A focused platform for event venues and stays in India.</h2>
              <p className="text-[#6a6a6a] mb-10 leading-relaxed">Citiviser is developing venue discovery and quote-request tools for guests and hosts across India. Coverage and availability depend on published listings.</p>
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
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-[20px] border border-[#dddddd] p-8 hover:border-slate-300 transition-colors">
              <p className="text-2xl mb-3" aria-hidden="true">🏛️</p>
              <h3 className="font-display font-black text-xl text-[#222222] mb-2">Find a venue</h3>
              <p className="text-[#6a6a6a] text-sm leading-relaxed mb-6">
                Browse banquet halls, farmhouses, and resorts with details supplied by hosts. Request a quote, then agree availability and terms directly.
              </p>
              <button onClick={handleGuestAction} className="inline-flex items-center gap-2 px-6 py-3 bg-ember text-white font-bold text-sm rounded-[8px] hover:bg-ember-light transition-all hover:-translate-y-0.5 shadow-ember">
                Browse Venues →
              </button>
            </div>
            
            <div className="bg-white rounded-[20px] border border-[#dddddd] p-8 hover:border-slate-300 transition-colors">
              <p className="text-2xl mb-3" aria-hidden="true">🏢</p>
              <h3 className="font-display font-black text-xl text-[#222222] mb-2">List your venue free</h3>
              <p className="text-[#6a6a6a] text-sm leading-relaxed mb-6">
                Submit a listing for review. The current published terms set no listing fee or platform commission; guests pay hosts directly by UPI.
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
          
