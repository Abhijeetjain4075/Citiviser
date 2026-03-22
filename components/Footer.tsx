import Link from "next/link";
import Image from "next/image"; 

// 🌟 THE RANK ENGINE IMPORTS
import { getSpiderwebLinks, generateVoiceProps } from "@/lib/rankEngine";

export default function Footer() {
  // 🌟 SPIDERWEB GENERATOR: Strategically targeting Tier 2 & 3 cities 
  const spiderLinks = [
    ...getSpiderwebLinks("Jaipur", "Event Space"),
    ...getSpiderwebLinks("Lucknow", "Banquet"),
    ...getSpiderwebLinks("Indore", "Farmhouse")
  ];

  return (
    <footer className="bg-[#0b1120] text-white mt-20 pb-24 md:pb-8 border-t border-white/5" role="contentinfo">
      <div className="max-w-7xl mx-auto px-6 py-12 md:py-16">
        
        {/* ── 🌟 PROGRAMMATIC SEO SPIDERWEB ───────────────────────────────── */}
        <div className="mb-16 pb-12 border-b border-white/10">
          <h4 className="font-black text-xs text-slate-500 uppercase tracking-widest mb-6">
            Popular Searches & Categories
          </h4>
          <ul className="flex flex-wrap gap-x-6 gap-y-3">
            {spiderLinks.map((link, idx) => (
              <li key={idx}>
                <Link 
                  href={link.href} 
                  className="text-[13px] font-semibold text-slate-400 hover:text-[#F26B21] transition-colors"
                  prefetch={false}
                  {...generateVoiceProps("Explore", link.label)}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {/* ────────────────────────────────────────────────────────────────── */}

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-x-8 gap-y-12 mb-12">

          {/* Brand & Identity */}
          <div className="col-span-2 xl:col-span-2">
            <div className="flex items-center gap-3 mb-6">
              <Image 
                src="/android-chrome-192x192.png" 
                alt="Citiviser Logo" 
                width={40}
                height={40}
                className="w-10 h-10 rounded-xl shadow-lg border border-white/10 object-cover"
              />
              <span className="font-display font-black text-xl tracking-wide text-white">CITIVISER</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mb-6">
              Discover India's finest, fully-verified event spaces and premium stays. We make finding and reserving the perfect venue seamless and secure.
            </p>
            <a 
              href="mailto:citiviser@gmail.com" 
              className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-[#F26B21] transition-colors"
              {...generateVoiceProps("Email", "Citiviser Support")}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              citiviser@gmail.com
            </a>
          </div>

          {/* Explore */}
          <div className="col-span-1">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Explore</h4>
            <ul className="space-y-3">
              {[["Event Spaces", "/venues"], ["Premium Stays", "/stays"], ["Event Blog", "/blog"]].map(([label, href]) => (
                <li key={href}>
                  <Link 
                    href={href} 
                    className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors"
                    {...generateVoiceProps("Navigate to", label)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Hosts */}
          <div className="col-span-1">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Hosts</h4>
            <ul className="space-y-3">
              {[["List Your Space", "/host"], ["Host Dashboard", "/host/listings"], ["Track Bookings", "/host/bookings"]].map(([label, href]) => (
                <li key={href}>
                  <Link 
                    href={href} 
                    className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors"
                    {...generateVoiceProps("Navigate to", label)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div className="col-span-1">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Support</h4>
            <ul className="space-y-3">
              {[["Contact Us", "/contact"], ["Help Center", "/help-center"], ["Trust & Safety", "/trust-safety"]].map(([label, href]) => (
                <li key={href}>
                  <Link 
                    href={href} 
                    className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors"
                    {...generateVoiceProps("Navigate to", label)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal */}
          <div className="col-span-1">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Legal</h4>
            <ul className="space-y-3">
              {[["Terms of Service", "/terms"], ["Privacy Policy", "/privacy"], ["Cancellation", "/terms#cancellation"]].map(([label, href]) => (
                <li key={href}>
                  <Link 
                    href={href} 
                    className="text-sm text-slate-400 hover:text-[#F26B21] transition-colors"
                    {...generateVoiceProps("Navigate to", label)}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-white/10 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} Citiviser. Exceptional spaces, verified.</p>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse shadow-[0_0_8px_rgba(74,222,128,0.5)]" />
            <span className="text-[10px] text-slate-300 font-semibold uppercase tracking-wider">Platform Live</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
