import Link from "next/link";
import Image from "next/image"; 

/**
 * CITIVISER | OMNI-MATRIX FOOTER (V3.1)
 * ─────────────────────────────────────────────────────────────────────────────
 * SEQUENCE: TECHNICAL SEO -> EEAT -> SSO -> PROGRAMMATIC SEO (SPIDERWEB) -> VEO
 * FIX: Swapped link.title to link.label to satisfy Strict TypeScript
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generateVoiceProps, getSpiderwebLinks } from "@/lib/rankEngine";

export default function Footer() {
  // 4. PROGRAMMATIC SEO: Generate the Spiderweb links dynamically
  const spiderLinks = [
    ...getSpiderwebLinks("Jaipur", "Event Space"),
    ...getSpiderwebLinks("Lucknow", "Banquet"),
    ...getSpiderwebLinks("Indore", "Farmhouse")
  ];

  return (
    <footer 
      className="bg-[#0b1120] text-white mt-20 pb-24 md:pb-8 border-t border-white/5" 
      role="contentinfo"
      itemScope 
      itemType="https://schema.org/Organization"
    >
      <div className="max-w-7xl mx-auto px-6 py-12 md:py-16">
        
        {/* TOP SECTION: BRAND & NAVIGATION */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-x-8 gap-y-12 mb-12">

          {/* Brand Identity */}
          <div className="col-span-2 xl:col-span-2">
            <div className="flex items-center gap-3 mb-6">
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
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mb-6" itemProp="description">
              Discover India's finest, fully-verified event spaces and premium stays. We make finding and reserving the perfect venue seamless and secure.
            </p>
            <a 
              href="mailto:citiviser@gmail.com" 
              className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-[#F26B21] transition-colors"
              itemProp="email"
              {...generateVoiceProps("Email", "Citiviser Support")}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              citiviser@gmail.com
            </a>
          </div>

          {/* Navigation Columns */}
          <nav className="col-span-1" aria-label="Footer Explore Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Explore</h4>
            <ul className="space-y-3">
              {[["Event Spaces", "/venues"], ["Premium Stays", "/stays"], ["Event Blog", "/blog"]].map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors" {...generateVoiceProps("Navigate to", label)}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="col-span-1" aria-label="Footer Host Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Hosts</h4>
            <ul className="space-y-3">
              {[["List Your Space", "/host"], ["Host Dashboard", "/host/listings"], ["Track Bookings", "/host/bookings"]].map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors" {...generateVoiceProps("Navigate to", label)}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="col-span-1" aria-label="Footer Support Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Support</h4>
            <ul className="space-y-3">
              {[["Contact Us", "/contact"], ["Help Center", "/help-center"], ["Trust & Safety", "/trust-safety"]].map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors" {...generateVoiceProps("Navigate to", label)}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="col-span-1" aria-label="Footer Legal Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Legal</h4>
            <ul className="space-y-3">
              {[["Terms of Service", "/terms"], ["Privacy Policy", "/privacy"], ["Cancellation", "/terms#cancellation"]].map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors" {...generateVoiceProps("Navigate to", label)}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* =========================================================================
            PROGRAMMATIC SEO SPIDERWEB (Sleek UI Integration)
            ========================================================================= */}
        <div className="border-t border-white/10 pt-8 mb-8">
          <h4 className="font-bold text-xs text-slate-500 mb-4 uppercase tracking-widest">Popular Searches</h4>
          <div className="flex flex-wrap gap-2 md:gap-3">
            {spiderLinks.map((link, idx) => (
              <Link 
                key={idx}
                href={link.href}
                className="text-[10px] md:text-xs font-medium text-slate-400 bg-white/5 hover:bg-white/10 hover:text-white px-3 py-1.5 rounded-full transition-all border border-white/5"
                {...generateVoiceProps("Explore", link.label)}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        {/* BOTTOM STATUS BAR */}
        <div className="border-t border-white/10 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} Citiviser. Exceptional spaces, verified.
          </p>
          
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10" aria-label="Platform Status: Live and Operational">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse shadow-[0_0_8px_rgba(74,222,128,0.5)]" />
            <span className="text-[10px] text-slate-300 font-semibold uppercase tracking-wider">
              Platform Live
            </span>
          </div>
        </div>

      </div>
    </footer>
  );
      }
