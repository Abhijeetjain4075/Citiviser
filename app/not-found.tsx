// app/not-found.tsx — Improved 404 page
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page Not Found | Citiviser",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="text-center max-w-lg">

        <div className="font-display font-black text-[7rem] leading-none text-slate-100 mb-2 select-none" aria-hidden="true">
          404
        </div>

        <h1 className="font-display font-black text-2xl text-slate-900 mb-3">
          Page not found
        </h1>
        <p className="text-slate-500 text-sm mb-8 leading-relaxed max-w-sm mx-auto">
          This page doesn&apos;t exist or may have been moved.
          Try searching for a venue instead.
        </p>

        {/* Quick links */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center mb-10">
          <Link
            href="/"
            className="px-6 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all"
          >
            Go Home
          </Link>
          <Link
            href="/venues"
            className="px-6 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-700 hover:border-blue hover:text-blue transition-all"
          >
            Browse Venues
          </Link>
          <Link
            href="/host"
            className="px-6 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-700 hover:border-blue hover:text-blue transition-all"
          >
            List a Venue
          </Link>
        </div>

        {/* Popular city links for SEO */}
        <p className="text-xs text-slate-500 mb-3 font-semibold uppercase tracking-widest">
          Popular cities
        </p>
        <div className="flex flex-wrap gap-2 justify-center">
          {["Indore", "Lucknow", "Jaipur", "Surat", "Bhopal", "Nagpur", "Varanasi"].map(city => (
            <Link
              key={city}
              href={`/venues?city=${city}`}
              className="text-xs font-bold text-blue bg-blue-soft px-3 py-1.5 rounded-full hover:bg-blue hover:text-white transition-all"
            >
              {city}
            </Link>
          ))}
        </div>

      </div>
    </div>
  );
}
