"use client";
import { useState, useRef } from "react";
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
    answer: "Citiviser currently charges zero platform commission and a ₹0 platform fee in this booking flow. The host sets the quote and may have separate terms or charges; confirm taxes, cleaning, deposits, and the final total with the host before paying. Citiviser does not receive the UPI transfer."
  },
  {
    category: "Pricing & Payments",
    question: "How do direct UPI payments work?",
    answer: "After the host sends a quote, checkout may show the host's UPI ID and the advance amount (20% of the quote, rounded to the nearest rupee). This is a direct transfer from your UPI app to the host; Citiviser does not process, hold, or escrow the money. Check the payee name and amount before sending. Submit the UTR only after payment. The app checks that the UTR has 12 letters or digits, ignores letter case, and refuses a UTR already on record. A UTR is your claim, not proof. The host checks their own bank statement, and the booking shows “Payment confirmed by host” only after the host confirms it in the app. Bank processing times vary, and the balance is paid directly to the host."
  },
  {
    category: "Pricing & Payments",
    question: "Are there any hidden taxes or cleaning fees?",
    answer: "Ask the host whether the listing or quote includes taxes, cleaning, deposits, or other charges. Civi's estimate is illustrative and cannot guarantee the host's final price or terms."
  },

  // SMART FEATURES (CIVI AI)
  {
    category: "Smart Features",
    question: "How does Civi’s illustrative price suggestion work?",
    answer: "Civi can calculate a midpoint from amounts you provide, but it is not negotiation: no message or offer is sent to the host. Ask the host for the final quote and terms."
  },
  {
    category: "Smart Features",
    question: "Does Civi negotiate a price with the host?",
    answer: "No. Civi can calculate an illustrative midpoint for you to discuss, but it does not contact the host, send an offer, or accept or reject an offer. Ask the host for their final quote and terms."
  },

  // TRUST & SAFETY
  {
    category: "Trust & Safety",
    question: "What does a published listing mean?",
    answer: "A published listing is available for discovery; publication does not prove that the property or host has been physically inspected, that photos are current, or that a date is available. Citiviser does not currently provide a general identity or property-verification badge. AI-generated copy is not verification. Confirm the property and terms directly with the host before paying."
  },
  {
    category: "Trust & Safety",
    question: "What happens if a venue doesn't match its listing photos?",
    answer: "Contact the host first and keep the listing, written agreement, messages, and your own bank evidence. You may also report the issue through our contact form. If the host does not confirm a submitted UTR within 48 hours, or does not report a recorded refund due, Citiviser support can record the dispute and may suspend the account. Because payment is made directly to the host, contact your bank or UPI provider about a payment dispute; Citiviser cannot reverse or retrieve the transfer."
  },

  // BOOKING & POLICIES
  {
    category: "Booking & Policies",
    question: "What is the cancellation and refund policy?",
    answer: "You can cancel only before the event or stay starts. For a stay, the start is 00:00 India time on the check-in date. For an event, the start is the agreed time, or 23:59 India time on the event date. If the host confirmed your advance, the policy refund amount is 50% at 72 or more hours before the start, 25% from 24 to under 72 hours, and 0% under 24 hours. The app shows this amount as “refund due”. It is not sent by Citiviser. The host must send it in their own UPI app, and the app shows “Refund reported by host” only after the host records that they sent it. Citiviser cannot verify the transfer and never labels a booking “Refunded”. If the host does not report the refund, contact the host, then Citiviser support, and contact your bank or UPI provider."
  },
  {
    category: "Booking & Policies",
    question: "Can I reschedule my event date after booking?",
    answer: "The dashboard does not currently change a booking date. Contact the host and obtain written agreement for any change; availability, price differences, and any other terms must be confirmed directly with the host."
  },
  {
    category: "Booking & Policies",
    question: "Do I need to sign a physical contract with the venue?",
    answer: "Citiviser is a discovery and coordination platform; it does not replace a contract or written agreement between you and the host. Confirm the final price, event time, included facilities, cancellation terms, and any check-in ID or waiver requirements directly with the host."
  },

  // HOSTING ON CITIVISER
  {
    category: "Hosting",
    question: "How do I list my property, and how much does it cost?",
    answer: "Submitting a listing is currently free, and booking commission is 0%. A separately offered promotional or lead service may have a disclosed price. New submissions are reviewed before publication. AI may assist with listing copy, but it does not verify property existence, ownership, or identity. A listing is public only after its status is published. Guests pay you directly by UPI."
  },
  {
    category: "Hosting",
    question: "As a host, how are guest payments made?",
    answer: "Citiviser does not receive or disburse guest funds. The guest transfers the quoted advance directly to the UPI ID shown at checkout; bank processing times vary. Check your own bank statement against the submitted UTR, then confirm the booking in your dashboard. Confirm only a transfer you can see: your confirmation is shown to the guest as “Payment confirmed by host”. If you cancel a confirmed booking, you owe the full confirmed advance back. Send it in your own UPI app, then record “Refund reported by host”. Do not record it before you send it, and never enter bank credentials or upload statements."
  },
  {
    category: "Hosting",
    question: "Does Civi know a host’s minimum price?",
    answer: "No. Civi has no access to a host’s private minimum price. Any midpoint is illustrative only and is not sent as an offer; the host sets and confirms the final quote and terms."
  }
];

