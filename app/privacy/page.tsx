import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — Citiviser",
  description: "Citiviser privacy policy — how we collect, use and protect your data.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen">
      <div className="bg-gradient-to-r from-navy to-blue py-12">
        <div className="container">
          <h1 className="font-display font-black text-4xl text-white mb-2">Privacy Policy</h1>
          <p className="text-slate-300">Last updated: 24 September 2026</p>
        </div>
      </div>

      <div className="container max-w-3xl py-12 space-y-8 text-sm text-slate-600 leading-relaxed">
        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">1. Data We Collect</h2>
          <p>When you use Citiviser, we collect: your name and email address (via Google Sign-In), phone number (when you make a booking or list a property), booking details including event date, venue, and guest count, UTR numbers for payment verification, and venue details and photos uploaded by hosts.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">2. How We Use Your Data</h2>
          <p>Your data is used to process and manage bookings, verify payments via UTR, provide hosts with guest contact details for confirmed bookings, send booking confirmation and status updates, and improve our AI moderation systems. We do not sell your data to third parties.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">3. Data Storage</h2>
          <p>All data is stored in Supabase Postgres (with encryption at rest) with Row Level Security. Photos are stored in Cloudinary. Auth is via Supabase Auth (Google OAuth, email OTP). AI runs on Groq server-side. Analytics uses Vercel Analytics and Microsoft Clarity. We retain booking data for 3 years for dispute resolution purposes. You can request deletion of your account and data by emailing citiviser@gmail.com.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">4. AI Processing</h2>
          <p>Blog posts and venue listings are processed by our AI system (Groq/Llama) for content moderation. This processing occurs on Groq&apos;s servers. Blog content is sent to the AI for evaluation — please do not include personally sensitive information in blog submissions.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">5. Cookies</h2>
          <p>Citiviser uses Supabase session cookies (sb-*) plus a legacy citiviser_token cookie to maintain login state. These are essential. We use privacy-friendly analytics (Vercel Analytics, Microsoft Clarity) which may set measurement cookies — see their policies for details.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">6. Your Rights</h2>
          <p>You have the right to access your personal data, request corrections, request deletion of your account, and withdraw consent at any time by signing out and contacting us. For any privacy requests, email citiviser@gmail.com.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">7. Contact</h2>
          <p>Privacy Officer: Citiviser Team · citiviser@gmail.com</p>
        </section>
      </div>
    </div>
  );
}

