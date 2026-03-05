import type { Metadata }     from "next";
import Link                   from "next/link";
import { adminDb }            from "@/lib/firebaseAdmin";
import VenueCard              from "@/components/VenueCard";
import BlogCard               from "@/components/BlogCard";
import type { Venue, Blog }   from "@/types";
import { Search, MapPin, Shield, Zap, Star, ArrowRight } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Citiviser — Book Verified Venues & Stays Across India",
};

async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues")
      .where("status", "==", "active")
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
    const cities = new Set(venues.docs.map(d => d.data().city)).size;
    return { venues: venues.size, bookings: bookings.size, cities };
  } catch { return { venues: 0, bookings: 0, cities: 0 }; }
}

const CITIES = [
  { name: "Jaipur",      emoji: "🏰" },
  { name: "Lucknow",     emoji: "🕌" },
  { name: "Indore",      emoji: "🌆" },
  { name: "Chandigarh",  emoji: "🌳" },
  { name: "Varanasi",    emoji: "🪔" },
  { name: "Jodhpur",     emoji: "🏯" },
];

export default async function HomePage() {
  const [venues, blogs, stats] = await Promise.all([
    getFeaturedVenues(), getLatestBlogs(), getStats(),
  ]);

  return (
    <>
      {/* ── HERO ────────────────────────────────────────────────────── */}
      <section className="relative bg-gradient-to-br from-[#040d18] via-navy to-[#0b3d6e] overflow-hidden">
        {/* Grid overlay */}
        <div className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        {/* Orbs */}
        <div className="absolute top-20 right-20 w-80 h-80 bg-blue/20 rounded-full blur-[80px] pointer-events-none" />
        <div className="absolute bottom-10 left-10 w-60 h-60 bg-ember/15 rounded-full blur-[60px] pointer-events-none" />

        <div className="container relative py-24 md:py-32 text-center">
          {/* Trust pills */}
          <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
            {[["⚡","Live Platform"],["✓","AI‑Verified"],["₹","UPI‑First"],["0%","Listing Fee"]].map(([i,l])=>(
              <span key={l} className="flex items-center gap-1.5 bg-white/10 text-white/85 text-xs font-bold px-3 py-1.5 rounded-full border border-white/15 backdrop-blur-sm">
                <span className="text-blue-200">{i}</span>{l}
              </span>
            ))}
          </div>

          <h1 className="font-display font-black text-4xl md:text-6xl text-white leading-tight tracking-tight text-balance mb-5">
            Book Verified Stays &<br />
            <span className="bg-gradient-to-r from-blue-200 to-blue-300 bg-clip-text text-transparent">
              Event Venues
            </span>
          </h1>
          <p className="text-slate-300 text-lg md:text-xl max-w-2xl mx-auto mb-12 leading-relaxed">
            AI-verified farmhouses, banquet halls, resorts and conference rooms across India.
            Pay 20% advance via UPI. Instant confirmation.
          </p>

          {/* Search box */}
          <div className="bg-white rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,.28)] p-2 max-w-3xl mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-3">
                <label className="text-[0.6rem] font-black text-slate-400 uppercase tracking-widest block mb-0.5">City</label>
                <select className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none cursor-pointer">
                  <option value="">All Cities</option>
                  {CITIES.map(c => <option key={c.name}>{c.emoji} {c.name}</option>)}
                </select>
              </div>
              <div className="p-3">
                <label className="text-[0.6rem] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Venue Type</label>
                <select className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none cursor-pointer">
                  <option value="">All Types</option>
                  {["Banquet Hall","Farmhouse","Resort","Conference Room","Marriage Garden","Homestay"].map(t=><option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="p-3 flex items-end">
                <Link href="/venues" className="w-full flex items-center justify-center gap-2 py-3 px-6 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:shadow-blue-lg hover:-translate-y-0.5 transition-all text-sm">
                  <Search className="w-4 h-4" /> Search Venues
                </Link>
              </div>
            </div>
          </div>

          {/* Trending tags */}
          <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
            <span className="text-slate-400 text-xs font-semibold">Trending:</span>
            {["Farmhouse","Marriage Garden","Conference Room","Rooftop","Jaipur"].map(t=>(
              <Link key={t} href={`/venues?q=${t}`}
                className="text-xs font-bold text-white/70 bg-white/10 px-3 py-1 rounded-full border border-white/15 hover:bg-white/20 hover:text-white transition-all">
                {t}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── STATS BAR ───────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-200">
        <div className="container py-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            {[
              { label: "Verified Venues",  value: stats.venues   || "—", icon: "🏢" },
              { label: "Cities Covered",   value: stats.cities   || "—", icon: "📍" },
              { label: "Bookings Made",    value: stats.bookings || "—", icon: "📅" },
              { label: "Listing Fee",      value: "0%",                   icon: "🎉" },
            ].map(s => (
              <div key={s.label} className="flex flex-col items-center gap-1">
                <span className="text-2xl">{s.icon}</span>
                <span className="font-display font-black text-2xl text-slate-900">{s.value}</span>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEATURED VENUES ─────────────────────────────────────────── */}
      <section className="container py-20">
        <div className="flex items-center justify-between mb-10">
          <div>
            <h2 className="font-display font-black text-3xl text-slate-900">Featured Venues</h2>
            <p className="text-slate-500 mt-1">AI-verified properties across India</p>
          </div>
          <Link href="/venues" className="flex items-center gap-1.5 text-sm font-bold text-blue hover:underline">
            View all <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        {venues.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {venues.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
          </div>
        ) : (
          <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
            <p className="text-4xl mb-4">🏢</p>
            <h3 className="font-bold text-slate-700 mb-2">No venues listed yet</h3>
            <p className="text-slate-500 text-sm mb-6">Be the first to list your property.</p>
            <Link href="/host" className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all">
              List My Property — Free
            </Link>
          </div>
        )}
      </section>

      {/* ── TRUST ───────────────────────────────────────────────────── */}
      <section className="bg-white border-y border-slate-200">
        <div className="container py-20">
          <div className="text-center mb-12">
            <h2 className="font-display font-black text-3xl text-slate-900 mb-3">Why Citiviser?</h2>
            <p className="text-slate-500 max-w-xl mx-auto">Every listing is AI-verified. Every booking is protected.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: <Shield className="w-6 h-6" />, color: "bg-green-50 text-green-600", title: "AI-Verified Listings", desc: "3-layer check: content, images, compliance. Only genuine venues go live." },
              { icon: <Zap className="w-6 h-6" />,    color: "bg-blue-soft text-blue",     title: "Transparent Pricing", desc: "20% advance on booking. 80% on event day. 10% platform fee — no hidden charges." },
              { icon: <Star className="w-6 h-6" />,   color: "bg-amber-50 text-amber-500", title: "Secure UPI Payments", desc: "Peer-to-peer UPI. Your 12-digit UTR is your proof. Duplicate payments auto-rejected." },
              { icon: <MapPin className="w-6 h-6" />, color: "bg-purple-50 text-purple-600", title: "Tier 2 & 3 Cities", desc: "Focused on underserved cities where venue discovery is still broken." },
              { icon: <Shield className="w-6 h-6" />, color: "bg-red-50 text-red-500",    title: "Clear Cancellations", desc: "72+ hrs: 50% refund. 24–72 hrs: 25%. Vendor cancels: 100% back to you." },
              { icon: <Zap className="w-6 h-6" />,    color: "bg-navy/5 text-navy",        title: "Verified Reviews Only", desc: "Reviews only from confirmed bookings. Linked to UTR — unfakeable." },
            ].map(t => (
              <div key={t.title} className="p-6 rounded-2xl border border-slate-200 hover:border-blue/30 hover:shadow-card transition-all">
                <div className={`w-12 h-12 rounded-xl ${t.color} flex items-center justify-center mb-4`}>{t.icon}</div>
                <h3 className="font-bold text-slate-900 mb-2">{t.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{t.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CITY EXPLORER ───────────────────────────────────────────── */}
      <section className="container py-20">
        <div className="text-center mb-10">
          <h2 className="font-display font-black text-3xl text-slate-900 mb-3">Explore by City</h2>
          <p className="text-slate-500">Verified venues in India&apos;s fastest-growing cities</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {CITIES.map(c => (
            <Link key={c.name} href={`/venues?city=${c.name}`}
              className="flex flex-col items-center gap-2 p-5 bg-white rounded-2xl border border-slate-200 hover:border-blue/40 hover:shadow-card hover:-translate-y-1 transition-all group">
              <span className="text-3xl">{c.emoji}</span>
              <span className="text-sm font-bold text-slate-800 group-hover:text-blue transition-colors">{c.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── BLOG ────────────────────────────────────────────────────── */}
      {blogs.length > 0 && (
        <section className="bg-white border-t border-slate-200">
          <div className="container py-20">
            <div className="flex items-center justify-between mb-10">
              <div>
                <h2 className="font-display font-black text-3xl text-slate-900">From the Blog</h2>
                <p className="text-slate-500 mt-1">AI-verified guides for venues, events &amp; travel</p>
              </div>
              <Link href="/blog" className="flex items-center gap-1.5 text-sm font-bold text-blue hover:underline">
                All posts <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
            </div>
          </div>
        </section>
      )}

      {/* ── HOST CTA ────────────────────────────────────────────────── */}
      <section className="container py-20">
        <div className="relative bg-gradient-to-br from-navy to-[#0b3d6e] rounded-3xl p-10 md:p-16 text-center overflow-hidden">
          <div className="absolute inset-0 opacity-[0.05]"
            style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />
          <div className="relative">
            <h2 className="font-display font-black text-3xl md:text-4xl text-white mb-4 text-balance">
              List your property.<br />Start earning from day one.
            </h2>
            <p className="text-slate-300 text-lg mb-8 max-w-xl mx-auto">Free to list. Live in 24 hours. Real-time booking alerts. 10% commission only when you earn.</p>
            <Link href="/host"
              className="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:shadow-[0_12px_30px_rgba(242,107,33,.45)] hover:-translate-y-1 transition-all text-base">
              List My Property — Free →
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
