"use client";
import React, { useState, useRef } from "react";
import { toast } from "@/components/Toast";
import Link from "next/link";
import { 
  Search, ChevronDown, ShieldCheck, 
  CreditCard, CalendarCheck, Home, 
  MessageCircle, Mail, Smartphone, BadgeCheck
} from "lucide-react";

// ── THE ULTIMATE FAQ DATABASE ─────────────────────────────────────────────
const FAQS = [
  // PRICING & PAYMENTS
  {
    category: "Pricing & Payments",
    question: "How does Citiviser's commission structure work for guests and hosts?",
    answer: "Citiviser is built on absolute transparency. For guests booking a venue, our platform is 100% free—you pay 0% commission and zero hidden service fees. For hosts, commission is also 0% — guests pay a 20% advance directly to the host's verified UPI ID and Citiviser never holds funds. Featured placement and leads are how we plan to get paid in future, not transaction cuts."
  },
  {
    category: "Pricing & Payments",
    question: "How do direct UPI payments work?",
    answer: "When you book a venue on Citiviser, your payment does not sit in our bank accounts. Instead, using our secure Direct UPI integration, your money goes directly to the verified venue host instantly. This eliminates middleman delays and ensures hosts get paid the second you confirm your booking."
  },
  {
    category: "Pricing & Payments",
    question: "Are there any hidden taxes or cleaning fees?",
    answer: "No. The price you see on the venue listing—or the final price you negotiate with the Civi AI Assistant—is the final amount you pay. We strictly mandate that hosts include all taxes and basic cleaning fees in their listed price to prevent checkout shock."
  },

  // SMART FEATURES (CIVI AI)
  {
    category: "Smart Features",
    question: "How do I negotiate a venue price using the Civi AI Assistant?",
    answer: "Citiviser brings the power of negotiation to your fingertips. Simply open the Civi AI chat on any venue page and state your budget (e.g., 'Can I book this for ₹15,000?'). Civi will instantly analyze the host's pre-set minimum threshold, current demand, and availability to generate a live counter-offer or instantly approve your requested price."
  },
  {
    category: "Smart Features",
    question: "Why did Civi reject my negotiation offer?",
    answer: "Hosts set an absolute minimum price threshold for their venues. If your offer falls below the host's break-even point or minimum required payout, Civi cannot accept it. However, Civi will almost always provide a counter-offer that reflects the absolute lowest price the host is willing to accept."
  },

  // TRUST & SAFETY
  {
    category: "Trust & Safety",
    question: "What does 'AI-Verified' mean for venues in New Delhi and Mumbai?",
    answer: "Fake listings are the biggest problem in real estate and venue booking. Every property on Citiviser undergoes rigorous 'Civi AI' verification. Our system cross-references host government IDs, geographical coordinates, and visual imagery to guarantee the venue physically exists and matches the photos perfectly."
  },
  {
    category: "Trust & Safety",
    question: "What happens if a venue doesn't match its listing photos?",
    answer: "Because of our strict AI-Verification, this is exceptionally rare. However, if you arrive at a venue and it significantly deviates from its verified listing, our Trust & Safety team is available 24/7. We will immediately intervene, freeze the host's account, and assist in securing a refund or alternative arrangement."
  },

  // BOOKING & POLICIES
  {
    category: "Booking & Policies",
    question: "What is the cancellation and refund policy?",
    answer: "Because payments are made instantly via UPI directly to the host, cancellation policies are governed by the individual venue's rules (Strict, Moderate, or Flexible). You must review the specific 24-hour or 48-hour cancellation terms clearly displayed on the venue's page before confirming your payment."
  },
  {
    category: "Booking & Policies",
    question: "Can I reschedule my event date after booking?",
    answer: "Date modifications are subject to venue availability and the host's specific policies. You can request a date change directly through your booking dashboard. If the new date is available, the host can approve the modification without any additional Citiviser fees."
  },
  {
    category: "Booking & Policies",
    question: "Do I need to sign a physical contract with the venue?",
    answer: "Your digital booking confirmation and the agreed-upon terms displayed on Citiviser serve as a binding agreement. However, some large farmhouses or premium banquet halls may require a standard liability waiver or ID copy upon check-in for local compliance."
  },

  // HOSTING ON CITIVISER
  {
    category: "Hosting",
    question: "How do I list my property, and how much does it cost?",
    answer: "Creating a listing on Citiviser is completely free and commission is 0%. Just click 'List Your Property', upload your details, and once our AI plus admin review verifies your submission, your venue will be live. Guests pay you directly via UPI."
  },
  {
    category: "Hosting",
    question: "As a host, when and how do I receive my payouts?",
    answer: "Directly and instantly via UPI. Unlike platforms that hold money, Citiviser's direct-UPI flow means the moment a guest pays the 20% advance to your verified UPI ID, funds land in your linked bank account. You verify the UTR in your own statement to confirm the booking."
  },
  {
    category: "Hosting",
    question: "How do I set my minimum negotiation threshold?",
    answer: "Inside your Host Dashboard, you can set a 'Listed Price' (what the public sees) and a 'Minimum Acceptable Price' (hidden from the public). The Civi AI Assistant uses this hidden threshold to automatically negotiate with guests and close bookings on your behalf 24/7."
  }
];

// ── Smart Categories ──
const CATEGORIES = [
  { title: "Booking Guide", icon: CalendarCheck, desc: "Step-by-step reservation process.", keyword: "reschedule" },
  { title: "UPI & Commission", icon: CreditCard, desc: "0% fees, direct UPI to host.", keyword: "commission" },
  { title: "AI Verification", icon: ShieldCheck, desc: "How we prevent fake listings.", keyword: "verify" },
  { title: "Host Dashboard", icon: Home, desc: "Payouts and listing rules.", keyword: "host" },
];

