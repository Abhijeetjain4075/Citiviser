"use client";

// components/VenueBookingWidget.tsx — Airbnb-style inline booking card.
//
// REWIRE: previously required a silent Firebase anonymous sign-in before
// writing the lead to Firestore (both dead in production → every booking
// attempt failed). Now calls the `submitLead` server action which persists
// straight to Postgres. No auth wall for guests.
//
// DESIGN: replaces the modal "sales trap" with an always-visible card —
// price header, date picker, guest stepper, live 20%-advance breakdown,
// and a persistent trust footer. Sticky positioning handled by parent.

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Users, ArrowRight, Loader2, ShieldCheck, Minus, Plus, BadgeIndianRupee } from "lucide-react";
import { submitLead } from "@/app/actions/leads";
import { formatINR } from "@/lib/utils";
import type { Venue } from "@/types";

const EVENT_TYPES = ["Wedding", "Reception", "Birthday", "Corporate Event", "Anniversary", "Engagement", "Conference", "Party", "Other"];

export default function VenueBookingWidget({ venue }: { venue: Venue }) {
  const router = useRouter();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [guestName, setGuestName]   = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [eventDate, setEventDate]   = useState("");
  const [guestCount, setGuestCount] = useState<number>(Math.min(venue.minGuestCapacity || 50, venue.maxGuestCapacity || 500));
  const [eventType, setEventType]   = useState("Wedding");

  const hasPrice = !!venue.price && venue.price > 0;
  const today = useMemo(() => new Date().toISOString().split("T")[0], []);

  // Live Airbnb-style price breakdown (20% advance locks the slot).
  const breakdown = useMemo(() => {
    if (!hasPrice) return null;
    const total = Math.round(venue.price);
    const advance = Math.max(1, Math.round(total * 0.2));
    return { total, advance, balance: total - advance };
  }, [hasPrice, venue.price]);

  // Capacity-aware stepper bounds.
  const minG = venue.minGuestCapacity || 1;
  const maxG = venue.maxGuestCapacity || 100000;
  const stepGuests = (delta: number) =>
    setGuestCount((g) => Math.min(maxG, Math.max(minG, (g || minG) + delta)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate || !guestName || guestPhone.length !== 10) {
      setErrorMsg("Please fill your name, a valid 10-digit WhatsApp number and an event date.");
      return;
    }
    setErrorMsg("");
    setIsSubmitting(true);

    const result = await submitLead({
      venueId: venue.id,
      guestName,
      guestPhone,
      eventDate,
      guestCount,
      eventType: eventType || "Wedding",
    });

    if (result.success) {
      router.push(`/track/${result.data!.leadId}`);
      return;
    }
    setErrorMsg(result.error || "Could not submit your request. Please try again.");
    setIsSubmitting(false);
  };

  return (
    <div className="bg-white rounded-[1.5rem] border border-gray-200 shadow-[0_16px_48px_rgba(10,77,146,0.10)] p-6 md:p-7">
      {/* ── PRICE HEADER ── */}
      <div className="flex items-baseline justify-between gap-3 mb-5">
        {hasPrice ? (
          <p className="text-[1.65rem] leading-none font-black text-gray-900 tracking-tight">
            {formatINR(venue.price)}
            <span className="text-sm font-bold text-gray-400"> / day</span>
          </p>
        ) : (
          <p className="text-xl font-black text-gray-900 tracking-tight">Price on request</p>
        )}
        <span className="flex items-center gap-1 text-[11px] font-black text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded-full uppercase tracking-wider">
          <ShieldCheck className="w-3 h-3" /> 0% fee
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" aria-label={`Request a quote for ${venue.propertyName}`}>
        {errorMsg && (
          <div role="alert" className="bg-red-50 border border-red-100 text-red-600 px-4 py-2.5 rounded-xl text-xs font-bold">
            {errorMsg}
          </div>
        )}

        {/* Date + Occasion */}
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1 space-y-1.5">
            <label htmlFor="vw-date" className="text-[10px] font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[#F26B21]" /> Event date
            </label>
            <input
              id="vw-date" type="date" required min={today} value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
            />
          </div>
          <div className="col-span-2 sm:col-span-1 space-y-1.5">
            <label htmlFor="vw-type" className="text-[10px] font-black text-gray-500 uppercase tracking-widest block">Occasion</label>
            <select
              id="vw-type" value={eventType} onChange={(e) => setEventType(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all appearance-none"
            >
              {EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>

        {/* Guest stepper */}
        <div className="space-y-1.5">
          <span id="vw-guests-label" className="text-[10px] font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
            <Users className="w-3 h-3 text-[#F26B21]" /> Guests
          </span>
          <div className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded-xl px-3 py-2">
            <button
              type="button" onClick={() => stepGuests(-1)} disabled={guestCount <= minG}
              aria-label="Decrease guests"
              className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-colors disabled:opacity-30 disabled:hover:border-gray-300 disabled:hover:text-gray-600"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="font-black text-gray-900 tabular-nums" aria-live="polite">{guestCount.toLocaleString("en-IN")}</span>
            <button
              type="button" onClick={() => stepGuests(1)} disabled={guestCount >= maxG}
              aria-label="Increase guests"
              className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-colors disabled:opacity-30 disabled:hover:border-gray-300 disabled:hover:text-gray-600"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          {maxG < 100000 && (
            <p className="text-[11px] font-semibold text-gray-400 px-1">Capacity {minG.toLocaleString("en-IN")}–{maxG.toLocaleString("en-IN")} guests</p>
          )}
        </div>

        {/* Live breakdown */}
        {breakdown && (
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 space-y-1.5 text-sm font-bold text-gray-600" aria-label="Payment breakdown">
            <div className="flex justify-between"><span>Total (day rate)</span><span className="tabular-nums">{formatINR(breakdown.total)}</span></div>
            <div className="flex justify-between text-[#0A4D92]"><span>Advance now · 20%</span><span className="tabular-nums">{formatINR(breakdown.advance)}</span></div>
            <div className="flex justify-between"><span>Balance at venue</span><span className="tabular-nums">{formatINR(breakdown.balance)}</span></div>
            <div className="flex justify-between text-emerald-600 pt-1 border-t border-slate-200/70">
              <span>Citiviser service fee</span><span className="tabular-nums">₹0</span>
            </div>
          </div>
        )}

        {/* Contact capture */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="vw-name" className="sr-only">Your name</label>
            <input
              id="vw-name" type="text" required autoComplete="name" placeholder="Your name"
              value={guestName} onChange={(e) => setGuestName(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="vw-phone" className="sr-only">WhatsApp number</label>
            <input
              id="vw-phone" type="tel" required inputMode="numeric" maxLength={10} placeholder="WhatsApp number"
              value={guestPhone} onChange={(e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
            />
          </div>
        </div>

        <button
          type="submit" disabled={isSubmitting}
          className="w-full bg-gradient-to-r from-[#0A4D92] to-[#083d75] hover:from-[#083d75] hover:to-[#062f5c] text-white font-black text-base py-3.5 rounded-2xl shadow-lg shadow-[#0A4D92]/20 transition-all hover:-translate-y-0.5 active:scale-[0.99] disabled:opacity-70 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>Processing <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /></>
          ) : (
            <>{hasPrice ? "Request to book" : "Ask for a quote"} <ArrowRight className="w-4.5 h-4.5" aria-hidden="true" /></>
          )}
        </button>

        <p className="text-center text-[11px] font-bold text-gray-400 flex items-center justify-center gap-1.5">
          <BadgeIndianRupee className="w-3.5 h-3.5" />
          You pay the host directly — never Citiviser.
        </p>
      </form>
    </div>
  );
}
