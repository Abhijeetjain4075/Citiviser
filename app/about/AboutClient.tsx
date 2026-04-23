"use client";
// app/about/AboutClient.tsx
// Three-audience tab switcher: Guests / Hosts / Investors
// Airbnb design: Ink Black active underline, Hairline Gray dividers, ember CTA

import { useState } from "react";
import Link from "next/link";

type Tab = "guest" | "host" | "investor";

const TABS: { id: Tab; label: string; emoji: string }[] = [
  { id: "guest",    label: "I'm booking a venue",    emoji: "🎉" },
  { id: "host",     label: "I own a venue",          emoji: "🏛️" },
  { id: "investor", label: "I'm an investor",        emoji: "📈" },
];

const GUEST_STEPS = [
  {
    n: "01",
    title: "Search your city",
    body: "Type your city or browse by category — banquet halls, farmhouses, conference rooms. Every listing shows real pricing upfront. No 'call for quote' ever.",
  },
  {
    n: "02",
    title: "Pick your date & book",
    body: "Select your event date, fill in your guest count and event type. Your slot is locked instantly — no waiting for a host to 'confirm availability'.",
  },
  {
    n: "03",
    title: "Pay 20% via UPI",
    body: "Send just 20% advance via GPay, PhonePe, or Paytm. Copy the UPI ID, make the payment, enter your 12-digit UTR. That's it — booking confirmed.",
  },
  {
    n: "04",
    title: "Pay the rest at the venue",
    body: "The remaining 80% is paid directly to the host on your event day. Citiviser never holds your money. Zero platform fee. Zero commission.",
  },
];

const HOST_BENEFITS = [
  {
    icon: "₹0",
    title: "Zero commission. Forever.",
    body: "We never take a cut from your earnings. Every rupee a guest pays you — through advance UPI or at the venue — goes directly to you. Our model earns through optional analytics tools, not your bookings.",
  },
  {
    icon: "📱",
    title: "Your venue on every phone in your city",
    body: "Getting listed on Citiviser takes 5 minutes. Families searching 'banquet hall in [your city]' will find your venue. AI writes your description, suggests your pricing, and highlights your best amenities.",
  },
  {
    icon: "✅",
    title: "AI-Verified badge builds instant trust",
    body: "Our AI reviews your listing — photos, pricing, location — and awards a verified badge. Guests strongly prefer verified venues. It's the difference between a booking and a skip.",
  },
  {
    icon: "📊",
    title: "Dashboard to manage everything",
    body: "See all booking requests, confirm UTR payments, and track your calendar from one screen. No spreadsheets, no WhatsApp back-and-forth. Built for Android, works offline.",
  },
];

const INVESTOR_POINTS = [
  {
    title: "The market nobody is serving",
    body: "WedMeGood, VenueLook, and Sloshout together cover ~8 metro cities. India has 640,000 cities and towns. Citiviser is the only platform built ground-up for Tier-2 and Tier-3, where 63% of India's event demand originates (TravClan Index 2025).",
  },
  {
    title: "AI-governed marketplace, not just a directory",
    body: "Every venue goes through AI moderation (Groq-powered). Every booking uses atomic Firestore transactions to prevent double-booking. Every UTR is deduplicated. This is infrastructure, not a listings site.",
  },
  {
    title: "UPI-native = 0 payment processing cost",
    body: "The 10% platform fee on every booking is collected via UTR verification — no Razorpay, no Stripe, no payment gateway fee. Gross margin on payment processing is near 100%.",
  },
  {
    title: "Solo founder, 15 years old, zero capital",
    body: "Built on Android, deployed on Vercel, stored on Firebase, AI on Groq — all near-zero cost. Citiviser is designed to scale to 50 cities before needing a rupee of infrastructure spend. The lean architecture is the moat.",
  },
];

