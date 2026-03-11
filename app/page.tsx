// app/page.tsx — Citiviser Universal AI Homepage
import type { Metadata } from "next";
import Link from "next/link";
import { adminDb } from "@/lib/firebaseAdmin";
import VenueCard from "@/components/VenueCard";
import BlogCard from "@/components/BlogCard";
import HeroSection from "@/components/HeroSection";
import PersonalizedFeed from "@/components/PersonalizedFeed";
import RecentlyViewedBar from "@/components/RecentlyViewedBar";
import SchemaBuilder from "@/components/SchemaBuilder";
import PWAInstallBanner from "@/components/PWAInstallBanner"; 
import type { Venue, Blog } from "@/types";
import { ShieldCheck, Zap, Star, ArrowRight, Building2, Search, CheckCircle2, MapPin, Globe, Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";

// ── 1. NATIONWIDE SEO & AEO METADATA ────────────────────────────────────────
export const metadata: Metadata = {
  title: "Citiviser — India's Most Trusted AI-Verified Venue Platform",
  description: "Book verified banquet halls, farmhouses, and resorts across India. AI-checked listings with 0% commission and zero hidden fees.",
  alternates: { canonical: "https://citiviser.vercel.app" },
};

// ── 2. DATA FETCHING ────────────────────────────────────────────────────────
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues").where("status", "==", "active").where("aiVerified", "==", true).orderBy("bookingCount", "desc").limit(6).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch { return []; }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs").where("status", "==", "published").orderBy("publishedAt", "desc").limit(3).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch { return []; }
}

async function getStats() {
  try {
    const [v, b] = await Promise.all([adminDb.collection("venues").get(), adminDb.collection("bookings").get()]);
    return { venues: v.size, bookings: b.size };
  } catch { return { venues: 0, bookings: 0 }; }
}

