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
      title: "4. Payment, Evidence and Fees",
      content: `The current platform terms set zero booking commission for guests and hosts and a ₹0 platform fee in this booking flow. Checkout calculates a 20% advance from the host's final quote; it is paid peer-to-peer from guest to host via UPI. The advance is rounded to the nearest rupee. The remaining quoted balance is due directly to the host on terms the host states in the quote; Citiviser does not collect it. Citiviser does not store payment-card information, bank credentials or bank statements, and does not receive, hold, escrow, transfer or disburse the money. A submitted UTR is a claim by the guest: the system checks its shape and refuses a UTR that is already on record, but it does not check that a transfer happened. Only the host can confirm receipt, after checking their own bank statement, and only that confirmation is shown as “Payment confirmed by host”. Host UPI details are provided only for the guest-owned, active quote checkout. Separate promotional or placement services, if offered, may have their own disclosed price.`,
    },
    {
      id: "cancellation",
      title: "5. Cancellation and Refund Policy",
      content: `Guest cancellations are allowed only before the event or stay starts. For a stay, the start is 00:00 India time on the check-in date. For an event, the start is the agreed time, or 23:59 India time on the event date when no time was agreed. After the start, only the host or support can act.

If the host confirmed the advance, the policy refund amount is: 50% of the advance at 72 or more hours before the start; 25% from 24 to under 72 hours; 0% under 24 hours. Amounts are rounded to the nearest rupee. If the host did not confirm the payment, no refund amount is recorded and the guest must raise any transfer claim directly with the host and their bank.

A host who cancels a confirmed booking owes the whole confirmed advance back to the guest. The application records that obligation as a “refund due”. A refund is “reported by host” only when the host records in the app that they sent it. Citiviser does not hold funds, initiate the transfer, reverse it, or verify that it arrived, and it never labels a booking “Refunded”. Check your own bank or UPI app before relying on a refund. A cancellation status or a host report is not proof that money was returned.`,
    },
    {
      id: "hosts",
      title: "6. Host Obligations",
      content: `A host must provide an accurate UPI ID that belongs to them, check each submitted UTR against their own bank statement before confirming, and report the exact amount when they send money back. A host must not confirm a payment they cannot see, must not mark a refund as sent before sending it, and must not ask a guest to pay outside the quoted terms. A host cancellation of a confirmed booking creates an obligation to return the full confirmed advance within a reasonable time. Citiviser may suspend a host account for false payment confirmation, a false refund report, or a failure to return an advance after a host cancellation.`,
    },
    {
      id: "disputes",
      title: "7. Disputes",
      content: `If a host does not confirm a submitted UTR within 48 hours, or before the event or stay starts, the guest should contact the host and then Citiviser support. If a host does not return a recorded refund due, the guest should contact the host, keep written messages and bank evidence, and contact Citiviser support. Citiviser can record the dispute, suspend an account, and share the recorded facts, but it cannot reverse or retrieve a UPI transfer; contact your bank or UPI provider for that. Citiviser is not a party to the guest-host payment and does not decide whether a bank transfer happened.`,
    },
    {
      id: "ai",
      title: "8. AI Moderation",
      content: `AI tools may assist with listing copy, search, or content review. They can be inaccurate and do not verify a property's existence, ownership, identity, images, amenities, price, availability, or an article's factual accuracy. Publication or an AI-assisted review is not a guarantee or physical inspection. Listings remain subject to platform review and applicable host responsibilities.`,
    },
    {
      id: "liability",
      title: "9. Limitation of Liability",
      content: `Citiviser is not liable for disputes between hosts and guests regarding the condition or amenities of a venue. We provide a platform for discovery and booking — the contractual relationship for the event itself is between the host and guest. Citiviser's maximum liability in any dispute is limited to the advance amount shown on the booking.`,
    },
    {
      id: "prohibited",
      title: "10. Prohibited Use",
      content: `You may not use Citiviser to list or book venues for illegal activities, to submit fraudulent UTRs or payment claims, to create fake reviews or listings, or to circumvent our booking and payment system. Violations result in immediate account suspension.`,
    },
    {
      id: "contact",
      title: "11. Contact",
      content: `For platform issues or a payment dispute, contact us at citiviser@gmail.com. Response times may vary. Because UPI payments are made directly to the host, contact your bank or UPI provider about a transfer; Citiviser cannot reverse or retrieve it.`,
    },
  ];

  return (
    <div className="min-h-screen">
      <div className="bg-gradient-to-r from-navy to-blue py-12">
        <div className="container">
          <h1 className="font-display font-black text-4xl text-white mb-2">Terms of Service</h1>
          <p className="text-slate-300">Last updated: 25 December 2026</p>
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
