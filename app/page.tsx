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

// Data Fetching with Safety Fallbacks
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues")
      .where("status", "==", "active")
      .where("aiVerified", "==", true)
      .orderBy("bookingCount", "desc")
      .limit(6).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch (error) {
    console.error("Venue Fetch Failed:", error);
    return [];
  }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(3).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch (error) {
    console.error("Blog Fetch Failed:", error);
    return [];
  }
}

async function getStats() {
  try {
    const [venues, bookings] = await Promise.all([
      adminDb.collection("venues").where("status", "==", "active").get(),
      adminDb.collection("bookings").get(),
    ]);
    const cities = new Set(venues.docs.map(d => d.data().city)).size;
    return { venues: venues.size, bookings: bookings.size, cities };
  } catch { 
    return { venues: 0, bookings: 0, cities: 0 };
  }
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
  // Promise.allSettled ensures that if one service (like stats) fails, 
  // the rest of the page still loads perfectly.
  const results = await Promise.allSettled([
    getFeaturedVenues(), 
    getLatestBlogs(), 
    getStats(),
  ]);

  const venues = results[0].status === 'fulfilled' ? results[0].value : [];
  const blogs = results[1].status === 'fulfilled' ? results[1].value : [];
  const stats = results[2].status === 'fulfilled' ? results[2].value : { venues: 0, bookings: 0, cities: 0 };

  return (
    <div className="min-h-screen bg-slate-50/30">
      {/* ── HERO ────────────────────────────────────────────────────── */}
      <section className="relative bg-gradient-to-br from-[#040d18] via-navy to-[#0b3d6e] overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="absolute top-20 right-20 w-80 h-80 bg-blue/20 rounded-full blur-[80px] pointer-events-none" />
        <div className="absolute bottom-10 left-10 w-60 h-60 bg-ember/15 rounded-full blur-[60px] pointer-events-none" />

        <div className="container relative py-24 md:py-32 text-center px-4">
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
            AI-verified farmhouses, banquet halls, resorts and conference rooms across India. Pay 20% advance via UPI. Instant confirmation.
          </p>

          <div className="bg-white rounded-3xl shadow-[0_24px_60px_rgba(0,0,0,.28)] p-2 max-w-3xl mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-4">
                <label className="text-[0.6rem] font-black text-slate-400 uppercase tracking-widest block mb-1">City</label>
                <select className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none cursor-pointer">
                  <option value="">All Cities</option>
                  {CITIES.map(c => <option key={c.name}>{c.emoji} {c.name}</option>)}
                </select>
              </div>
              <div className="p-4">
                <label className="text-[0.6rem] font-black text-slate-400 uppercase tracking-widest block mb-1">Venue Type</label>
                <select className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none cursor-pointer">
                  <option value="">All Types</option>
                  {["Banquet Hall","Farmhouse","Resort","Conference Room","Marriage Garden","Homestay"].map(t=><option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="p-3 flex items-center">
                <Link href="/venues" className="w-full flex items-center justify-center gap-2 py-4 px-6 bg-blue-600 text-white font-black rounded-2xl shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all text-sm uppercase tracking-wider">
                  <Search className="w-4 h-4" /> Search
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── STATS BAR ───────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-200">
        <div className="container py-8 px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {[
              { label: "Verified Venues",  value: stats.venues,   icon: "🏢" },
              { label: "Cities Covered",   value: stats.cities,   icon: "📍" },
              { label: "Bookings Made",    value: stats.bookings, icon: "📅" },
              { label: "Listing Fee",      value: "0%",           icon: "🎉" },
            ].map(s => (
              <div key={s.label} className="flex flex-col items-center gap-1">
                <span className="text-2xl mb-1">{s.icon}</span>
                <span className="font-display font-black text-3xl text-slate-900">{s.value || "—"}</span>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEATURED VENUES ─────────────────────────────────────────── */}
      <section className="container py-24 px-4">
        <div className="flex items-end justify-between mb-12">
          <div>
            <h2 className="font-display font-black text-4xl text-slate-900 tracking-tight">Featured Venues</h2>
            <p className="text-slate-500 mt-2 text-lg font-medium">Top-rated AI-verified properties across India</p>
          </div>
          <Link href="/venues" className="hidden md:flex items-center gap-1.5 text-sm font-black text-blue-600 hover:underline uppercase tracking-widest">
            View all <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        
        {venues.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {venues.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-[2.5rem] border border-dashed border-slate-200 shadow-sm">
            <p className="text-5xl mb-6">🏢</p>
            <h3 className="font-black text-slate-800 text-xl mb-2 tracking-tight">Expansion in Progress</h3>
            <p className="text-slate-500 text-sm max-w-xs mx-auto mb-8 font-medium">Our AI agents are currently verifying new venues in your area.</p>
            <Link href="/host" className="inline-flex items-center gap-2 px-8 py-3.5 bg-blue-600 text-white font-black rounded-2xl shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all">
              List Your Property — Free
            </Link>
          </div>
        )}
      </section>

      {/* ── BLOG SECTION ────────────────────────────────────────────── */}
      {blogs.length > 0 && (
        <section className="bg-white border-y border-slate-100">
          <div className="container py-24 px-4">
            <div className="flex items-end justify-between mb-12">
              <div>
                <h2 className="font-display font-black text-4xl text-slate-900 tracking-tight">From the Blog</h2>
                <p className="text-slate-500 mt-2 text-lg font-medium">Expert guides for venues, events & travel</p>
              </div>
              <Link href="/blog" className="hidden md:flex items-center gap-1.5 text-sm font-black text-blue-600 hover:underline uppercase tracking-widest">
                All posts <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
            </div>
          </div>
        </section>
      )}

      {/* ── WHY CITIVISER (TRUST) ───────────────────────────────────── */}
      <section className="container py-24 px-4">
        <div className="text-center mb-16">
          <h2 className="font-display font-black text-4xl text-slate-900 mb-4 tracking-tight">Why Choose Citiviser?</h2>
          <p className="text-slate-500 text-lg max-w-xl mx-auto font-medium leading-relaxed">Every listing is AI-verified. Every booking is protected by our trust guarantee.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {[
            { icon: <Shield />, color: "bg-blue-50 text-blue-600", title: "AI-Verified Listings", desc: "Our agents perform a 3-layer check on content, images, and local compliance before any venue goes live." },
            { icon: <Zap />,    color: "bg-amber-50 text-amber-600", title: "Transparent Pricing", desc: "Pay only a 20% advance via UPI for instant confirmation. Zero hidden service fees for guests." },
            { icon: <Star />,   color: "bg-green-50 text-green-600", title: "UTR-Linked Reviews", desc: "Review authenticity is guaranteed. We only allow feedback from guests with verified UPI transaction IDs." },
          ].map(t => (
            <div key={t.title} className="p-8 rounded-[2rem] bg-white border border-slate-100 hover:border-blue-200 hover:shadow-xl transition-all group">
              <div className={`w-14 h-14 rounded-2xl ${t.color} flex items-center justify-center mb-6 shadow-sm group-hover:scale-110 transition-transform`}>{t.icon}</div>
              <h3 className="font-black text-slate-900 text-xl mb-3 tracking-tight">{t.title}</h3>
              <p className="text-slate-500 text-sm leading-relaxed font-medium">{t.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── HOST CTA ────────────────────────────────────────────────── */}
      <section className="container py-12 px-4 mb-20">
        <div className="relative bg-gradient-to-br from-slate-900 via-blue-900 to-blue-800 rounded-[3rem] p-12 md:p-20 text-center overflow-hidden shadow-2xl">
          <div className="absolute inset-0 opacity-[0.05]"
            style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />
          <div className="relative">
            <h2 className="font-display font-black text-4xl md:text-5xl text-white mb-6 text-balance tracking-tight">
              List your property.<br />Start earning today.
            </h2>
            <p className="text-blue-100 text-lg mb-12 max-w-xl mx-auto opacity-90 font-medium">
              Join India's fastest-growing verified venue network. Zero listing fees. Live in 24 hours. 10% commission only when you earn.
            </p>
            <Link href="/host" className="inline-flex items-center gap-3 px-10 py-5 bg-white text-blue-900 font-black rounded-2xl shadow-xl hover:bg-blue-50 hover:-translate-y-1 transition-all text-lg uppercase tracking-wider">
              List My Property Free <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
