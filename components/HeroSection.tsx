"use client";
// components/HeroSection.tsx — Animated hero for the homepage
// Pure CSS transitions triggered after hydration — no JS animation libs needed.

import { useState, useEffect } from "react";
import Link                    from "next/link";
import Image                   from "next/image";
import { ArrowRight, ShieldCheck, Zap, IndianRupee } from "lucide-react";

interface Props {
  venueCount:   number;
  bookingCount: number;
}

const TRUST_ITEMS = [
  { icon: <ShieldCheck className="w-4 h-4" />, label: "AI-Verified Listings" },
  { icon: <Zap          className="w-4 h-4" />, label: "Instant Confirmation" },
  { icon: <IndianRupee  className="w-4 h-4" />, label: "UPI · Zero Hidden Fees" },
];

export default function HeroSection({ venueCount, bookingCount }: Props) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // One frame delay ensures CSS transitions play after mount
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Each element uses: opacity + translateY driven by `ready` state
  const t = (delay: number) => ({
    style:     { transitionDelay: `${delay}ms` } as React.CSSProperties,
    className: `transition-all duration-700 ease-out ${
      ready ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
    }`,
  });

  return (
    <section className="relative bg-gradient-to-br from-[#060f1e] via-[#0d2137] to-[#0a3460] overflow-hidden min-h-[92vh] flex items-center">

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
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              AI-Governed Platform · Live
            </span>
          </div>

          {/* Headline */}
          <div {...t(160)} style={t(160).style}>
            <h1 className={`${t(160).className} font-display font-black text-[2.75rem] md:text-[4rem] lg:text-[4.5rem] leading-[1.08] tracking-tight text-balance mb-5`}>
              <span className="text-white">India&apos;s Most Trusted</span>
              <br />
              <span
                className="inline-block"
                style={{ background: "linear-gradient(135deg, #f26b21 0%, #ff9a56 50%, #f26b21 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}
              >
                Venue Platform
              </span>
            </h1>
          </div>

          {/* Subheadline */}
          <div {...t(240)} style={t(240).style}>
            <p className={`${t(240).className} text-slate-300 text-lg md:text-xl max-w-xl mx-auto leading-relaxed mb-10`}>
              AI-verified farmhouses, banquet halls, resorts and conference rooms.
              Book with confidence — every listing is triple-checked.
            </p>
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
