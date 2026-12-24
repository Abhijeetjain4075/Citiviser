import { generateRankMetadata } from "@/lib/rankEngine";

export const metadata = generateRankMetadata({
  title: "Terms of Service — Citiviser",
  description: "Citiviser platform terms, booking policy, cancellation policy and payment terms.",
  urlPath: "/terms",
  type: "website",
});

export default function TermsPage() {
  const sections = [
    {
      id: "general",
      title: "1. General Terms",
      content: `Citiviser is a discovery and coordination platform connecting guests with venue and stay hosts. By using Citiviser, you agree to these terms. Citiviser does not own the properties listed on the platform.`,
    },
    {
      id: "bookings",
      title: "2. Booking Process",
      content: `The guest submits an event-date inquiry, or a check-in and check-out range for a stay; neither reserves a venue, a date or a time. The host may send a quote with an expiry. If the guest accepts, the guest pays the quoted advance directly to the host through UPI and submits the 12-character alphanumeric UTR. The host must check the transfer against their own bank statement. A booking is confirmed only when the host confirms it in the platform; there is no guaranteed two-hour confirmation time. The current guest request form records a date, not an agreed event time. Confirm the exact time and remaining balance directly with the host. Citiviser does not process, hold, or escrow the transfer.`,
    },
    {
      id: "stays",
      title: "3. Stays: Dates, Nights and Availability",
      content: `A stay request needs a check-in date and a check-out date. Both are calendar dates in India time. The check-out day is not a night: a stay from 12 January to 15 January is three nights. Check-out must be after check-in, a stay can be at most 90 nights, and a same-day range is not a stay. A stay quote must state a nightly rate, the number of nights it covers and any mandatory fees. The total is the nightly rate multiplied by the nights, plus mandatory fees. Taxes are included only when the host says so; otherwise treat them as extra or unknown. Citiviser does not show live availability and does not synchronise with the host's calendar. A stay request is only a request: the host confirms the date range, the final terms and the house rules. A quoted stay has an expiry, and it always ends by the start of the check-in day. A confirmed stay blocks other guests from requesting the same nights. Confirm check-in time, age rules, identity documents and any optional extras directly with the host.`,
    },
    {
      id: "payment",
      title: "4. Payment & Fees",
      content: `The current platform terms set zero booking commission for guests and hosts and a ₹0 platform fee in this booking flow. Checkout calculates a 20% advance from the host's final quote; it is paid peer-to-peer from guest to host via UPI. Citiviser does not store payment-card information and does not receive or disburse the money. Duplicate UTRs are rejected by the system, but an accepted UTR is not proof that a transfer settled; the host must check their bank statement. Host UPI details are provided only for the guest-owned, active quote checkout. Separate promotional or placement services, if offered, may have their own disclosed price.`,
    },
    {
      id: "cancellation",
      title: "5. Cancellation Policy",
      content: `Guest cancellations: 72 or more hours before the event, the policy refund amount is 50% of the advance; from 24 to under 72 hours, it is 25%; under 24 hours, it is 0%. For date-only bookings without a recorded time, the cutoff is calculated using 23:59 India time on the event date. Any refund is settled directly by the host; Citiviser does not hold funds, initiate the transfer, or guarantee that it has been sent. For a host cancellation, contact the host promptly to arrange return of the advance and contact Citiviser support if needed. A cancellation status in the app is not proof of a completed refund.`,
    },
    {
      id: "ai",
      title: "6. AI Moderation",
      content: `AI tools may assist with listing copy, search, or content review. They can be inaccurate and do not verify a property's existence, ownership, identity, images, amenities, price, availability, or an article's factual accuracy. Publication or an AI-assisted review is not a guarantee or physical inspection. Listings remain subject to platform review and applicable host responsibilities.`,
    },
    {
      id: "liability",
      title: "7. Limitation of Liability",
      content: `Citiviser is not liable for disputes between hosts and guests regarding the condition or amenities of a venue. We provide a platform for discovery and booking — the contractual relationship for the event itself is between the host and guest. Citiviser's maximum liability in any dispute is limited to the advance amount shown on the booking.`,
    },
    {
      id: "prohibited",
      title: "8. Prohibited Use",
      content: `You may not use Citiviser to list or book venues for illegal activities, to submit fraudulent UTRs or payment claims, to create fake reviews or listings, or to circumvent our booking and payment system. Violations result in immediate account suspension.`,
    },
    {
      id: "contact",
      title: "9. Contact",
      content: `For platform issues or a payment dispute, contact us at citiviser@gmail.com. Response times may vary. Because UPI payments are made directly to the host, contact your bank or UPI provider about a transfer; Citiviser cannot reverse or retrieve it.`,
    },
  ];

  return (
    <div className="min-h-screen">
      <div className="bg-gradient-to-r from-navy to-blue py-12">
        <div className="container">
          <h1 className="font-display font-black text-4xl text-white mb-2">Terms of Service</h1>
          <p className="text-slate-300">Last updated: 29 September 2026</p>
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