export default function HelpCenterClient() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [searchQuery, setSearchQuery] = useState("");
  const faqRef = useRef<HTMLDivElement>(null);

  const filteredFaqs = FAQS.filter(faq => 
    faq.question.toLowerCase().includes(searchQuery.toLowerCase()) || 
    faq.answer.toLowerCase().includes(searchQuery.toLowerCase()) ||
    faq.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleCategoryClick = (keyword: string) => {
    setSearchQuery(keyword);
    faqRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleAppDownloadClick = () => {
    toast.info("No native app yet — open the browser menu and tap Install app / Add to Home Screen to install the Citiviser PWA.");
  };

  return (
    <div className="pb-20 font-sans">
      
      <section className="bg-gradient-to-br from-slate-900 via-[#0A4D92] to-[#052b54] pt-28 pb-32 px-4 relative overflow-hidden">
        <div className="max-w-4xl mx-auto text-center relative z-10">
          
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 mb-6">
            <BadgeCheck className="w-4 h-4 text-green-400" />
            <span className="text-xs font-medium text-white tracking-wide uppercase">Official Citiviser Support • Updated March 2026</span>
          </div>

          <h1 className="text-4xl md:text-6xl font-black text-white tracking-tight mb-6 leading-tight">
            How can we help you <br className="hidden md:block" /> book your perfect venue?
          </h1>
          
          <div className="relative max-w-2xl mx-auto group">
            <div className="absolute inset-y-0 left-5 flex items-center pointer-events-none">
              <Search className="h-6 w-6 text-slate-400 group-focus-within:text-[#F26B21] transition-colors" aria-hidden="true" />
            </div>
            <input 
              type="text" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 'Commission', 'AI Verification', 'Jaipur Farmhouses'..." 
              className="w-full pl-14 pr-6 py-5 rounded-2xl bg-white shadow-2xl text-slate-800 focus:outline-none focus:ring-4 focus:ring-[#F26B21]/50 transition-all text-lg font-medium"
              aria-label="Search help articles"
            />
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 -mt-16 relative z-20">
        
        <nav className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-20" aria-label="Help Categories">
          {CATEGORIES.map((cat, idx) => (
            <button 
              key={idx} 
              onClick={() => handleCategoryClick(cat.keyword)}
              className="bg-white rounded-2xl p-6 shadow-xl shadow-slate-200/50 border border-slate-100 hover:border-[#0A4D92]/40 hover:-translate-y-1 transition-all cursor-pointer group text-left"
            >
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0A4D92]/10 to-blue-500/10 flex items-center justify-center mb-5 group-hover:bg-[#0A4D92] transition-colors duration-300">
                <cat.icon className="w-7 h-7 text-[#0A4D92] group-hover:text-white transition-colors" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">{cat.title}</h2>
              <p className="text-sm text-slate-500 leading-relaxed">{cat.desc}</p>
            </button>
          ))}
        </nav>

        <section ref={faqRef} className="max-w-3xl mx-auto mb-20 scroll-mt-24">
          <div className="text-center mb-10">
            <h2 className="text-3xl md:text-4xl font-black text-slate-900 mb-4">Frequently Asked Questions</h2>
            <p className="text-slate-600 text-lg">Comprehensive answers to help you navigate India&apos;s most trusted AI-governed venue platform.</p>
          </div>
          
          <p className="sr-only" aria-live="polite">{filteredFaqs.length} help articles found</p>
          <div className="space-y-4">
            {filteredFaqs.length > 0 ? (
              filteredFaqs.map((faq, idx) => (
                <article key={idx} className="bg-white border border-slate-200 rounded-2xl overflow-hidden transition-all shadow-sm hover:shadow-md">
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
                  
                  <div className={`px-6 grid transition-all duration-300 ease-in-out ${openFaq === idx ? 'grid-rows-[1fr] pb-6 opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="overflow-hidden">
                      <p className="text-slate-600 leading-relaxed text-base">{faq.answer}</p>
                    </div>
                  </div>
                </article>
              ))
            ) : (
              <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-slate-300">
                <Search className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <p className="text-slate-800 font-bold text-xl mb-2">No exact matches found</p>
                <p className="text-slate-500">We couldn&apos;t find an answer for &quot;{searchQuery}&quot;. Please contact our support team.</p>
              </div>
            )}
          </div>
        </section>

        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          
          <div className="bg-slate-900 rounded-3xl p-8 md:p-10 flex flex-col justify-between shadow-xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-64 h-64 bg-[#F26B21] rounded-full blur-[100px] opacity-20 group-hover:opacity-40 transition-opacity"></div>
            <div className="relative z-10">
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-6 backdrop-blur-md">
                <Smartphone className="w-7 h-7 text-white" />
              </div>
              <h3 className="text-2xl font-black text-white mb-3">Get the Citiviser App</h3>
              <p className="text-slate-400 mb-8 leading-relaxed">Faster bookings, offline tickets, and exclusive mobile-only discounts. Available across India.</p>
            </div>
            <button 
              onClick={handleAppDownloadClick}
              className="w-full py-4 bg-[#F26B21] hover:bg-[#d95a18] text-white font-black rounded-xl transition-colors shadow-lg shadow-[#F26B21]/20 active:scale-[0.98]"
            >
              Download App Now
            </button>
          </div>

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
              
