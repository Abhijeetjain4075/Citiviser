/**
 * CITIVISER | ZOSTEL PARTNER PITCH (PDF GENERATOR)
 * ─────────────────────────────────────────────────────────────────────────────
 * Instructions: Open this page in your browser, hit Ctrl+P (or Cmd+P), 
 * set margins to "None", enable "Background graphics", and Save as PDF.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { ShieldAlert } from "lucide-react";

export const metadata = {
  title: "Citiviser x Zostel Proposal",
  robots: { index: false, follow: false },
};

export default function ZostelPitchPDF() {
  return (
    <div className="min-h-screen bg-[#0A0F1E] text-slate-300 font-sans print:bg-[#0A0F1E] print:text-slate-300 antialiased selection:bg-[#F26B21] selection:text-white">
      
      {/* ── PRINT BUTTON (Hides automatically when saving as PDF) ── */}
      <div className="fixed top-4 right-4 print:hidden">
        <button 
          onClick={() => window.print()} 
          className="px-6 py-3 bg-[#F26B21] text-white font-black uppercase tracking-widest text-xs rounded-lg shadow-2xl hover:bg-orange-600 transition-all"
        >
          Save as PDF
        </button>
      </div>

      <main className="max-w-4xl mx-auto p-12 space-y-32 print:p-8 print:space-y-24">
        
        {/* ── PAGE 1: COVER ── */}
        <section className="min-h-[80vh] flex flex-col justify-center items-center text-center space-y-6 break-after-page">
          <div className="w-16 h-16 rounded-2xl bg-[#F26B21]/10 border border-[#F26B21]/30 flex items-center justify-center mb-8">
            <ShieldAlert className="w-8 h-8 text-[#F26B21]" />
          </div>
          <h1 className="text-6xl font-black text-white tracking-tighter">CITIVISER <span className="text-[#F26B21]">x</span> ZOSTEL</h1>
          <h2 className="text-2xl font-bold text-slate-400 tracking-wide">The Pan-India Strategic Integration</h2>
          <p className="text-sm font-bold uppercase tracking-widest text-[#F26B21] mt-8">Unlocking the Hidden Yield of the World’s Greatest Community Hostels</p>
          
          <div className="pt-32 text-xs font-bold text-slate-500 uppercase tracking-widest">
            <p>Confidential Partnership Preview</p>
            <p className="mt-2 text-white">Authored by: Abhijeet Jain, Founder</p>
          </div>
        </section>

        {/* ── PAGE 2: THE PHILOSOPHY ── */}
        <section className="min-h-[90vh] flex flex-col justify-center break-after-page">
          <h3 className="text-sm font-black text-[#F26B21] uppercase tracking-widest mb-4">01. The Philosophy</h3>
          <h2 className="text-4xl font-black text-white leading-tight mb-8">Beyond the "Dumb Pipe": Why Zostel Deserves More Than an OTA</h2>
          
          <div className="space-y-6 text-lg text-slate-400 leading-relaxed font-medium">
            <p><strong className="text-white">Zo Zo!</strong></p>
            <p>Most booking platforms treat Zostel as just another collection of beds. They treat your iconic properties as mere "units" and your guests as "transactions." At Citiviser, we understand a fundamental truth: <strong className="text-white">Zostel is not a hotel; it is an emotion.</strong></p>
            <p>You have spent years building a community culture that lives from the high altitudes of the Himalayas to the backwaters of Kerala. However, standard Online Travel Agencies (OTAs) actively dilute that culture by sending you "unfiltered" traffic. They are "dumb pipes"—they move bodies into beds, but they do not understand your brand's DNA.</p>
            <p>Citiviser is engineered differently. We have built an AI-governed, high-intent booking ecosystem specifically for <strong className="text-[#F26B21]">premium stays and soul-led event spaces</strong>. We are not here to just list your hostels. We are here to integrate your national network into a marketplace that actively protects your community's immune system.</p>
          </div>
        </section>

        {/* ── PAGE 3: THE ASSETS ── */}
        <section className="min-h-[90vh] flex flex-col justify-center break-after-page">
          <h3 className="text-sm font-black text-[#F26B21] uppercase tracking-widest mb-4">02. Asset Optimization</h3>
          <h2 className="text-4xl font-black text-white leading-tight mb-8">Vertical Yield: Monetizing the Empty Space</h2>
          
          <div className="space-y-6 text-lg text-slate-400 leading-relaxed font-medium">
            <p>Every Zostel property is a multi-dimensional asset, yet traditional platforms only help you monetize one dimension: the night. While your beds might be sold out at 2:00 AM, your most valuable real estate—your rooftops, cafes, and common rooms—often sit under-monetized at 2:00 PM.</p>
            <p>Citiviser changes the mathematical yield of your property through a Dual-Asset approach:</p>
            
            <div className="bg-white/5 border border-white/10 p-8 rounded-2xl mt-8">
              <h4 className="text-xl font-black text-white mb-2">1. The Stay Engine (The 24/7 Yield)</h4>
              <p className="text-base">We showcase your dorms, private rooms, and Zostel Homes exclusively to a verified, high-tier audience that values community integration over cheap generic stays.</p>
            </div>

            <div className="bg-[#F26B21]/10 border border-[#F26B21]/30 p-8 rounded-2xl">
              <h4 className="text-xl font-black text-[#F26B21] mb-2">2. The Event Engine (The Daytime Yield)</h4>
              <p className="text-base text-white">This is the Citiviser differentiator. We categorize your common areas as Premium Event Spaces. Through our platform, locals and traveling creators can book your spaces for workshops, creative meetups, and art sessions. We help you monetize your square footage during the day, generating <strong className="text-[#F26B21]">"found money"</strong> that standard OTAs completely ignore.</p>
            </div>
          </div>
        </section>

        {/* ── PAGE 4: THE TECH ── */}
        <section className="min-h-[90vh] flex flex-col justify-center break-after-page">
          <h3 className="text-sm font-black text-[#F26B21] uppercase tracking-widest mb-4">03. The Technology</h3>
          <h2 className="text-4xl font-black text-white leading-tight mb-8">AI Governance: A Digital Bouncer for Your Brand</h2>
          
          <div className="space-y-6 text-lg text-slate-400 leading-relaxed font-medium">
            <p>As a brand scales, its biggest operational fear is "Tourist Pollution"—guests who book a bed but disrupt the culture because they don't understand hostel etiquette.</p>
            <p>At Citiviser, we have solved this with our proprietary <strong className="text-white">AI Governance Layer</strong>. Our system acts as a sophisticated cultural filter. Before a booking is ever confirmed, our AI engine verifies guest profiles, intent, and historical behavior to ensure that the people we drive to your properties genuinely match the Zostel standard.</p>
            
            <h4 className="text-2xl font-black text-white mt-8 mb-4">National Control, Local Vibe</h4>
            <p>Your operations team requires scale without friction. Citiviser provides a centralized "God-Mode" dashboard for Zostel India:</p>
            <ul className="list-disc pl-6 space-y-2 text-white">
              <li>Instantly adjust dynamic pricing for Zostel Delhi and Zostel Manali simultaneously.</li>
              <li>Monitor AI-generated guest quality scores across 50+ locations in real-time.</li>
              <li>Track automated, direct-to-bank payouts with zero administrative delays.</li>
            </ul>
          </div>
        </section>

        {/* ── PAGE 5: THE COMMERCIALS ── */}
        <section className="min-h-[80vh] flex flex-col justify-center">
          <h3 className="text-sm font-black text-[#F26B21] uppercase tracking-widest mb-4">04. The Partnership</h3>
          <h2 className="text-4xl font-black text-white leading-tight mb-8">The 10-20% Logic: A Partnership of True Performance</h2>
          
          <div className="space-y-6 text-lg text-slate-400 leading-relaxed font-medium">
            <p>We do not believe in "subscription fees" or "listing costs." Those are safety nets for companies that are not confident in the actual value they provide.</p>
            <p>Citiviser operates on a strict, performance-based <strong className="text-[#F26B21]">10-20% fee</strong> structure. The logic is impenetrable:</p>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
              <div className="border border-white/10 p-6 rounded-xl">
                <h5 className="font-black text-white mb-2">Zero Upfront Risk</h5>
                <p className="text-sm">We onboard your entire Pan-India network absolutely free. The technical integration is completely handled by our team.</p>
              </div>
              <div className="border border-[#F26B21]/30 bg-[#F26B21]/5 p-6 rounded-xl">
                <h5 className="font-black text-[#F26B21] mb-2">Skin in the Game</h5>
                <p className="text-sm text-white">We only earn revenue when Zostel earns revenue. If we do not drive a high-value booking to your door, our cost to you is zero.</p>
              </div>
              <div className="border border-white/10 p-6 rounded-xl">
                <h5 className="font-black text-white mb-2">Direct Settlement</h5>
                <p className="text-sm">Our payout structure is built for enterprise volume. Instant transparency and direct transactions—no 30-day corporate waiting cycles.</p>
              </div>
            </div>

            <div className="mt-16 pt-16 border-t border-white/10 text-center">
              <h4 className="text-3xl font-black text-white mb-4">Shall we sync the network?</h4>
              <p className="text-base mb-8">Zostel changed how India travels. Citiviser is changing how India books. Let's build the future of Indian stays together.</p>
              <p className="font-black text-[#F26B21] uppercase tracking-widest">Abhijeet Jain | Founder, Citiviser</p>
            </div>
          </div>
        </section>

      </main>
    </div>
  );
}

