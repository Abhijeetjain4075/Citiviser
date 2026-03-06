import type { Metadata }     from "next";
import Link                   from "next/link";
import { adminDb }            from "@/lib/firebaseAdmin";
import VenueCard              from "@/components/VenueCard";
import BlogCard               from "@/components/BlogCard";
import type { Venue, Blog }   from "@/types";
import { Search, Shield, Zap, Star, ArrowRight } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Citiviser — Book Verified Venues & Stays Across India",
};

// Data Helpers with localized error logging
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues")
      .where("status", "==", "active")
      .limit(3).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch (err) { console.error("Home Venues Error:", err); return []; }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(3).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch (err) { console.error("Home Blogs Error:", err); return []; }
}

export default async function HomePage() {
  // FIRST PRINCIPLE: Load everything in parallel so the user isn't waiting
  const [vRes, bRes] = await Promise.allSettled([getFeaturedVenues(), getLatestBlogs()]);
  
  const venues = vRes.status === 'fulfilled' ? vRes.value : [];
  const blogs = bRes.status === 'fulfilled' ? bRes.value : [];

  return (
    <div className="min-h-screen bg-white">
      {/* ── HERO: Instant Value Prop ────────────────────────────────── */}
      <section className="relative bg-slate-900 pt-24 pb-32 text-center text-white overflow-hidden">
        <div className="container relative z-10 px-4">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 px-4 py-2 rounded-full mb-8 backdrop-blur-md">
            <span className="text-blue-400">⚡</span>
            <span className="text-xs font-black uppercase tracking-widest text-white/90">AI-Verified Platform</span>
          </div>
          
          <h1 className="font-display font-black text-5xl md:text-7xl leading-[1.1] tracking-tighter mb-6 text-balance">
            Book Verified Stays for <span className="text-blue-500 italic">India.</span>
          </h1>
          <p className="text-slate-400 text-lg md:text-xl max-w-2xl mx-auto mb-10 font-medium leading-relaxed">
            Farmhouses, banquet halls, and resorts. Every listing is physically verified. Pay 20% via UPI for instant confirmation.
          </p>
          
          <div className="flex flex-wrap justify-center gap-4">
            <Link href="/venues" className="px-10 py-4 bg-blue-600 text-white rounded-2xl font-black shadow-2xl shadow-blue-900/40 hover:scale-105 transition-all">
              Find a Venue
            </Link>
            <Link href="/blog" className="px-10 py-4 bg-white/5 text-white border border-white/10 rounded-2xl font-black hover:bg-white/10 transition-all">
              Read Guides
            </Link>
          </div>
        </div>
        {/* Design Element: Deep blue glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-blue-600/20 blur-[140px] pointer-events-none" />
      </section>

      {/* ── TRUST BAR: Countering Uncertainty ───────────────────────── */}
      <section className="py-10 border-b border-slate-100 bg-slate-50/50">
        <div className="container px-4 grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            { icon: <Shield />, title: "AI-Verified Listings", desc: "Our agents perform a 3-layer physical check." },
            { icon: <Zap />,    title: "Instant UPI Booking", desc: "Safe, peer-to-peer payments with 0% fees." },
            { icon: <Star />,   title: "Verified Reviews",    desc: "Reviews linked to actual UPI transaction IDs." }
          ].map((t, i) => (
            <div key={i} className="flex items-start gap-4 p-4">
              <div className="w-12 h-12 bg-white rounded-2xl shadow-sm flex items-center justify-center text-blue-600 shrink-0">{t.icon}</div>
              <div>
                <h3 className="font-black text-slate-900 text-sm tracking-tight">{t.title}</h3>
                <p className="text-slate-500 text-xs mt-1 leading-relaxed font-medium">{t.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── FEATURED COLLECTIONS ────────────────────────────────────── */}
      <section className="py-24 container px-4">
        <div className="flex items-end justify-between mb-12">
          <div>
            <h2 className="font-display font-black text-4xl text-slate-900 tracking-tight">Handpicked Stays</h2>
            <p className="text-slate-500 mt-2 text-lg font-medium">Verified properties across India's fastest-growing cities</p>
          </div>
          <Link href="/venues" className="hidden md:flex items-center gap-2 text-sm font-black text-blue-600 hover:underline uppercase tracking-widest">
            See All <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        
        {venues.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {venues.map(v => <VenueCard key={v.id} venue={v} />)}
          </div>
        ) : (
          <div className="py-20 text-center border-2 border-dashed border-slate-100 rounded-[3rem]">
            <p className="text-slate-400 font-bold">New verified venues coming online soon.</p>
          </div>
        )}
      </section>

      {/* ── BLOG SECTION ────────────────────────────────────────────── */}
      {blogs.length > 0 && (
        <section className="py-24 bg-slate-50 border-y border-slate-100">
          <div className="container px-4">
            <h2 className="font-display font-black text-4xl text-slate-900 tracking-tight text-center mb-12">Expert Venue Guides</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
            </div>
          </div>
        </section>
      )}

      {/* ── HOST CTA: The Business Model ────────────────────────────── */}
      <section className="container py-16 px-4 mb-20">
        <div className="relative bg-gradient-to-br from-slate-900 to-blue-900 rounded-[3rem] p-12 md:p-20 text-center overflow-hidden shadow-2xl">
          <div className="relative z-10">
            <h2 className="font-display font-black text-4xl md:text-5xl text-white mb-6 tracking-tight">
              List your property.<br />Earn from day one.
            </h2>
            <p className="text-blue-100 text-lg mb-12 max-w-xl mx-auto opacity-80 font-medium">
              Join India's most trusted venue network. Zero listing fees. Live in 24 hours. 10% commission only when you earn.
            </p>
            <Link href="/host" className="px-10 py-5 bg-white text-blue-900 font-black rounded-2xl shadow-xl hover:bg-blue-50 transition-all inline-block uppercase tracking-widest">
              Get Started Free
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
