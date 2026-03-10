// app/page.tsx — Citiviser Homepage
// ─────────────────────────────────────────────────────────────────────────────
import type { Metadata }  from "next";
import Link               from "next/link";
import { adminDb }        from "@/lib/firebaseAdmin";
import VenueCard          from "@/components/VenueCard";
import BlogCard           from "@/components/BlogCard";
import HeroSection        from "@/components/HeroSection";
import PersonalizedFeed   from "@/components/PersonalizedFeed";
import RecentlyViewedBar  from "@/components/RecentlyViewedBar";
import SchemaBuilder      from "@/components/SchemaBuilder";
import type { Venue, Blog } from "@/types";
import { ShieldCheck, Zap, Star, ArrowRight, Building2 } from "lucide-react";

// ── 1. PAGE CONFIG & METADATA ─────────────────────────────────────────────
export const dynamic = "force-dynamic"; // Ensures the homepage always fetches fresh data

export const metadata: Metadata = {
  title: "Citiviser — Book Verified Venues & Stays Across India",
  description: "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues.",
};

// ── 2. DATA FETCHING (Server-Side via Firebase Admin) ─────────────────────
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

// ── 3. MAIN PAGE COMPONENT ────────────────────────────────────────────────
export default async function HomePage() {
  // Fetch all data in parallel for maximum speed
  const [venues, blogs, stats] = await Promise.all([
    getFeaturedVenues(), getLatestBlogs(), getStats(),
  ]);

  // FIX: Kept inside the component to prevent Next.js 15 Server Component errors with module-level JSX
  const TRUST_FEATURES = [
    {
      icon:  <ShieldCheck className="w-6 h-6" />,
      color: "text-[#0A4D92]", // Citiviser Brand Blue
      bg:    "bg-blue-50",
      title: "AI-Verified Listings",
      desc:  "Every venue passes a 3-layer AI check — content, images, and compliance. Only genuine properties go live.",
    },
    {
      icon:  <Zap className="w-6 h-6" />,
      color: "text-[#F26B21]", // Citiviser Brand Orange
      bg:    "bg-orange-50",
      title: "Transparent Pricing",
      desc:  "20% advance on booking. 80% on the event day. Zero platform fees — all shown upfront, no surprises.",
    },
    {
      icon:  <Star className="w-6 h-6" />,
      color: "text-amber-500",
      bg:    "bg-amber-50",
      title: "Real Reviews Only",
      desc:  "Reviews are linked to confirmed bookings via UTR. Every rating is from someone who actually attended.",
    },
  ];

  return (
    <main className="min-h-screen bg-slate-50">
      {/* 🤖 AEO/GEO Schema Injection */}
      <SchemaBuilder type="home" />

      {/* ── HERO SECTION ───────────────────────────────────────────────── */}
      <HeroSection venueCount={stats.venues} bookingCount={stats.bookings} />

      {/* ── STATS BAR ──────────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-200">
        <div className="container max-w-7xl mx-auto px-4 py-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {[
              { label: "Verified Venues",  value: stats.venues ?? "—", icon: "🏢" },
              { label: "Happy Bookings",   value: stats.bookings ?? "—", icon: "🎉" },
              { label: "Listing Fee",      value: "0%",                  icon: "✨" },
              { label: "Quality Standard", value: "AI",                  icon: "🤖" },
            ].map(s => (
              <div key={s.label} className="flex flex-col items-center gap-1.5">
                <span className="text-3xl mb-2">{s.icon}</span>
                <span className="font-display font-black text-3xl text-slate-900">{s.value}</span>
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PERSONALISED FEED & RECENTLY VIEWED ──────────────────────── */}
      <div className="bg-slate-50">
        <RecentlyViewedBar />
        <PersonalizedFeed />
      </div>

      {/* ── FEATURED VENUES ──────────────────────────────────────────── */}
      <section className="container max-w-7xl mx-auto px-4 py-20">
        <div className="flex items-end justify-between mb-10 flex-wrap gap-3">
          <div>
            <p className="text-xs font-black text-[#0A4D92] uppercase tracking-widest mb-1">Handpicked for You</p>
            <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900">Featured Venues</h2>
            <p className="text-slate-500 mt-1.5">Every listing triple-checked by AI before going live</p>
          </div>
          <Link href="/venues" className="flex items-center gap-1.5 text-sm font-bold text-[#0A4D92] hover:underline">
            Browse all venues <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {venues.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {venues.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-3xl border border-slate-200 shadow-sm">
            <div className="w-20 h-20 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-5">
              <Building2 className="w-10 h-10 text-[#0A4D92]/50" />
            </div>
            <h3 className="font-display font-bold text-xl text-slate-700 mb-2">First venues coming soon</h3>
            <p className="text-slate-500 text-sm mb-8 max-w-xs mx-auto">
              Be among the first to list your property and get premium visibility at launch.
            </p>
            <Link href="/host"
              className="inline-flex items-center gap-2 px-7 py-3.5 bg-gradient-to-r from-[#0A4D92] to-blue-600 text-white font-bold rounded-xl shadow-lg hover:-translate-y-0.5 transition-all">
              List My Property — Free
            </Link>
          </div>
        )}
      </section>

      {/* ── WHY CITIVISER ────────────────────────────────────────────── */}
      <section className="bg-white border-y border-slate-200">
        <div className="container max-w-7xl mx-auto px-4 py-20">
          <div className="text-center mb-12">
            <p className="text-xs font-black text-[#0A4D92] uppercase tracking-widest mb-2">Built Different</p>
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
                className="relative p-8 rounded-3xl border border-slate-200 hover:border-blue-200 hover:shadow-xl hover:-translate-y-1 transition-all group overflow-hidden bg-white">
                <div className={`relative w-14 h-14 rounded-2xl ${f.bg} ${f.color} flex items-center justify-center mb-6`}>
                  {f.icon}
                </div>
                <h3 className="relative font-bold text-xl text-slate-900 mb-3">{f.title}</h3>
                <p className="relative text-base text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── BLOG ───────────────────────────────────────────────────────── */}
      {blogs.length > 0 && (
        <section className="container max-w-7xl mx-auto px-4 py-20">
          <div className="flex items-end justify-between mb-10 flex-wrap gap-3">
            <div>
              <p className="text-xs font-black text-[#0A4D92] uppercase tracking-widest mb-1">Insights &amp; Guides</p>
              <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900">From the Blog</h2>
              <p className="text-slate-500 mt-1.5">AI-verified guides for venues, events &amp; planning</p>
            </div>
            <Link href="/blog" className="flex items-center gap-1.5 text-sm font-bold text-[#0A4D92] hover:underline">
              All posts <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
          </div>
        </section>
      )}

      {/* ── HOST CTA ───────────────────────────────────────────────────── */}
      <section className="container max-w-7xl mx-auto px-4 pb-20">
        <div className="relative bg-gradient-to-br from-slate-900 via-[#0c2d4e] to-[#0A4D92] rounded-[2.5rem] overflow-hidden shadow-2xl">
          <div className="absolute inset-0 opacity-[0.04] pointer-events-none"
            style={{
              backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
              backgroundSize: "36px 36px",
            }} />
          <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(242,107,33,.25) 0%, transparent 70%)" }} />
          <div className="absolute -left-10 bottom-0 w-64 h-64 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(10,77,146,.4) 0%, transparent 70%)" }} />

          <div className="relative px-8 md:px-16 py-16 md:py-24 text-center">
            <p className="text-sm font-black text-[#F26B21] uppercase tracking-widest mb-4">For Property Owners</p>
            <h2 className="font-display font-black text-4xl md:text-5xl lg:text-6xl text-white mb-6 text-balance leading-tight">
              List your property.
              <br />
              <span className="text-blue-200">Start earning from day one.</span>
            </h2>
            <p className="text-blue-100/80 text-lg md:text-xl mb-12 max-w-2xl mx-auto leading-relaxed">
              Free to list. Live in 24 hours. Real-time booking alerts. Pay zero commission on your first 5 bookings.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href="/host"
                className="group flex items-center gap-2.5 px-9 py-4 bg-[#F26B21] text-white font-bold rounded-2xl shadow-lg hover:shadow-[0_14px_36px_rgba(242,107,33,.4)] hover:-translate-y-1 transition-all text-base w-full sm:w-auto justify-center">
                List My Property — Free
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </Link>
              <Link href="/venues"
                className="flex items-center gap-2 px-9 py-4 border-2 border-white/20 text-white font-bold rounded-2xl hover:bg-white/10 hover:-translate-y-1 transition-all text-base w-full sm:w-auto justify-center">
                Browse as Guest
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
        }
            
