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

// --- DATA HELPERS (With Safety) ---
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues")
      .where("status", "==", "active")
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
    const [v, b] = await Promise.all([
      adminDb.collection("venues").where("status", "==", "active").get(),
      adminDb.collection("bookings").get(),
    ]);
    const cities = new Set(v.docs.map(d => d.data().city)).size;
    return { venues: v.size, bookings: b.size, cities };
  } catch { return { venues: 0, bookings: 0, cities: 0 }; }
}

const CITIES = [
  { name: "Jaipur", emoji: "🏰" }, { name: "Lucknow", emoji: "🕌" },
  { name: "Indore", emoji: "🌆" }, { name: "Chandigarh", emoji: "🌳" },
  { name: "Varanasi", emoji: "🪔" }, { name: "Jodhpur", emoji: "🏯" },
];

export default async function HomePage() {
  const [vRes, bRes, sRes] = await Promise.allSettled([
    getFeaturedVenues(), getLatestBlogs(), getStats()
  ]);

  const venues = vRes.status === 'fulfilled' ? vRes.value : [];
  const blogs = bRes.status === 'fulfilled' ? bRes.value : [];
  const stats = sRes.status === 'fulfilled' ? sRes.value : { venues: 0, bookings: 0, cities: 0 };

  return (
    <>
      {/* ── HERO & SEARCH ────────────────────────────────────────── */}
      <section className="relative bg-gradient-to-br from-[#040d18] via-navy to-[#0b3d6e] py-24 md:py-32 overflow-hidden">
        <div className="container relative z-10 text-center px-4">
          <h1 className="font-display font-black text-4xl md:text-6xl text-white mb-6 leading-tight tracking-tight">
            Book Verified Stays &<br />
            <span className="text-blue-300 italic">Event Venues</span>
          </h1>
          <p className="text-slate-300 text-lg md:text-xl max-w-2xl mx-auto mb-12">
            AI-verified farmhouses, resorts and halls across India. Pay 20% via UPI.
          </p>

          {/* Search Box */}
          <div className="bg-white rounded-3xl shadow-2xl p-2 max-w-3xl mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
              <div className="p-4 text-left">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">City</label>
                <select className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none">
                  <option value="">All Cities</option>
                  {CITIES.map(c => <option key={c.name}>{c.emoji} {c.name}</option>)}
                </select>
              </div>
              <div className="p-4 text-left">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Type</label>
                <select className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none">
                  <option value="">All Types</option>
                  {["Farmhouse","Resort","Banquet Hall"].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="p-3 flex items-center">
                <Link href="/venues" className="w-full py-4 bg-blue-600 text-white font-black rounded-2xl flex items-center justify-center gap-2 text-sm uppercase">
                  <Search className="w-4 h-4" /> Search
                </Link>
              </div>
            </div>
          </div>
        </div>
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-blue-500/10 blur-[120px] pointer-events-none" />
      </section>

      {/* ── STATS ─────────────────────────────────────────────────── */}
      <section className="bg-white border-b border-slate-100 py-8">
        <div className="container grid grid-cols-2 md:grid-cols-4 gap-8 text-center px-4">
          {[
            { l: "Verified Venues", v: stats.venues, i: "🏢" },
            { l: "Cities Covered", v: stats.cities, i: "📍" },
            { l: "Bookings Made", v: stats.bookings, i: "📅" },
            { l: "Listing Fee", v: "0%", i: "🎉" },
          ].map(s => (
            <div key={s.l}>
              <span className="text-2xl">{s.i}</span>
              <div className="font-black text-2xl text-slate-900">{s.v || "—"}</div>
              <div className="text-[10px] font-bold text-slate-400 uppercase">{s.l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── FEATURED VENUES ────────────────────────────────────────── */}
      <section className="container py-20 px-4">
        <div className="flex items-end justify-between mb-10">
          <h2 className="font-black text-3xl text-slate-900 tracking-tight">Featured Venues</h2>
          <Link href="/venues" className="text-sm font-black text-blue-600 uppercase tracking-widest flex items-center gap-1">
            View All <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {venues.map(v => <VenueCard key={v.id} venue={v} />)}
        </div>
      </section>

      {/* ── WHY CITIVISER (TRUST) ───────────────────────────────────── */}
      <section className="bg-slate-50 border-y border-slate-100 py-20">
        <div className="container px-4 text-center mb-12">
          <h2 className="font-black text-3xl text-slate-900 mb-4">Why Citiviser?</h2>
          <p className="text-slate-500 font-medium">Every listing AI-verified. Every booking protected.</p>
        </div>
        <div className="container px-4 grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            { i: <Shield />, t: "AI-Verified", d: "3-layer physical and digital checks." },
            { i: <Zap />, t: "UPI-First", d: "Safe, peer-to-peer payments with 0% fees." },
            { i: <Star />, t: "Verified Reviews", d: "Reviews linked to actual transaction IDs." },
          ].map((item, idx) => (
            <div key={idx} className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm">
              <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center mb-6">{item.i}</div>
              <h3 className="font-black text-slate-900 mb-2">{item.t}</h3>
              <p className="text-sm text-slate-500 font-medium leading-relaxed">{item.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── CITY EXPLORER ───────────────────────────────────────────── */}
      <section className="container py-20 px-4">
        <h2 className="font-black text-3xl text-slate-900 mb-10 text-center tracking-tight">Explore by City</h2>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
          {CITIES.map(c => (
            <Link key={c.name} href={`/venues?city=${c.name}`} className="flex flex-col items-center p-6 bg-white border border-slate-100 rounded-2xl hover:shadow-xl transition-all">
              <span className="text-3xl mb-2">{c.emoji}</span>
              <span className="text-sm font-bold text-slate-800">{c.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── BLOG SECTION ────────────────────────────────────────────── */}
      <section className="bg-white border-t border-slate-100 py-20">
        <div className="container px-4">
          <h2 className="font-black text-3xl text-slate-900 mb-10 text-center tracking-tight">Expert Guides</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
          </div>
        </div>
      </section>
    </>
  );
      }
              
