// app/about/page.tsx — Citiviser About Page
// E-E-A-T: Experience, Expertise, Authoritativeness, Trustworthiness
// Founder story is our biggest moat — a 15-year-old building for Bharat.

import type { Metadata } from "next";
import Link              from "next/link";
import Image             from "next/image";
import { generateRankMetadata, generateGodLevelSchema } from "@/lib/rankEngine";
import Footer from "@/components/Footer";

export const metadata: Metadata = generateRankMetadata({
  title:       "About Citiviser — India's AI-Governed Venue Booking Platform",
  description: "Learn about Citiviser's mission to bring verified venue booking to Tier-2 and Tier-3 India. Built by a 15-year-old founder from Delhi, for Bharat.",
  urlPath:     "/about",
  keywords:    ["about citiviser", "citiviser founder", "venue booking startup india", "bharat platform"],
});

const schema = generateGodLevelSchema({
  type:        "Article",
  title:       "About Citiviser — AI-Governed Venue Marketplace for Bharat",
  description: "Citiviser is India's first AI-governed venue booking marketplace, built for Tier-2 and Tier-3 cities. Zero commission, UPI-native, instant booking.",
  urlPath:     "/about",
  authorName:  "Abhijeet Jain",
  datePublished: "2024-01-01",
  dateModified:  new Date().toISOString().split("T")[0],
});

export default function AboutPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />

      <main className="min-h-screen bg-white" itemScope itemType="https://schema.org/AboutPage">

        {/* Hero */}
        <section className="bg-gradient-to-br from-[#060f1e] via-[#0d2137] to-[#0a3460] py-20 px-4">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/20 text-white/80 text-xs font-bold uppercase tracking-widest mb-6">
              🇮🇳 Made in Bharat
            </div>
            <h1 className="font-display font-black text-4xl md:text-5xl text-white leading-tight mb-5">
              Booking a venue in India should not require 10 phone calls.
            </h1>
            <p className="text-slate-300 text-lg leading-relaxed max-w-2xl mx-auto">
              Citiviser was built to fix that — for every city that doesn&apos;t have a WedMeGood or MakeMyTrip.
            </p>
          </div>
        </section>

        {/* Founder story */}
        <section className="max-w-4xl mx-auto px-4 py-16" aria-labelledby="founder-heading">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
            <div>
              <div className="w-24 h-24 rounded-2xl bg-blue/10 flex items-center justify-center mb-6 text-5xl">
                👨‍💻
              </div>
              <h2 id="founder-heading" className="text-3xl font-black text-slate-900 mb-4" itemProp="headline">
                Built by a 15-year-old.<br />From Delhi. For Bharat.
              </h2>
              <p className="text-slate-600 leading-relaxed mb-4" itemProp="description">
                My name is Abhijeet Jain. I&apos;m 15 years old and I built Citiviser on my Android phone —
                no laptop, no funding, no team. Just a problem I saw everywhere around me.
              </p>
              <p className="text-slate-600 leading-relaxed mb-4">
                In Tier-2 and Tier-3 India, booking a banquet hall means calling owners who don&apos;t answer,
                visiting venues without appointments, and paying whatever price you&apos;re told — with no way
                to compare, verify, or book instantly.
              </p>
              <p className="text-slate-600 leading-relaxed">
                Citiviser fixes that. Every venue is AI-verified. Every price is transparent. Every booking
                is confirmed instantly via UPI — no middlemen, no commission, no surprises.
              </p>
            </div>
            <div className="bg-slate-50 rounded-3xl p-8 border border-slate-100">
              <div className="space-y-5">
                {[
                  { icon: "🏛️", label: "Platform type",  value: "AI-governed marketplace" },
                  { icon: "📍", label: "Focus cities",   value: "Tier-2 & Tier-3 India" },
                  { icon: "💰", label: "Commission",     value: "Zero. Always." },
                  { icon: "⚡", label: "Payment",        value: "UPI — 20% advance" },
                  { icon: "🤖", label: "AI assistant",   value: "Civi — powered by Groq" },
                  { icon: "📱", label: "Built with",     value: "Next.js, Firebase, Android" },
                ].map(s => (
                  <div key={s.label} className="flex items-center gap-4">
                    <span className="text-2xl flex-shrink-0" aria-hidden="true">{s.icon}</span>
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{s.label}</p>
                      <p className="font-bold text-slate-900 text-sm">{s.value}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Mission */}
        <section className="bg-slate-50 py-16 px-4" aria-labelledby="mission-heading">
          <div className="max-w-3xl mx-auto text-center">
            <h2 id="mission-heading" className="text-3xl font-black text-slate-900 mb-5">Our Mission</h2>
            <p className="text-lg text-slate-600 leading-relaxed mb-8">
              To make every banquet hall, farmhouse, and conference room in every city in India discoverable,
              bookable, and trustworthy — in under 2 minutes, from any phone.
            </p>
            <blockquote className="bg-white border-l-4 border-ember p-6 rounded-r-2xl text-left shadow-sm">
              <p className="text-slate-700 italic font-medium leading-relaxed">
                "India has 640,000 cities and towns. The top 10 have venue booking platforms.
                The other 639,990 don't. That&apos;s the market Citiviser is building for."
              </p>
              <footer className="mt-3 text-sm font-bold text-slate-500">— Abhijeet Jain, Founder</footer>
            </blockquote>
          </div>
        </section>

        {/* Values */}
        <section className="max-w-5xl mx-auto px-4 py-16" aria-labelledby="values-heading">
          <h2 id="values-heading" className="text-3xl font-black text-slate-900 text-center mb-10">
            What We Stand For
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: "🛡️", title: "Radical Transparency", body: "Every price is shown upfront. No \"call for quote\". No hidden fees. No surprises at the venue." },
              { icon: "🤝", title: "Zero Commission", body: "We never take a cut from venue owners. We earn only when both sides are happy — through optional premium tools." },
              { icon: "⚡", title: "Instant Booking", body: "Book and confirm in under 2 minutes. No back-and-forth, no waiting. Your slot is locked immediately." },
              { icon: "🤖", title: "AI-Governed Trust", body: "Every listing is reviewed by Civi, our AI. Fake listings, wrong pricing, and misleading photos are automatically flagged." },
              { icon: "🇮🇳", title: "Built for Bharat", body: "UPI-native payments. Works on low-end Android. Supports vernacular searches. Designed for real India, not metro India." },
              { icon: "🔒", title: "Your Money is Safe", body: "You pay only 20% advance via UPI. The remaining 80% goes directly to the venue on event day." },
            ].map(v => (
              <div key={v.title} className="bg-white border border-slate-100 rounded-2xl p-6 hover:shadow-md transition-shadow">
                <div className="text-3xl mb-3" aria-hidden="true">{v.icon}</div>
                <h3 className="font-bold text-slate-900 mb-2">{v.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{v.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="bg-navy py-16 px-4 text-center">
          <h2 className="font-display font-black text-3xl text-white mb-4">
            Ready to explore venues?
          </h2>
          <p className="text-slate-300 mb-8 max-w-md mx-auto">
            Browse AI-verified venues in your city — or list yours for free.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/venues"
              className="px-8 py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all"
            >
              Browse Venues
            </Link>
            <Link
              href="/host"
              className="px-8 py-4 bg-white/10 border border-white/20 text-white font-bold rounded-xl hover:bg-white/15 transition-all"
            >
              List Your Venue Free
            </Link>
          </div>
        </section>

      </main>
      <Footer />
    </>
  );
}
