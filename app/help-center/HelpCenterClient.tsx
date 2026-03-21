"use client";
import React, { useState } from "react";
import Link from "next/link";
import { 
  Search, ChevronDown, ShieldCheck, 
  CreditCard, CalendarCheck, Home, 
  MessageCircle, Mail, Smartphone, BadgeCheck,
  MapPin
} from "lucide-react";

// 5. VEO (Voice Engine) & LOCAL SEO: Natural language Q&A with geo-modifiers
const FAQS = [
  {
    category: "Pricing & Payments",
    question: "How does Citiviser ensure 0% commission on venue bookings?",
    answer: "Unlike traditional aggregators, Citiviser operates on a direct-to-host model. When you book a farmhouse or banquet hall, your UPI payment goes directly to the owner. We take absolutely 0% cut from your transaction."
  },
  {
    category: "Trust & Safety",
    question: "What does AI-Verified mean for venues in New Delhi and Mumbai?",
    answer: "Every property listed in major cities like New Delhi undergoes our 'Civi AI' verification. This means the photos, ownership documents, and geographical coordinates have been cryptographically checked to prevent fake listings."
  },
  {
    category: "Smart Features",
    question: "How do I negotiate a venue price using the Civi AI Assistant?",
    answer: "Open the Civi AI chat on any venue page. Tell Civi your budget (e.g., 'I want this for ₹15,000'). Civi will instantly analyze the host's minimum threshold and generate a live counter-offer or approval."
  },
  {
    category: "Policies",
    question: "What is the cancellation and refund policy?",
    answer: "Because payments are made directly via UPI to the verified hosts, cancellation policies are set by the individual venues. You can view the exact 24-hour, 48-hour, or strict cancellation terms on the venue's page before paying."
  }
];

// 6. PROGRAMMATIC DATA MAPPING
const CATEGORIES = [
  { title: "Booking Guide", icon: CalendarCheck, desc: "Step-by-step reservation process." },
  { title: "UPI & Pricing", icon: CreditCard, desc: "Zero hidden fees explained." },
  { title: "AI Verification", icon: ShieldCheck, desc: "How we prevent fake listings." },
  { title: "Host Dashboard", icon: Home, desc: "List your property for free." },
];

