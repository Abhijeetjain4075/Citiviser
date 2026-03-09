import type { Metadata }  from "next";
import Link               from "next/link";
import { adminDb }        from "@/lib/firebaseAdmin";
import VenueCard          from "@/components/VenueCard";
import BlogCard           from "@/components/BlogCard";
import HeroSection        from "@/components/HeroSection";
import PersonalizedFeed   from "@/components/PersonalizedFeed";
import type { Venue, Blog } from "@/types";
import { ShieldCheck, Zap, Star, ArrowRight, Building2 } from "lucide-react";
import SchemaBuilder from '@/components/SchemaBuilder';

const TRUST_FEATURES = [
  {
    title: "100% AI-Verified",
    icon: <ShieldCheck className="w-6 h-6" />,
    bg: "bg-blue-50",
    color: "text-[#0A4D92]" // Your brand blue
  },
  {
    title: "Zero Platform Fees",
    icon: <Zap className="w-6 h-6" />,
    bg: "bg-orange-50",
    color: "text-[#F26B21]" // Your brand orange
  },
  {
    title: "Direct UPI Payments",
    icon: <Building2 className="w-6 h-6" />,
    bg: "bg-emerald-50",
    color: "text-emerald-600"
  }
];


export default function HomePage() {
  return (
    <div className="min-h-screen">
      <SchemaBuilder type="home" />
      {/* Your beautiful home page UI goes here */}
    </div>
  );
}

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Citiviser — Book Verified Venues & Stays Across India",
  description: "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues.",
};

async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues")
      .where("status",     "==", "active")
      .where("aiVerified", "==", true)
      .orderBy("bookingCount", "desc")
      .limit(6).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch { return []; }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(3).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch { return []; }
}

async function getStats() {
  try {
    const [venues, bookings] = await Promise.all([
      adminDb.collection("venues").where("status", "==", "active").get(),
      adminDb.collection("bookings").get(),
    ]);
    return { venues: venues.size, bookings: bookings.size };
  } catch { return { venues: 0, bookings: 0 }; }
}

const TRUST_FEATURES = [
  {
    icon:  <ShieldCheck className="w-6 h-6" />,
    color: "text-green-600",
    bg:    "bg-green-50",
    title: "AI-Verified Listings",
    desc:  "Every venue passes a 3-layer AI check — content, images, and compliance. Only genuine properties go live.",
  },
  {
    icon:  <Zap className="w-6 h-6" />,
    color: "text-blue",
    bg:    "bg-blue-soft",
    title: "Transparent Pricing",
    desc:  "20% advance on booking. 80% on the event day. 10% platform fee — all shown upfront, no surprises.",
  },
  {
    icon:  <Star className="w-6 h-6" />,
    color: "text-amber-500",
    bg:    "bg-amber-50",
    title: "Real Reviews Only",
    desc:  "Reviews are linked to confirmed bookings via UTR. Every rating is from someone who actually attended.",
  },
];

