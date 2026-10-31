import { generateRankMetadata } from "@/lib/rankEngine";

export const metadata = generateRankMetadata({
  title: "Privacy Policy — Citiviser",
  description: "Read how Citiviser collects, uses, stores and protects account, host, inquiry and booking information, and how to submit privacy requests.",
  urlPath: "/privacy",
  keywords: ["Citiviser privacy policy", "personal data", "booking privacy", "data deletion requests"],
});

export default function PrivacyPage() {
  return (
    <div className="min-h-screen">
      <div className="bg-gradient-to-r from-navy to-blue py-12">
        <div className="container">
          <h1 className="font-display font-black text-4xl text-white mb-2">Privacy Policy</h1>
          <p className="text-slate-300">Last updated: 29 September 2026</p>
        </div>
      </div>

      <div className="container max-w-3xl py-12 space-y-8 text-sm text-slate-600 leading-relaxed">
        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">1. Data We Collect</h2>
          <p>When you use Citiviser, we may collect your name and email address through the configured sign-in provider, phone number when you make a booking or list a property, booking details such as event date, venue, and guest count, UTR references submitted by guests, and venue details and photos provided by hosts. A submitted UTR is a user-provided reference, not independent proof of a bank transfer.</p>
          <p className="mt-3">A previous version of the host quote form accepted an optional electricity bill or lease upload intended to support a claim to an unclaimed listing. That file was sent to Cloudinary, but the current quote server action did not use it to verify identity or ownership or retain its URL. The upload control has been removed. Earlier uploads or legacy document URLs may remain in Cloudinary or older records; no automatic deletion period for those legacy items is implemented. Such a file was not a verification badge or proof of a vetted host, and a direct media URL may allow access to the file. Email citiviser@gmail.com to request a review and removal of a legacy upload. Avoid sharing sensitive documents unless specifically required, and redact information that is not needed.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">2. How We Use Your Data</h2>
          <p>Your data is used to operate accounts, listings, booking requests, host quotes, submitted UTR references, status updates, support, and AI-assisted content features. Hosts may receive guest contact details associated with a request or booking so they can respond and coordinate directly. The host, not Citiviser, checks the transfer against their bank statement. We do not sell your data to third parties.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">3. Data Storage</h2>
          <p>Application records are stored in Supabase Postgres with Row Level Security; venue photos are stored in Cloudinary. Older host-document uploads, if any, may remain in Cloudinary or legacy database records and do not have a confirmed automatic deletion period. Auth is via Supabase Auth (Google OAuth, email OTP). AI runs on Groq server-side. Analytics uses Vercel Analytics and Microsoft Clarity. We retain booking data for 3 years for dispute resolution purposes. You can request deletion of your account and data, including review of legacy document files, by emailing citiviser@gmail.com.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">4. AI Processing</h2>
          <p>Some blog posts, listing copy, search queries, and images may be sent to AI services (including Groq) for assistance or content review. AI output can be inaccurate and does not verify property identity, ownership, existence, image authenticity, or a payment. Do not include sensitive personal information in public content or AI prompts.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">5. Cookies</h2>
          <p>Citiviser uses Supabase session cookies (sb-*) plus a legacy citiviser_token cookie to maintain login state. These are essential. We use privacy-friendly analytics (Vercel Analytics, Microsoft Clarity) which may set measurement cookies — see their policies for details.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">6. Your Rights</h2>
          <p>You may request access to your personal data, corrections, deletion of your account, or withdrawal of consent where applicable by contacting us at citiviser@gmail.com. Signing out alone does not delete data already collected. Some records may need to be retained for legal, security, or dispute-resolution purposes; we will review deletion requests accordingly.</p>
        </section>

        <section>
          <h2 className="font-display font-black text-xl text-slate-900 mb-3">7. Contact</h2>
          <p>For privacy questions or requests, email citiviser@gmail.com.</p>
        </section>
      </div>
    </div>
  );
}
