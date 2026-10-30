"use client";

import { useState } from "react";
// components/HeroSection.tsx — Progressive-enhancement-safe homepage hero.
// Primary content is visible in server-rendered HTML; interactions hydrate on the client.


import Link                    from "next/link";
import Image                   from "next/image";
import { useRouter }           from "next/navigation";
import { ArrowRight, ShieldCheck, Zap, IndianRupee, MapPin, Search } from "lucide-react";

interface Props {
  venueCount:   number;
  bookingCount: number;
  statsAvailable?: boolean;
}

const TRUST_ITEMS = [
  { icon: <ShieldCheck className="w-4 h-4" />, label: "Host-submitted listings" },
  { icon: <Zap          className="w-4 h-4" />, label: "Ask the host first" },
  { icon: <IndianRupee  className="w-4 h-4" />, label: "UPI · Zero guest commission" },
];

// Static UI data kept local (importing rankEngine would bloat the client
// bundle with SEO/schema machinery just for a datalist).
const SEARCH_CITIES = [
  "Delhi", "Noida", "Gurugram", "Mumbai", "Bangalore", "Hyderabad", "Pune", "Chennai",
  "Kolkata", "Jaipur", "Lucknow", "Indore", "Bhopal", "Surat", "Nagpur",
];
const SEARCH_CATEGORIES = [
  "Banquet Hall", "Farmhouse", "Resort", "Conference Room",
  "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel",
];

