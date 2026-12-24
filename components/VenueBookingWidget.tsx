"use client";

// Quote-request card: submitting creates an inquiry only. It does not reserve
// availability, issue a final price, or collect a payment.
//
// Stays use a check-in / check-out range. The night count shown here is a
// preview only: the server recomputes it on the Indian calendar and is the
// source of truth for the quote.
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Calendar, Users, ArrowRight, Loader2, Minus, Plus, BadgeIndianRupee, MoonStar } from "lucide-react";
import { submitLead } from "@/app/actions/leads";
import { formatINR, todayIST } from "@/lib/utils";
import { normalizeGuestCapacity } from "@/lib/venueCapacity";
import { addCalendarDays, nightsBetween, normalizePriceUnit, STAY_MAX_NIGHTS } from "@/lib/stayBooking";

export type BookingCardVenue = {
  id: string;
  propertyName: string;
  // null means unknown: the card shows "Price on host quote" and never ₹0.
  price: number | string | null;
  priceUnit?: string | null;
  listingType?: string | null;
  minGuestCapacity?: number | null;
  maxGuestCapacity?: number | null;
};

const EVENT_TYPES = ["Wedding", "Reception", "Birthday", "Corporate Event", "Anniversary", "Engagement", "Conference", "Party", "Other"];
const PRICE_UNIT_LABELS: Record<string, string> = {
  day: "/ day",
  night: "/ night",
  event: "/ event",
  hour: "/ hour",
};