// ── 3. MAIN COMPONENT ───────────────────────────────────────────────────────
export default async function HomePage() {
  const [venues, blogs, stats] = await Promise.all([getFeaturedVenues(), getLatestBlogs(), getStats()]);

  return (
    <main className="min-h-screen bg-white">
      <PWAInstallBanner />
      <SchemaBuilder type="home" />

      {/* ── HERO & PERSONALIZATION ── */}
      <HeroSection venueCount={stats.venues} bookingCount={stats.bookings} />
      
      <div className="bg-slate-50 border-b border-slate-200">
        <RecentlyViewedBar />
        <PersonalizedFeed />
      </div>

      {/* ── UNIVERSAL DISCOVERY: CATEGORY-BASED (No specific cities) ── */}
      <section className="py-12 bg-white">
        <div className="container max-w-7xl mx-auto px-4">
          <div className="flex items-center gap-2 mb-6 text-[#0A4D92]">
            <Globe className="w-5 h-5" />
            <h2 className="font-black text-sm uppercase tracking-widest">Explore Across India</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { name: 'Metropolitan Hubs', icon: <Building2 className="w-4 h-4"/>, query: 'metro' },
              { name: 'Heritage Retreats', icon: <ShieldCheck className="w-4 h-4"/>, query: 'heritage' },
              { name: 'Nature & Stays', icon: <MapPin className="w-4 h-4"/>, query: 'nature' },
              { name: 'Tier 2 & 3 Cities', icon: <Sparkles className="w-4 h-4"/>, query: 'regional' }
            ].map(cat => (
              <Link key={cat.name} href={`/venues?category=${cat.query}`} className="group relative h-32 rounded-3xl overflow-hidden bg-slate-900 shadow-lg border border-slate-800">
                <div className="absolute inset-0 bg-gradient-to-br from-[#0A4D92]/40 to-black/90 z-10" />
                <div className="absolute inset-0 flex flex-col justify-end p-5 z-20">
                  <div className="text-white/40 mb-2">{cat.icon}</div>
                  <p className="text-white font-black text-base leading-tight group-hover:translate-x-1 transition-transform">{cat.name}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEATURED VENUES ── */}
      <section className="container max-w-7xl mx-auto px-4 py-20">
        <div className="flex items-end justify-between mb-10 flex-wrap gap-3">
          <div>
            <p className="text-xs font-black text-[#0A4D92] uppercase tracking-widest mb-1">AI-Verified Selections</p>
            <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900">Premium Listings</h2>
          </div>
          <Link href="/venues" className="flex items-center gap-1.5 text-sm font-bold text-[#0A4D92] hover:underline">
            View All Venues <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {venues.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {venues.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
          </div>
        ) : (
          <div className="text-center py-24 bg-slate-50 rounded-[3rem] border border-slate-200">
            <Building2 className="w-16 h-16 text-slate-300 mx-auto mb-4" />
            <h3 className="font-black text-2xl text-slate-900">First venues launching soon</h3>
            <p className="text-slate-500 mb-8 max-w-xs mx-auto">Be the first to list your property for free on India's trusted platform.</p>
            <Link href="/host" className="px-8 py-4 bg-[#0A4D92] text-white font-black rounded-2xl shadow-xl hover:-translate-y-1 transition-all">List Your Property</Link>
          </div>
        )}
      </section>

      {/* ── EEAT: TRUST SECTION (Nationwide Focus) ── */}
      <section className="bg-slate-900 py-24 text-white overflow-hidden relative">
        <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none" style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="container max-w-7xl mx-auto px-4 relative z-10">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-black mb-6">Built for Trust</h2>
            <p className="text-slate-400 max-w-2xl mx-auto">Providing a safe, verified marketplace for venues across every state in India.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 text-center">
            {[
              { icon: <Search />, title: "Image Fraud Detection", desc: "Our AI ensures that the property you see online is the property you get in person." },
              { icon: <CheckCircle2 />, title: "Digital Compliance", desc: "Automatic verification of legal documents to ensure every venue is fully authorized." },
              { icon: <Zap />, title: "Instant Transparency", desc: "Clear 20/80 payment split and zero hidden platform fees for all bookings." }
            ].map(step => (
              <div key={step.title} className="flex flex-col items-center">
                <div className="w-16 h-16 rounded-2xl bg-[#0A4D92] flex items-center justify-center mb-6 shadow-2xl">{step.icon}</div>
                <h3 className="text-xl font-bold mb-3">{step.title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── UNIVERSAL FAQ (AEO Optimization) ── */}
      <section className="py-24 bg-white">
        <div className="container max-w-4xl mx-auto px-4">
          <h2 className="text-3xl font-black text-center mb-12">Frequently Asked Questions</h2>
          <div className="grid grid-cols-1 gap-4">
            {[
              { q: "Is Citiviser available in my city?", a: "Yes! Citiviser is expanding across all Tier 1, 2, and 3 cities in India. Our mission is to verify every quality venue nationwide." },
              { q: "What does 'AI-Verified' mean?", a: "It means our algorithms have cross-checked the listing for image authenticity, price fairness, and host reliability." },
              { q: "Can I book for any type of event?", a: "Absolutely. From weddings and corporate meets to private parties and staycations, we cover all event needs." }
            ].map(faq => (
              <div key={faq.q} className="p-8 bg-slate-50 rounded-3xl border border-slate-100">
                <p className="font-black text-[#0A4D92] mb-3 text-lg">{faq.q}</p>
                <p className="text-slate-600 text-base leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOSTING CTA ── */}
      <section className="container max-w-7xl mx-auto px-4 pb-20">
        <div className="bg-gradient-to-br from-[#0A4D92] to-blue-900 rounded-[3rem] p-12 md:p-24 text-center text-white relative overflow-hidden shadow-2xl">
          <h2 className="text-4xl md:text-6xl font-black mb-6 leading-tight">Join India's Most Trusted<br/><span className="text-blue-200">Venue Network.</span></h2>
          <p className="text-blue-100 text-lg mb-12 max-w-2xl mx-auto">Get your property AI-verified and reach guests nationwide. Free listing, zero commission.</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/host" className="px-10 py-5 bg-[#F26B21] text-white font-black rounded-2xl shadow-2xl hover:scale-105 transition-transform">List Property — Free</Link>
            <Link href="/venues" className="px-10 py-5 border-2 border-white/20 font-black rounded-2xl hover:bg-white/10 transition-colors text-white">Explore Venues</Link>
          </div>
        </div>
      </section>
    </main>
  );
      }