export default function HeroSection({ venueCount, statsAvailable = true }: Props) {
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const router = useRouter();



  // Core content is visible in server-rendered HTML and never depends on hydration.
  // Keep transition timing decorative only; reduced-motion users get no transition.
  const t = (delay: number) => ({
    style: { transitionDelay: `${delay}ms` } as React.CSSProperties,
    className: "opacity-100 translate-y-0 transition-all duration-700 ease-out motion-reduce:transition-none",
  });

  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (city.trim())     params.set("city", city.trim());
    if (category.trim()) params.set("category", category.trim());
    router.push(`/venues${params.toString() ? `?${params.toString()}` : ""}`);
  };

  return (
    <section className="relative bg-gradient-to-br from-[#060f1e] via-[#0d2137] to-[#0a3460] overflow-hidden min-h-[92svh] flex items-center">

      {/* ── Background grid ──────────────────────────────────────────── */}
      <div className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: "linear-gradient(rgba(255,255,255,.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.03) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }} />

      {/* ── Atmospheric orbs ─────────────────────────────────────────── */}
      <div className="absolute top-1/4 right-10 w-[520px] h-[520px] rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(11,74,125,.18) 0%, transparent 70%)" }} />
      <div className="absolute bottom-10 left-0 w-[380px] h-[380px] rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(242,107,33,.10) 0%, transparent 70%)" }} />
      <div className="absolute top-20 left-1/4 w-2 h-2 bg-blue-light/40 rounded-full" />
      <div className="absolute top-40 right-1/3 w-1.5 h-1.5 bg-ember/40 rounded-full" />
      <div className="absolute bottom-32 right-1/4 w-1 h-1 bg-white/30 rounded-full" />

      {/* ── Content ──────────────────────────────────────────────────── */}
      <div className="container relative z-10 py-20 md:py-28">
        <div className="max-w-3xl mx-auto text-center">

          {/* Logo — floating animation */}
          <div {...t(0)} className={`${t(0).className} flex justify-center mb-8`} style={t(0).style}>
            <div className="animate-float animate-glow rounded-2xl p-1 bg-white/5 border border-white/10 backdrop-blur-sm">
              <Image
                src="/logo.png"
                alt="Citiviser"
                width={88}
                height={88}
                priority
                className="rounded-xl"
              />
            </div>
          </div>

          {/* Live badge */}
          <div {...t(80)} className={`${t(80).className} flex justify-center mb-6`} style={t(80).style}>
            <span className="flex items-center gap-2 bg-white/8 border border-white/12 text-white/80 text-xs font-bold px-4 py-2 rounded-full backdrop-blur-sm">
              <span
                className={`w-2 h-2 rounded-full ${!statsAvailable ? "bg-slate-400" : venueCount > 0 ? "bg-green-400" : "bg-amber-400"}`}
                aria-hidden="true"
              />
              {!statsAvailable
                ? "Catalogue status temporarily unavailable"
                : venueCount > 0
                  ? `Early access · ${venueCount} live host listing${venueCount === 1 ? "" : "s"}`
                  : "Early access · no live host listings yet"}
            </span>
          </div>

          {/* Headline */}
          <div {...t(160)} style={t(160).style}>
            <h1 className={`${t(160).className} font-display font-black text-[2.75rem] md:text-[4rem] lg:text-[4.5rem] leading-[1.08] tracking-tight text-balance mb-5`}>
              <span className="text-white">Venues &amp; stays</span>
              <br />
              <span
                className="inline-block"
                style={{ background: "linear-gradient(135deg, #f26b21 0%, #ff9a56 50%, #f26b21 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}
              >
                request a host quote
              </span>
            </h1>
          </div>

          {/* Subheadline */}
          <div {...t(240)} style={t(240).style}>
            <p className={`${t(240).className} text-slate-300 text-lg md:text-xl max-w-xl mx-auto leading-relaxed mb-10`}>
              Browse published listings, send a date inquiry, and ask the host for a quote. Availability depends on the live catalogue; confirm property details with the host before paying.
            </p>
          </div>

          {/* ── SEARCH BAR (Airbnb-style pill) ─────────────────────────── */}
          <div {...t(280)} style={t(280).style}>
            <form
              onSubmit={runSearch}
              role="search"
              aria-label="Search venues by city and type"
              className="max-w-2xl mx-auto mb-10 bg-white rounded-full shadow-[0_16px_48px_rgba(0,0,0,0.35)] p-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-0"
            >
              <label htmlFor="hero-city" className="sr-only">City</label>
              <div className="flex items-center gap-2 flex-1 px-4 py-2.5 sm:border-r border-slate-100">
                <MapPin className="w-4.5 h-4.5 text-[#F26B21] shrink-0" aria-hidden="true" />
                <input
                  id="hero-city"
                  list="hero-city-list"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Where do you need a venue?"
                  className="w-full bg-transparent text-sm font-bold text-slate-900 placeholder:text-slate-400 outline-none"
                />
                <datalist id="hero-city-list">
                  {SEARCH_CITIES.map((c) => <option key={c} value={c} />)}
                </datalist>
              </div>
              <label htmlFor="hero-category" className="sr-only">Venue type</label>
              <select
                id="hero-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="flex-1 bg-transparent text-sm font-bold text-slate-700 px-4 py-2.5 outline-none sm:border-r border-slate-100 cursor-pointer"
              >
                <option value="">All venue types</option>
                {SEARCH_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <button
                type="submit"
                className="sm:ml-1 flex items-center justify-center gap-2 bg-gradient-to-r from-[#0A4D92] to-[#083d75] hover:from-[#083d75] hover:to-[#062f5c] text-white font-black text-sm px-6 py-3 rounded-full transition-all hover:scale-[1.03] active:scale-[0.98] shadow-md shadow-[#0A4D92]/30"
              >
                <Search className="w-4 h-4" aria-hidden="true" /> Search
              </button>
            </form>
          </div>

          {/* CTAs */}
          <div {...t(340)} style={t(340).style}>
            <div className={`${t(340).className} flex flex-col sm:flex-row items-center justify-center gap-4 mb-12`}>
              <Link href="/venues"
                className="group flex items-center gap-2.5 px-8 py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-2xl text-base shadow-ember hover:shadow-[0_12px_32px_rgba(242,107,33,.5)] hover:-translate-y-1 transition-all w-full sm:w-auto justify-center">
                Browse Venues
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </Link>
              <Link href="/host"
                className="group flex items-center gap-2.5 px-8 py-4 bg-white/8 border border-white/20 text-white font-bold rounded-2xl text-base hover:bg-white/14 hover:-translate-y-1 transition-all backdrop-blur-sm w-full sm:w-auto justify-center">
                List Your Property — Free
              </Link>
            </div>
          </div>

          {/* Trust strip */}
          <div {...t(440)} style={t(440).style}>
            <div className={`${t(440).className} flex flex-wrap items-center justify-center gap-6`}>
              {TRUST_ITEMS.map((item) => (
                <div key={item.label} className="flex items-center gap-2 text-slate-300 text-sm font-semibold">
                  <span className="text-blue-light">{item.icon}</span>
                  {item.label}
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>

      {/* ── Bottom fade ──────────────────────────────────────────────── */}
      <div className="absolute bottom-0 inset-x-0 h-16 pointer-events-none"
        style={{ background: "linear-gradient(to bottom, transparent, #f8fafc)" }} />
    </section>
  );
}
