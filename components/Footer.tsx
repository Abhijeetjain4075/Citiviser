import Link  from "next/link";
import Image from "next/image";
import { generateVoiceProps, getSpiderwebLinks } from "@/lib/rankEngine";

export default function Footer() {
  const spiderLinks = [
    ...getSpiderwebLinks("Jaipur",   "Event Space"),
    ...getSpiderwebLinks("Lucknow",  "Banquet"),
    ...getSpiderwebLinks("Indore",   "Farmhouse"),
    ...getSpiderwebLinks("Surat",    "Banquet Hall"),
    ...getSpiderwebLinks("Bhopal",   "Event Venue"),
    ...getSpiderwebLinks("Varanasi", "Marriage Garden"),
  ];

  const currentYear = new Date().getFullYear();

  return (
    <footer
      className="bg-[#0b1120] text-white mt-20 pb-24 md:pb-8 border-t border-white/5"
      role="contentinfo"
      itemScope
      itemType="https://schema.org/Organization"
    >
      <div className="max-w-7xl mx-auto px-6 py-12 md:py-16">

        {/* TOP GRID */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-8 gap-y-12 mb-12">

          {/* Brand */}
          <div className="col-span-2 xl:col-span-2">
            <div className="flex items-center gap-3 mb-5">
              <Image
                src="/logo.png"
                alt="Citiviser Logo"
                width={40}
                height={40}
                className="w-10 h-10 rounded-xl shadow-lg border border-white/10 object-cover"
                itemProp="logo"
              />
              <span className="font-display font-black text-xl tracking-wide text-white" itemProp="name">
                CITIVISER
              </span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mb-5" itemProp="description">
              India's first AI-governed marketplace for verified banquet halls, farmhouses, and event venues
              in Tier-2 and Tier-3 cities. Zero commission. UPI-native. Instant booking.
            </p>
            {/* FIX: keeping gmail for now but marked for upgrade */}
            <a
              href="mailto:citiviser@gmail.com"
              className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-ember transition-colors"
              itemProp="email"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              citiviser@gmail.com
            </a>
          </div>

          {/* Explore — FIX: removed dead /stays link */}
          <nav className="col-span-1" aria-label="Footer Explore Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Explore</h4>
            <ul className="space-y-3">
              {[
                ["Browse Venues",    "/venues"],
                ["Wedding Venues",   "/venues?category=Banquet+Hall"],
                ["Farmhouses",       "/venues?category=Farmhouse"],
                ["Conference Rooms", "/venues?category=Conference+Room"],
                ["Event Blog",       "/blog"],
              ].map(([label, href]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-sm text-slate-400 hover:text-ember transition-colors"
                    {...generateVoiceProps("Navigate to", label)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Hosts */}
          <nav className="col-span-1" aria-label="Footer Host Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Hosts</h4>
            <ul className="space-y-3">
              {[
                ["List Your Venue",   "/host"],
                ["Host Dashboard",    "/host/listings"],
                ["Track Bookings",    "/host/bookings"],
              ].map(([label, href]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-sm text-slate-400 hover:text-ember transition-colors"
                    {...generateVoiceProps("Navigate to", label)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Company — FIX: removed dead /trust-safety, added /about */}
          <nav className="col-span-1" aria-label="Footer Company Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Company</h4>
            <ul className="space-y-3">
              {[
                ["About Us",     "/about"],
                ["Contact",      "/contact"],
                ["Help Center",  "/help-center"],
                ["Privacy",      "/privacy"],
                ["Terms",        "/terms"],
              ].map(([label, href]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="text-sm text-slate-400 hover:text-ember transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Programmatic SEO spiderweb links */}
        {spiderLinks.length > 0 && (
          <div className="border-t border-white/5 pt-8 mb-8">
            <p className="text-[11px] font-bold text-slate-600 uppercase tracking-widest mb-4">Popular Searches</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {spiderLinks.slice(0, 18).map(link => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="text-[11px] text-slate-600 hover:text-slate-400 transition-colors"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Bottom bar */}
        <div className="border-t border-white/5 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs text-slate-600 text-center md:text-left">
            © {currentYear} Citiviser. Built in Bharat, for Bharat. All rights reserved.
          </p>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span itemProp="foundingDate" className="sr-only">2024</span>
            <span itemProp="areaServed" className="sr-only">India</span>
            <span>Zero Commission Platform</span>
            <span>·</span>
            <span>UPI-Native Payments</span>
            <span>·</span>
            <span>AI Verified Venues</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

