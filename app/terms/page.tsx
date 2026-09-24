import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service — Citiviser",
  description: "Citiviser platform terms, booking policy, cancellation policy and payment terms.",
};

export default function TermsPage() {
  const sections = [
    {
      id: "general",
      title: "1. General Terms",
      content: `Citiviser is a marketplace platform connecting venue hosts and guests for event bookings. By using Citiviser, you agree to these terms. Citiviser acts as an intermediary — we do not own any venues listed on the platform.`,
    },
    {
      id: "bookings",
      title: "2. Booking Process",
      content: `Bookings are processed in four stages: (1) Slot Intent — your chosen date and time slot is recorded as a booking intent; (2) Payment — you pay a 20% advance via UPI directly to the host's verified UPI ID shown at checkout (Citiviser never holds guest funds); (3) UTR Submission — you submit your 12-character alphanumeric Unique Transaction Reference after paying; (4) Confirmation — the host confirms within 2 hours of verifying the UTR in their own bank statement. The remaining 80% is paid directly to the host on the event day.`,
    },
    {
      id: "payment",
      title: "3. Payment & Fees",
      content: `Citiviser charges zero commission — guest commission 0%, host commission 0%, platform fee ₹0. The 20% advance is paid peer-to-peer from guest to host via UPI. Citiviser does not store payment card information and never touches the money flow. Duplicate UTRs are automatically rejected by our system to prevent fraud. Host UPI IDs are shown only after a quote is issued.`,
    },
    {
      id: "cancellation",
      title: "4. Cancellation Policy",
      content: `Guest cancellations: If you cancel 72+ hours before the event, you receive 50% of the advance payment as a refund. If you cancel between 24–72 hours before the event, you receive 25% of the advance. Cancellations under 24 hours before the event are non-refundable. Host cancellations: If a host cancels a confirmed booking, 100% of the advance paid is refunded to the guest within 5–7 business days.`,
    },
    {
      id: "ai",
      title: "5. AI Moderation",
      content: `All venue listings and blog posts on Citiviser are evaluated by our AI system before going live. The AI checks for content quality, relevance, accuracy, and compliance with our guidelines. AI decisions are final for initial screening, but you may contact us if you believe a listing was incorrectly rejected.`,
    },
    {
      id: "liability",
      title: "6. Limitation of Liability",
      content: `Citiviser is not liable for disputes between hosts and guests regarding the condition or amenities of a venue. We provide a platform for discovery and booking — the contractual relationship for the event itself is between the host and guest. Citiviser's maximum liability in any dispute is limited to the advance amount shown on the booking.`,
    },
    {
      id: "prohibited",
      title: "7. Prohibited Use",
      content: `You may not use Citiviser to list or book venues for illegal activities, to submit fraudulent UTRs or payment claims, to create fake reviews or listings, or to circumvent our booking and payment system. Violations result in immediate account suspension.`,
    },
    {
      id: "contact",
      title: "8. Contact",
      content: `For disputes, refund requests, or platform issues, contact us at citiviser@gmail.com. We aim to respond within 24–48 hours.`,
    },
  ];

  return (
    <div className="min-h-screen">
      <div className="bg-gradient-to-r from-navy to-blue py-12">
        <div className="container">
          <h1 className="font-display font-black text-4xl text-white mb-2">Terms of Service</h1>
          <p className="text-slate-300">Last updated: 24 September 2026</p>
        </div>
      </div>

      <div className="container max-w-3xl py-12">
        {/* Quick nav */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-8">
          <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Jump to section</p>
          <div className="flex flex-wrap gap-2">
            {sections.map(s => (
              <a key={s.id} href={`#${s.id}`}
                className="text-xs font-bold text-blue bg-blue-soft px-3 py-1 rounded-full hover:bg-blue hover:text-white transition-all">
                {s.title.split(". ")[1]}
              </a>
            ))}
          </div>
        </div>

        <div className="space-y-8">
          {sections.map(s => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="font-display font-black text-xl text-slate-900 mb-3">{s.title}</h2>
              <p className="text-slate-600 leading-relaxed text-sm">{s.content}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}


