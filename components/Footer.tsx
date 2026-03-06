import Link from "next/link";

export default function Footer() {
  return (
    <footer className="bg-navy text-white mt-20">
      <div className="container py-16">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-8 mb-12">

          {/* Brand */}
          <div className="col-span-2 xl:col-span-2">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue to-blue-light flex items-center justify-center">
                <span className="text-white font-black text-xs font-display">CV</span>
              </div>
              <span className="font-display font-black text-lg">CITIVISER</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-xs">
              India&apos;s AI-governed marketplace for verified event venues and stays across Tier 2 &amp; 3 cities.
            </p>
            <p className="text-xs text-slate-400 mt-3">
              📧 <a href="mailto:citiviser@gmail.com" className="hover:text-white transition-colors">citiviser@gmail.com</a>
            </p>
          </div>

          {/* Explore */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 uppercase tracking-widest">Explore</h4>
            <ul className="space-y-2.5">
              {[["Browse Venues","/venues"],["Blog","/blog"]].map(([l,h])=>(
                <li key={h}><Link href={h} className="text-sm text-slate-400 hover:text-white transition-colors">{l}</Link></li>
              ))}
            </ul>
          </div>

          {/* Hosts */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 uppercase tracking-widest">Hosts</h4>
            <ul className="space-y-2.5">
              {[["List Property","/host"],["Host Dashboard","/host/listings"],["Track Bookings","/host/bookings"]].map(([l,h])=>(
                <li key={h}><Link href={h} className="text-sm text-slate-400 hover:text-white transition-colors">{l}</Link></li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 uppercase tracking-widest">Support</h4>
            <ul className="space-y-2.5">
              <li><a href="mailto:citiviser@gmail.com" className="text-sm text-slate-400 hover:text-white transition-colors">Contact Us</a></li>
              <li><a href="mailto:citiviserhelp@gmail.com" className="text-sm text-slate-400 hover:text-white transition-colors">Help &amp; Support</a></li>
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h4 className="font-bold text-sm text-white mb-4 uppercase tracking-widest">Legal</h4>
            <ul className="space-y-2.5">
              {[["Terms of Service","/terms"],["Privacy Policy","/privacy"],["Cancellation Policy","/terms#cancellation"]].map(([l,h])=>(
                <li key={h}><Link href={h} className="text-sm text-slate-400 hover:text-white transition-colors">{l}</Link></li>
              ))}
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} Citiviser. All rights reserved.</p>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            <span className="text-xs text-slate-400 font-semibold">AI-Governed Platform · Live</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