export default function AboutClient() {
  const [active, setActive] = useState<Tab>("guest");

  return (
    <section className="py-12 px-5">
      <div className="max-w-4xl mx-auto">

        {/* Airbnb-style tab switcher */}
        <div className="flex border-b border-[#dddddd] mb-10 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActive(tab.id)}
              className={`flex items-center gap-2 px-5 py-4 text-sm font-semibold whitespace-nowrap transition-all border-b-2 -mb-px ${
                active === tab.id
                  ? "border-[#222222] text-[#222222]"
                  : "border-transparent text-[#6a6a6a] hover:text-[#222222]"
              }`}
              aria-selected={active === tab.id}
              role="tab"
            >
              <span aria-hidden="true">{tab.emoji}</span>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Guest panel */}
        {active === "guest" && (
          <div>
            <h2 className="font-display font-black text-2xl text-[#222222] mb-2">
              Book any venue in India in under 2 minutes.
            </h2>
            <p className="text-[#6a6a6a] mb-10 leading-relaxed">
              No calls. No middlemen. No surprises. Real prices, instant confirmation, UPI payment.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
              {GUEST_STEPS.map(s => (
                <div key={s.n} className="flex gap-4">
                  <span className="font-display font-black text-3xl text-[#dddddd] flex-shrink-0 w-10">
                    {s.n}
                  </span>
                  <div>
                    <h3 className="font-semibold text-[#222222] text-base mb-1">{s.title}</h3>
                    <p className="text-[#6a6a6a] text-sm leading-relaxed">{s.body}</p>
                  </div>
                </div>
              ))}
            </div>
            {/* Trust row — Airbnb "Things to know" pattern */}
            <div className="border border-[#dddddd] rounded-[14px] divide-y divide-[#dddddd]">
              {[
                { icon: "🔒", title: "Your money is safe", body: "Only 20% advance online. 80% paid at the venue on event day." },
                { icon: "🛡️", title: "AI-Verified venues only", body: "Every host and listing is reviewed before it goes live." },
                { icon: "↩️", title: "Free cancellation within 24h", body: "Changed your mind? Cancel within 24 hours for a hassle-free refund process." },
              ].map(t => (
                <div key={t.title} className="flex items-start gap-4 p-5">
                  <span className="text-xl flex-shrink-0" aria-hidden="true">{t.icon}</span>
                  <div>
                    <p className="font-semibold text-[#222222] text-sm">{t.title}</p>
                    <p className="text-[#6a6a6a] text-sm mt-0.5">{t.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-8">
              <Link href="/venues" className="inline-flex items-center gap-2 px-7 py-3.5 bg-ember text-white font-bold text-sm rounded-[8px] hover:-translate-y-0.5 transition-all shadow-ember">
                Find a Venue →
              </Link>
            </div>
          </div>
        )}

        {/* Host panel */}
        {active === "host" && (
          <div>
            <h2 className="font-display font-black text-2xl text-[#222222] mb-2">
              Fill your calendar. Keep every rupee.
            </h2>
            <p className="text-[#6a6a6a] mb-10 leading-relaxed">
              Citiviser is the only venue platform that charges you nothing — ever.
              List in 5 minutes, get discovered by thousands of event planners in your city.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
              {HOST_BENEFITS.map(b => (
                <div key={b.title} className="border border-[#dddddd] rounded-[14px] p-6 hover:shadow-[rgba(0,0,0,0.1)_0_4px_8px] transition-shadow">
                  <span className="text-2xl block mb-3" aria-hidden="true">{b.icon}</span>
                  <h3 className="font-semibold text-[#222222] text-base mb-2">{b.title}</h3>
                  <p className="text-[#6a6a6a] text-sm leading-relaxed">{b.body}</p>
                </div>
              ))}
            </div>
            {/* How payout works */}
            <div className="bg-[#f7f7f7] rounded-[14px] p-6 mb-8">
              <h3 className="font-semibold text-[#222222] mb-4">How you get paid</h3>
              <div className="space-y-3">
                {[
                  "Guest pays 20% advance to your UPI ID directly — it hits your account in seconds.",
                  "Guest pays the remaining 80% in cash or UPI on event day — directly to you.",
                  "Citiviser earns nothing from these transactions. Zero platform cut.",
                ].map((step, i) => (
                  <div key={i} className="flex items-start gap-3 text-sm">
                    <span className="w-5 h-5 rounded-full bg-[#222222] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="text-[#6a6a6a]">{step}</span>
                  </div>
                ))}
              </div>
            </div>
            <Link href="/host" className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#222222] text-white font-bold text-sm rounded-[8px] hover:bg-[#3f3f3f] transition-all hover:-translate-y-0.5">
              List My Venue Free →
            </Link>
          </div>
        )}

        {/* Investor panel */}
        {active === "investor" && (
          <div>
            <h2 className="font-display font-black text-2xl text-[#222222] mb-2">
              The Airbnb for Bharat&apos;s event venues.
            </h2>
            <p className="text-[#6a6a6a] mb-10 leading-relaxed">
              A pre-revenue, pre-funding marketplace built ground-up for India&apos;s 640,000 cities —
              the market every funded competitor ignores.
            </p>
            <div className="space-y-5 mb-10">
              {INVESTOR_POINTS.map(p => (
                <div key={p.title} className="border-l-4 border-ember pl-5 py-1">
                  <h3 className="font-semibold text-[#222222] mb-1">{p.title}</h3>
                  <p className="text-[#6a6a6a] text-sm leading-relaxed">{p.body}</p>
                </div>
              ))}
            </div>
            {/* Traction box */}
            <div className="bg-[#222222] text-white rounded-[14px] p-6 mb-8">
              <p className="text-xs text-[#929292] uppercase tracking-widest font-semibold mb-4">
                Current status — April 2026
              </p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { n: "Live",   label: "Product status"      },
                  { n: "₹0",    label: "External funding"     },
                  { n: "Next.js+Firebase", label: "Tech stack" },
                  { n: "Pre-seed", label: "Stage"             },
                ].map(s => (
                  <div key={s.label}>
                    <p className="font-black text-lg">{s.n}</p>
                    <p className="text-[#929292] text-xs mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
            <a
              href="mailto:citiviser@gmail.com?subject=Investment Inquiry"
              className="inline-flex items-center gap-2 px-7 py-3.5 bg-ember text-white font-bold text-sm rounded-[8px] hover:-translate-y-0.5 transition-all shadow-ember"
            >
              Get in Touch →
            </a>
          </div>
        )}
      </div>
    </section>
  );
}