export default function VenueBookingWidget({ venue }: { venue: BookingCardVenue }) {
  const router = useRouter();
  const isStay = venue.listingType === "Stay";
  const listedPrice = Number(venue.price);
  const hasPrice = Number.isFinite(listedPrice) && listedPrice > 0;
  const unit = normalizePriceUnit(venue.priceUnit);
  const unitLabel = unit ? PRICE_UNIT_LABELS[unit] : " (host-listed rate)";
  const perNight = unit === "night";
  const { minGuestCapacity: minG, maxGuestCapacity: maxG } = normalizeGuestCapacity(venue);
  const today = useMemo(() => todayIST(), []);

  const [isSubmitting, setIsSubmitting] = useState(false);
  // Stable per-attempt retry key: a double click or lost response must not
  // create a second inquiry.
  const idempotencyKeyRef = useRef<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [checkInDate, setCheckInDate] = useState("");
  const [checkOutDate, setCheckOutDate] = useState("");
  const [guestCount, setGuestCount] = useState<number>(() => maxG !== null ? Math.min(Math.max(minG, 50), maxG) : Math.max(minG, 50));
  const [eventType, setEventType] = useState("Wedding");

  // Preview only. A zero or negative difference means the range is not ready.
  const nights = checkInDate && checkOutDate ? nightsBetween(checkInDate, checkOutDate) : null;
  const validNights = nights !== null && nights > 0 && nights <= STAY_MAX_NIGHTS;
  const earliestCheckOut = checkInDate ? addCalendarDays(checkInDate, 1) ?? undefined : undefined;

  const stepGuests = (delta: number) => setGuestCount((count) => {
    const next = Math.max(minG, count + delta);
    return maxG !== null ? Math.min(maxG, next) : next;
  });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!guestName.trim() || guestPhone.length !== 10) {
      setErrorMsg("Please enter your name and a valid 10-digit phone number.");
      return;
    }
    if (isStay) {
      if (!checkInDate || !checkOutDate) {
        setErrorMsg("Please choose your check-in and check-out dates.");
        return;
      }
      if (!validNights) {
        setErrorMsg("Check-out must be after check-in, and a stay can be at most 90 nights.");
        return;
      }
    } else if (!eventDate) {
      setErrorMsg("Please choose your event date.");
      return;
    }
    setErrorMsg("");
    setIsSubmitting(true);
    try {
      idempotencyKeyRef.current ??= crypto.randomUUID();
      const result = await submitLead({
        venueId: venue.id,
        guestName: guestName.trim(),
        guestPhone,
        ...(isStay
          ? { checkInDate, checkOutDate }
          : { eventDate }),
        guestCount,
        eventType: eventType || "Other",
        idempotencyKey: idempotencyKeyRef.current,
      });
      if (result.success && result.data?.leadId) {
        router.push(`/track/${result.data.leadId}`);
        return;
      }
      setErrorMsg(result.error || "Could not submit your request. Please try again.");
    } catch {
      setErrorMsg("Could not submit your request. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-card border border-gray-200 shadow-[0_16px_48px_rgba(10,77,146,0.10)] p-6 md:p-7">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        {hasPrice && (unit !== null) ? (
          <p className="text-[1.65rem] leading-none font-black text-gray-900 tracking-tight">
            {formatINR(listedPrice)}
            <span className="text-sm font-bold text-gray-500">{unitLabel}</span>
          </p>
        ) : (
          <p className="text-xl font-black text-gray-900 tracking-tight">Price on host quote</p>
        )}
        <span className="flex items-center gap-1 text-micro font-black text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded-full uppercase tracking-wider">
          <BadgeIndianRupee className="w-3 h-3" aria-hidden="true" /> ₹0 Citiviser booking fee
        </span>
      </div>
      <p className="text-xs text-gray-500 leading-relaxed mb-5">
        {isStay
          ? "Listed nightly rate is supplied by the host. The host confirms the date range and sends the final per-night quote."
          : "Any listed price is supplied by the host and may not be the final quote."}
      </p>

      <form onSubmit={handleSubmit} className="space-y-4" aria-label={`Request a quote for ${venue.propertyName}`}>
        {errorMsg && (
          <div role="alert" className="bg-red-50 border border-red-100 text-red-600 px-4 py-2.5 rounded-xl text-xs font-bold">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          {isStay ? (
            <>
              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <label htmlFor="vw-checkin" className="text-micro font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#c2410c]" aria-hidden="true" /> Check-in
                </label>
                <input
                  id="vw-checkin" type="date" required min={today} value={checkInDate}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                />
              </div>
              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <label htmlFor="vw-checkout" className="text-micro font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
                  <MoonStar className="w-3 h-3 text-[#c2410c]" aria-hidden="true" /> Check-out
                </label>
                <input
                  id="vw-checkout" type="date" required min={earliestCheckOut ?? today} value={checkOutDate}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                />
              </div>
              <p className="col-span-2 text-xs font-bold text-gray-600" aria-live="polite">
                {validNights
                  ? `${nights} night${nights === 1 ? "" : "s"}`
                  : "Choose both dates. Check-out must be after check-in."}
                {validNights && perNight && hasPrice && (
                  <span className="block text-micro font-semibold text-gray-500 mt-1">
                    Preview at the listed rate: {formatINR(listedPrice)} × {nights} = {formatINR(listedPrice * nights!)} before fees and taxes. The host confirms the final quote.
                  </span>
                )}
              </p>
              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <label htmlFor="vw-type" className="text-micro font-black text-gray-500 uppercase tracking-widest block">Occasion</label>
                <select
                  id="vw-type" value={eventType} onChange={(e) => setEventType(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all appearance-none"
                >
                  {EVENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </div>
            </>
          ) : (
            <>
              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <label htmlFor="vw-date" className="text-micro font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#c2410c]" aria-hidden="true" /> Event date
                </label>
                <input
                  id="vw-date" type="date" required min={today} value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                />
              </div>
              <div className="col-span-2 sm:col-span-1 space-y-1.5">
                <label htmlFor="vw-type" className="text-micro font-black text-gray-500 uppercase tracking-widest block">Occasion</label>
                <select
                  id="vw-type" value={eventType} onChange={(e) => setEventType(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all appearance-none"
                >
                  {EVENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="space-y-1.5" role="group" aria-labelledby="vw-guests-label">
          <span id="vw-guests-label" className="text-micro font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
            <Users className="w-3 h-3 text-[#c2410c]" aria-hidden="true" /> Guests
          </span>
          <div className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded-xl px-3 py-2">
            <button type="button" onClick={() => stepGuests(-1)} disabled={guestCount <= minG} aria-label="Decrease guests"
              className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-colors disabled:opacity-30">
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="font-black text-gray-900 tabular-nums" aria-live="polite">{guestCount.toLocaleString("en-IN")}</span>
            <button type="button" onClick={() => stepGuests(1)} disabled={maxG !== null && guestCount >= maxG} aria-label="Increase guests"
              className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center text-gray-600 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-colors disabled:opacity-30">
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          {maxG !== null && <p className="text-micro font-semibold text-gray-500 px-1">Listed capacity: {minG.toLocaleString("en-IN")}–{maxG.toLocaleString("en-IN")} guests</p>}
        </div>

        <p className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-xs font-medium leading-relaxed text-gray-600">
          {isStay
            ? "This request does not reserve the stay and does not charge you. Citiviser does not show live availability: the host confirms the date range, the nightly rate and the house rules."
            : "This request does not reserve a date or charge you. The host will provide the final quote and terms; confirm availability and event time directly."}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="vw-name" className="sr-only">Your name</label>
            <input id="vw-name" type="text" required autoComplete="name" placeholder="Your name" maxLength={80}
              value={guestName} onChange={(e) => setGuestName(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="vw-phone" className="sr-only">Phone number</label>
            <input id="vw-phone" type="tel" required inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="Phone number"
              value={guestPhone} onChange={(e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all" />
          </div>
        </div>
        <p className="text-micro text-gray-500 leading-relaxed">
          By sending this request, you agree that your contact details may be shared with the host so they can respond. See the <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>

        <button type="submit" disabled={isSubmitting}
          className="w-full bg-gradient-to-r from-[#0A4D92] to-[#083d75] hover:from-[#083d75] hover:to-[#062f5c] text-white font-black text-base py-3.5 rounded-2xl shadow-lg shadow-[#0A4D92]/20 transition-all hover:-translate-y-0.5 active:scale-[0.99] disabled:opacity-70 disabled:hover:translate-y-0 flex items-center justify-center gap-2">
          {isSubmitting ? <>Sending request <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /></> : <>Request a quote <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" /></>}
        </button>

        <p className="text-center text-micro font-bold text-gray-500 flex items-center justify-center gap-1.5">
          <BadgeIndianRupee className="w-3.5 h-3.5" aria-hidden="true" />
          No payment is taken with this inquiry. If you accept a quote, you pay the host directly.
        </p>
      </form>
    </div>
  );
}