export default async function HomePage() {
  const [venues, blogs, stats] = await Promise.all([
    getFeaturedVenues(), getLatestBlogs(), getStats(),
  ]);

  return (
    <>
      {/* ── 1. HERO ──────────────────────────────────────────────────── */}
      <HeroSection venueCount={stats.venues} bookingCount={stats.bookings} />

      {/* ── 2. STATS BAR ─────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-200">
        <div className="container py-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {[
              { label: "Verified Venues",  value: stats.venues   || "—", icon: "🏢" },
              { label: "Happy Bookings",   value: stats.bookings || "—", icon: "🎉" },
              { label: "Listing Fee",      value: "0%",                  icon: "✨" },
              { label: "Quality Standard",value: "AI",                  icon: "🤖" },
            ].map(s => (
              <div key={s.label} className="flex flex-col items-center gap-1.5">
                <span className="text-3xl">{s.icon}</span>
                <span className="font-display font-black text-3xl text-slate-900">{s.value}</span>
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 3. PERSONALISED FEED ─────────────────────────────────────── */}
      <PersonalizedFeed />

      {/* ── 4. FEATURED VENUES ──────────────────────────────────────── */}
      <section className="container py-20">
        <div className="flex items-end justify-between mb-10 flex-wrap gap-3">
          <div>
            <p className="text-xs font-black text-blue uppercase tracking-widest mb-1">Handpicked for You</p>
            <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900">Featured Venues</h2>
            <p className="text-slate-500 mt-1.5">Every listing triple-checked by AI before going live</p>
          </div>
          <Link href="/venues" className="flex items-center gap-1.5 text-sm font-bold text-blue hover:underline">
            Browse all venues <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {venues.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {venues.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-3xl border border-slate-200">
            <div className="w-20 h-20 bg-blue-soft rounded-2xl flex items-center justify-center mx-auto mb-5">
              <Building2 className="w-10 h-10 text-blue/50" />
            </div>
            <h3 className="font-display font-bold text-xl text-slate-700 mb-2">First venues coming soon</h3>
            <p className="text-slate-500 text-sm mb-8 max-w-xs mx-auto">
              Be among the first to list your property and get premium visibility at launch.
            </p>
            <Link href="/host"
              className="inline-flex items-center gap-2 px-7 py-3.5 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all">
              List My Property — Free
            </Link>
          </div>
        )}
      </section>

      {/* ── 5. WHY CITIVISER ─────────────────────────────────────────── */}
      <section className="bg-white border-y border-slate-200">
        <div className="container py-20">
          <div className="text-center mb-12">
            <p className="text-xs font-black text-blue uppercase tracking-widest mb-2">Built Different</p>
            <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900 mb-3">
              Why Choose Citiviser?
            </h2>
            <p className="text-slate-500 max-w-md mx-auto">
              Every listing is AI-verified. Every booking is protected. Every review is real.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {TRUST_FEATURES.map(f => (
              <div key={f.title}
                className="relative p-8 rounded-2xl border border-slate-200 hover:border-blue/30 hover:shadow-card-hover hover:-translate-y-1 transition-all group overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-blue/0 to-blue/3 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl" />
                <div className={`relative w-12 h-12 rounded-xl ${f.bg} ${f.color} flex items-center justify-center mb-5`}>
                  {f.icon}
                </div>
                <h3 className="relative font-bold text-lg text-slate-900 mb-2">{f.title}</h3>
                <p className="relative text-sm text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6. BLOG ──────────────────────────────────────────────────── */}
      {blogs.length > 0 && (
        <section className="container py-20">
          <div className="flex items-end justify-between mb-10 flex-wrap gap-3">
            <div>
              <p className="text-xs font-black text-blue uppercase tracking-widest mb-1">Insights &amp; Guides</p>
              <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900">From the Blog</h2>
              <p className="text-slate-500 mt-1.5">AI-verified guides for venues, events &amp; planning</p>
            </div>
            <Link href="/blog" className="flex items-center gap-1.5 text-sm font-bold text-blue hover:underline">
              All posts <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
          </div>
        </section>
      )}

      {/* ── 7. HOST CTA ──────────────────────────────────────────────── */}
      <section className="container pb-20">
        <div className="relative bg-gradient-to-br from-navy via-[#0c2d4e] to-[#0a3460] rounded-3xl overflow-hidden">
          <div className="absolute inset-0 opacity-[0.04] pointer-events-none"
            style={{
              backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
              backgroundSize: "36px 36px",
            }} />
          <div className="absolute -right-20 -top-20 w-64 h-64 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(11,74,125,.25) 0%, transparent 70%)" }} />
          <div className="absolute -left-10 bottom-0 w-48 h-48 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(242,107,33,.12) 0%, transparent 70%)" }} />

          <div className="relative px-8 md:px-16 py-16 md:py-20 text-center">
            <p className="text-xs font-black text-ember uppercase tracking-widest mb-4">For Property Owners</p>
            <h2 className="font-display font-black text-3xl md:text-5xl text-white mb-4 text-balance leading-tight">
              List your property.
              <br />
              <span className="text-slate-300">Start earning from day one.</span>
            </h2>
            <p className="text-slate-400 text-lg mb-10 max-w-lg mx-auto leading-relaxed">
              Free to list. Live in 24 hours. Real-time booking alerts. 10% commission only when you earn.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href="/host"
                className="group flex items-center gap-2.5 px-9 py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-2xl shadow-ember hover:shadow-[0_14px_36px_rgba(242,107,33,.5)] hover:-translate-y-1 transition-all text-base w-full sm:w-auto justify-center">
                List My Property — Free
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </Link>
              <Link href="/venues"
                className="flex items-center gap-2 px-9 py-4 border border-white/20 text-white/80 font-bold rounded-2xl hover:bg-white/8 hover:-translate-y-1 transition-all text-base w-full sm:w-auto justify-center">
                Browse as Guest
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