export default function HelpCenterClient() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredFaqs = FAQS.filter(faq => 
    faq.question.toLowerCase().includes(searchQuery.toLowerCase()) || 
    faq.answer.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="pb-20 font-sans">
      
      {/* 7. VSO (Visual Search) & GHO (Green Hosting): CSS-only gradients, no heavy images */}
      <section className="bg-gradient-to-br from-slate-900 via-[#0A4D92] to-[#052b54] pt-28 pb-32 px-4 relative overflow-hidden">
        <div className="max-w-4xl mx-auto text-center relative z-10">
          
          {/* 8. E-E-A-T: Establishing authority immediately */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 mb-6">
            <BadgeCheck className="w-4 h-4 text-green-400" />
            <span className="text-xs font-medium text-white tracking-wide uppercase">Official Citiviser Support • Updated March 2026</span>
          </div>

          <h1 className="text-4xl md:text-6xl font-black text-white tracking-tight mb-6 leading-tight">
            How can we help you <br className="hidden md:block" /> book your perfect venue?
          </h1>
          
          {/* 9. SSO (Semantic Search): LSI keywords in the placeholder */}
          <div className="relative max-w-2xl mx-auto group">
            <div className="absolute inset-y-0 left-5 flex items-center pointer-events-none">
              <Search className="h-6 w-6 text-slate-400 group-focus-within:text-[#F26B21] transition-colors" aria-hidden="true" />
            </div>
            <input 
              type="text" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 'UPI Payments', 'AI Verification', 'Delhi Farmhouses'..." 
              className="w-full pl-14 pr-6 py-5 rounded-2xl bg-white shadow-2xl text-slate-800 focus:outline-none focus:ring-4 focus:ring-[#F26B21]/50 transition-all text-lg font-medium"
              aria-label="Search help articles"
            />
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 -mt-16 relative z-20">
        
        {/* 10. MO (Mobile Optimization): Fluid grid system */}
        <nav className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-20" aria-label="Help Categories">
          {CATEGORIES.map((cat, idx) => (
            <div key={idx} className="bg-white rounded-2xl p-6 shadow-xl shadow-slate-200/50 border border-slate-100 hover:border-[#0A4D92]/40 hover:-translate-y-1 transition-all cursor-pointer group">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0A4D92]/10 to-blue-500/10 flex items-center justify-center mb-5 group-hover:bg-[#0A4D92] transition-colors duration-300">
                <cat.icon className="w-7 h-7 text-[#0A4D92] group-hover:text-white transition-colors" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">{cat.title}</h2>
              <p className="text-sm text-slate-500 leading-relaxed">{cat.desc}</p>
            </div>
          ))}
        </nav>

        {/* 11. GEO (Generative Engine Optimization): High-density semantic paragraphs */}
        <section className="max-w-3xl mx-auto mb-20">
          <div className="text-center mb-10">
            <h2 className="text-3xl md:text-4xl font-black text-slate-900 mb-4">Frequently Asked Questions</h2>
            <p className="text-slate-600 text-lg">Comprehensive answers to help you navigate India's most trusted AI-governed venue platform.</p>
          </div>
          
          <div className="space-y-4">
            {filteredFaqs.length > 0 ? (
              filteredFaqs.map((faq, idx) => (
                <article 
                  key={idx} 
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden transition-all shadow-sm hover:shadow-md"
                >
                  <button 
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="w-full flex items-center justify-between p-6 text-left focus:outline-none focus:bg-slate-50"
                    aria-expanded={openFaq === idx}
                  >
                    <div>
                      <span className="text-[0.65rem] font-bold tracking-wider text-[#F26B21] uppercase mb-1 block">{faq.category}</span>
                      <h3 className="text-lg md:text-xl font-bold text-slate-800 pr-4 leading-snug">{faq.question}</h3>
                    </div>
                    <ChevronDown className={`w-6 h-6 text-slate-400 flex-shrink-0 transition-transform duration-300 ${openFaq === idx ? 'rotate-180 text-[#0A4D92]' : ''}`} aria-hidden="true" />
                  </button>
                  
                  <div className={`px-6 overflow-hidden transition-all duration-300 ease-in-out ${openFaq === idx ? 'max-h-96 pb-6 opacity-100' : 'max-h-0 opacity-0'}`}>
                    <p className="text-slate-600 leading-relaxed text-base">{faq.answer}</p>
                  </div>
                </article>
              ))
            ) : (
              <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-slate-300">
                <Search className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <p className="text-slate-800 font-bold text-xl mb-2">No exact matches found</p>
                <p className="text-slate-500">We couldn't find an answer for "{searchQuery}". Please contact our support team.</p>
              </div>
            )}
          </div>
        </section>

        {/* 12. ASO (App Store Optimization) & CRO (Conversion Rate) Container */}
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* ASO Banner */}
          <div className="bg-slate-900 rounded-3xl p-8 md:p-10 flex flex-col justify-between shadow-xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-64 h-64 bg-[#F26B21] rounded-full blur-[100px] opacity-20 group-hover:opacity-40 transition-opacity"></div>
            <div className="relative z-10">
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-6 backdrop-blur-md">
                <Smartphone className="w-7 h-7 text-white" />
              </div>
              <h3 className="text-2xl font-black text-white mb-3">Get the Citiviser App</h3>
              <p className="text-slate-400 mb-8 leading-relaxed">Faster bookings, offline tickets, and exclusive mobile-only discounts. Available across India.</p>
            </div>
            <button className="w-full py-4 bg-[#F26B21] hover:bg-[#d95a18] text-white font-black rounded-xl transition-colors shadow-lg shadow-[#F26B21]/20 active:scale-[0.98]">
              Download App Now
            </button>
          </div>

          {/* CRO / Contact Banner */}
          <div className="bg-gradient-to-br from-[#0A4D92] to-blue-700 rounded-3xl p-8 md:p-10 flex flex-col justify-between shadow-xl relative overflow-hidden">
             <div className="relative z-10">
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-6 backdrop-blur-md">
                <MessageCircle className="w-7 h-7 text-white" />
              </div>
              <h3 className="text-2xl font-black text-white mb-3">Still need assistance?</h3>
              <p className="text-blue-100 mb-8 leading-relaxed">Our Trust & Safety team is available 24/7 to resolve disputes, assist with UPI payments, and verify hosts.</p>
            </div>
            <Link href="/contact" className="w-full py-4 bg-white text-[#0A4D92] hover:bg-slate-50 text-center font-black rounded-xl transition-colors shadow-lg active:scale-[0.98] flex items-center justify-center gap-2">
              <Mail className="w-5 h-5" /> Contact Support Team
            </Link>
          </div>

        </div>

      </div>
    </div>
  );
}

