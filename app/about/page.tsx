// app/about/page.tsx
// ARCHITECTURE: Server-Side Rendering, SEO Schema Injection

import type { Metadata } from "next";
import { Suspense } from "react";
import * as RankEngine from "@/lib/rankEngine";
import Footer from "@/components/Footer";
import AboutClient from "./AboutClient";

export const metadata: Metadata = RankEngine.generateRankMetadata({
  title:       "About Citiviser — How It Works for Guests, Partners & Investors",
  description: "Learn how Citiviser helps guests browse published venue and stay listings, request a host quote, and coordinate booking details directly with the host.",
  urlPath:     "/about",
  keywords:    ["about citiviser", "how citiviser works", "list venue india", "venue booking platform india"],
});

// A company page is a WebPage, not an Article. Declaring it an Article also
// required a dateModified, which this page took from `new Date()` — so every
// build claimed the About page had been edited that morning.
const pageSchema = RankEngine.generateGodLevelSchema({
  type:        "WebPage",
  title:       "About Citiviser",
  description: "Citiviser connects guests with published venue and stay listings and lets them request quotes directly from hosts.",
  urlPath:     "/about",
});

export default function AboutPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: RankEngine.serializeJsonLd(pageSchema) }} />

      <section className="bg-[#222222] pt-16 pb-20 px-5">
        <div className="max-w-4xl mx-auto text-center">
          <p className="text-[#d1d5db] text-sm font-medium mb-4 uppercase tracking-widest">
            Made in India · For India
          </p>
          <h1 className="font-display font-black text-4xl md:text-[3.25rem] text-white leading-[1.1] tracking-tight mb-5">
            Find a venue.<br />
            <span className="text-ember">Request a quote from the host.</span>
          </h1>
          <p className="text-[#d1d5db] text-lg max-w-2xl mx-auto leading-relaxed">
            Citiviser helps guests browse published venue and stay listings and send quote requests to hosts. Hosts provide final availability, terms, and pricing directly.
          </p>
        </div>
      </section>

      <div className="border-b border-[#dddddd]">
        <div className="max-w-4xl mx-auto px-5 py-10 grid grid-cols-3 divide-x divide-[#dddddd]">
          {[
            { n: "₹0",      label: "Current platform fee", sub: "see current Terms" },
            { n: "20%",      label: "Advance via UPI",       sub: "paid directly to the host; balance as agreed" },
            { n: "India",   label: "Service area",           sub: "availability depends on published listings" },
          ].map(s => (
            <div key={s.label} className="text-center px-4">
              <p className="font-display font-black text-3xl md:text-4xl text-[#222222]">{s.n}</p>
              <p className="text-sm font-semibold text-[#222222] mt-1">{s.label}</p>
              <p className="text-xs text-[#6a6a6a] mt-0.5">{s.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* AboutClient contains URL search-parameter hooks through LoginModal;
          isolate the client subtree so static page generation can prerender the shell. */}
      <Suspense fallback={<div className="py-12 text-center text-sm text-[#6a6a6a]" role="status">Loading interactive information…</div>}>
        <AboutClient />
      </Suspense>

      {/* Company Overview: keep the story focused on Citiviser, not the founder's personal life. */}
      <section className="border-t border-[#dddddd] py-16 px-5">
        <div className="max-w-4xl mx-auto">
          <p className="text-xs text-[#595959] uppercase tracking-widest font-semibold mb-2">
            About the company
          </p>
          <h2 className="font-display font-black text-3xl md:text-4xl text-[#222222] mb-4">
            Built to make venue discovery clearer.
          </h2>
          <p className="text-[#595959] leading-relaxed max-w-3xl mb-10">
            Citiviser is a platform for discovering event venues and stays, reviewing published listing details, and requesting quotes from hosts. The goal is to make the journey from discovery to booking easier to understand, while keeping final availability, pricing, terms, and booking confirmation clear between guests and hosts.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-10">
            <div className="rounded-xl border border-[#dddddd] p-5">
              <h3 className="font-semibold text-[#222222] mb-2">Clear discovery</h3>
              <p className="text-[#595959] text-sm leading-relaxed">Explore published venue and stay listings with details provided by hosts. Listing information is not a substitute for confirming details directly.</p>
            </div>
            <div className="rounded-xl border border-[#dddddd] p-5">
              <h3 className="font-semibold text-[#222222] mb-2">Direct communication</h3>
              <p className="text-[#595959] text-sm leading-relaxed">Request a quote and discuss availability, final pricing, and event or stay requirements with the host before committing.</p>
            </div>
            <div className="rounded-xl border border-[#dddddd] p-5">
              <h3 className="font-semibold text-[#222222] mb-2">Transparent booking steps</h3>
              <p className="text-[#595959] text-sm leading-relaxed">A quote request is not a confirmed booking. Follow the published terms and wait for the host to confirm the booking.</p>
            </div>
          </div>

          <div className="border-t border-[#dddddd] pt-6">
            <p className="text-sm text-[#595959]">Founded by</p>
            <p className="font-display font-bold text-lg text-[#222222] mt-1">Abhijeet Jain</p>
            <p className="text-sm text-[#595959]">CEO &amp; Founder, Citiviser</p>
          </div>
        </div>
      </section>

      <Footer />
    </>
  );
}