// ── Smart Categories ──
const CATEGORIES = [
  { title: "Booking Guide", icon: CalendarCheck, desc: "Steps for a quote request and host-confirmed booking.", keyword: "reschedule" },
  { title: "UPI & Commission", icon: CreditCard, desc: "Booking commission and direct UPI to host.", keyword: "commission" },
  { title: "Listing status & trust", icon: ShieldCheck, desc: "Understand publication and review labels.", keyword: "verify" },
  { title: "Host Dashboard", icon: Home, desc: "Direct payments and listing rules.", keyword: "host" },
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
    toast.info("Citiviser is a website, not a native app-store app. On supported browsers, use the browser menu to add it to your home screen. Booking features require an internet connection.");
  };

  return (
    <div className="pb-20 font-sans">

      <section className="bg-gradient-to-br from-slate-900 via-[#0A4D92] to-[#052b54] pt-28 pb-32 px-4 relative overflow-hidden">
        <div className="max-w-4xl mx-auto text-center relative z-10">

          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 mb-6">
            <BadgeCheck className="w-4 h-4 text-green-400" />
            <span className="text-xs font-medium text-white tracking-wide uppercase">Citiviser Help Center</span>
          </div>

          <h1 className="text-4xl md:text-6xl font-black text-white tracking-tight mb-6 leading-tight">
            How can we help you <br className="hidden md:block" /> book your perfect venue?
          </h1>

          <div className="relative max-w-2xl mx-auto group">
            <div className="absolute inset-y-0 left-5 flex items-center pointer-events-none">
              <Search className="h-6 w-6 text-slate-500 group-focus-within:text-[#c2410c] transition-colors" aria-hidden="true" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 'Commission', 'Listing review', 'Jaipur farmhouses'..."
              className="w-full pl-14 pr-6 py-5 rounded-2xl bg-white shadow-2xl text-slate-800 focus:outline-none focus:ring-4 focus:ring-[#c2410c]/50 transition-all text-lg font-medium"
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
            <p className="text-slate-600 text-lg">Answers about listings, host quotes, direct payments, and support.</p>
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
                      <span className="text-micro font-bold tracking-wider text-[#c2410c] uppercase mb-1 block">{faq.category}</span>
                      <h3 className="text-lg md:text-xl font-bold text-slate-800 pr-4 leading-snug">{faq.question}</h3>
                    </div>
                    <ChevronDown className={`w-6 h-6 text-slate-500 flex-shrink-0 transition-transform duration-300 ${openFaq === idx ? 'rotate-180 text-[#0A4D92]' : ''}`} aria-hidden="true" />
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
            <div className="absolute top-0 right-0 w-64 h-64 bg-[#c2410c] rounded-full blur-[100px] opacity-20 group-hover:opacity-40 transition-opacity"></div>
            <div className="relative z-10">
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-6 backdrop-blur-md">
                <Smartphone className="w-7 h-7 text-white" />
              </div>
              <h3 className="text-2xl font-black text-white mb-3">Add Citiviser to your home screen</h3>
              <p className="text-slate-500 mb-8 leading-relaxed">Citiviser is a website with an installable web-app shell on supported browsers. There is no native app-store app, offline booking, or mobile-only discount. Bookings require internet access.</p>
            </div>
            <button
              onClick={handleAppDownloadClick}
              className="w-full py-4 bg-[#c2410c] hover:bg-[#d95a18] text-white font-black rounded-xl transition-colors shadow-lg shadow-[#c2410c]/20 active:scale-[0.98]"
            >
              How to install
            </button>
          </div>

          <div className="bg-gradient-to-br from-[#0A4D92] to-blue-700 rounded-3xl p-8 md:p-10 flex flex-col justify-between shadow-xl relative overflow-hidden">
             <div className="relative z-10">
              <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-6 backdrop-blur-md">
                <MessageCircle className="w-7 h-7 text-white" />
              </div>
              <h3 className="text-2xl font-black text-white mb-3">Still need assistance?</h3>
              <p className="text-blue-100 mb-8 leading-relaxed">Contact support through the form. Support cannot reverse direct UPI transfers or guarantee a dispute outcome; contact your bank or UPI provider about payment issues.</p>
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
