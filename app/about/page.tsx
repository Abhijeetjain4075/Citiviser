// app/about/page.tsx
// ARCHITECTURE: Server-Side Rendering, SEO Schema Injection

import type { Metadata } from "next";
import * as RankEngine from "@/lib/rankEngine";
import Footer from "@/components/Footer";
import AboutClient from "./AboutClient";

export const metadata: Metadata = RankEngine.generateRankMetadata({
  title:       "About Citiviser — How It Works for Guests, Partners & Investors",
  description: "Find out how Citiviser makes venue booking instant and transparent for event planners, how venue owners earn more with zero commission, and why investors are excited about Bharat's untapped venue market.",
  urlPath:     "/about",
  keywords:    ["about citiviser", "how citiviser works", "list venue india", "venue booking platform india"],
});

const orgSchema  = RankEngine.generateOrganizationSchema();
const pageSchema = RankEngine.generateGodLevelSchema({
  type:        "Article",
  title:       "About Citiviser",
  description: "India's AI-governed venue booking marketplace. Zero commission. UPI-native. Built for Bharat.",
  urlPath:     "/about",
  authorName:  "Abhijeet Jain",
  datePublished: "2024-01-01",
  dateModified:  new Date().toISOString().split("T")[0],
});

export default function AboutPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />

      <section className="bg-[#222222] pt-16 pb-20 px-5">
        <div className="max-w-4xl mx-auto text-center">
          <p className="text-[#6a6a6a] text-sm font-medium mb-4 uppercase tracking-widest">
            Made in India · For India
          </p>
          <h1 className="font-display font-black text-4xl md:text-[3.25rem] text-white leading-[1.1] tracking-tight mb-5">
            Booking a venue should take<br />
            <span className="text-ember">2 minutes, not 2 days.</span>
          </h1>
          <p className="text-[#6a6a6a] text-lg max-w-2xl mx-auto leading-relaxed">
            Citiviser connects people who need venues with verified partners across India&apos;s
            Tier-2 and Tier-3 cities — instantly, transparently, commission-free.
          </p>
        </div>
      </section>

      <div className="border-b border-[#dddddd]">
        <div className="max-w-4xl mx-auto px-5 py-10 grid grid-cols-3 divide-x divide-[#dddddd]">
          {[
            { n: "₹0",      label: "Commission charged",    sub: "ever, to any host" },
            { n: "20%",     label: "Advance via UPI",       sub: "rest at the venue" },
            { n: "40+",     label: "Cities targeted",       sub: "Tier-2 & Tier-3 India" },
          ].map(s => (
            <div key={s.label} className="text-center px-4">
              <p className="font-display font-black text-3xl md:text-4xl text-[#222222]">{s.n}</p>
              <p className="text-sm font-semibold text-[#222222] mt-1">{s.label}</p>
              <p className="text-xs text-[#6a6a6a] mt-0.5">{s.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Audience tabs & Interactive CTA Split (Client Component Hand-off) */}
      <AboutClient />

      {/* Founder Strip */}
      <section className="border-t border-[#dddddd] py-16 px-5">
        <div className="max-w-3xl mx-auto">
          <div className="flex flex-col md:flex-row items-start gap-8">
            <div className="w-20 h-20 rounded-full bg-navy flex items-center justify-center text-white font-black text-3xl flex-shrink-0">
              A
            </div>
            <div>
              <p className="text-xs text-[#6a6a6a] uppercase tracking-widest font-semibold mb-2">
                The founder
              </p>
              <h2 className="font-display font-black text-2xl text-[#222222] mb-3">
                Hi, I&apos;m Abhijeet. I built this at 15.
              </h2>
              <p className="text-[#6a6a6a] leading-relaxed mb-3">
                I grew up watching families in Tier-2 India spend weeks calling venues, visiting
                in person, and still getting surprised by hidden charges on booking day. I built
                Citiviser to fix that — on my Android phone, with no laptop, no funding, no team.
              </p>
              <p className="text-[#6a6a6a] leading-relaxed">
                Every decision on this platform is made with one question: <em>&quot;Does this make it
                easier for a family in Lucknow to book a banquet hall?&quot;</em> If yes — we ship it. If no — we cut it.
              </p>
              <div className="flex gap-4 mt-5">
                <a
                  href="https://x.com/AbhijeetJain108"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-[#222222] underline underline-offset-2 hover:text-ember transition-colors"
                >
                  Follow on X →
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </>
  );
}

