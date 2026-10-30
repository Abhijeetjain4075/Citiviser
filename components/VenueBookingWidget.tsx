"use client";

// Quote-request card: submitting creates a verified-account inquiry only.
// It does not reserve availability, issue a final price, or collect payment.
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Calendar, Users, ArrowRight, Loader2, Minus, Plus, BadgeIndianRupee } from "lucide-react";
import { submitLead } from "@/app/actions/leads";
import { formatINR } from "@/lib/utils";
import { earliestBookableDateIST } from "@/lib/bookingPolicy";
import { normalizeGuestCapacity } from "@/lib/venueCapacity";

export type BookingCardVenue = {
  id: string;
  propertyName: string;
  price: number | string;
  priceUnit?: string;
  minGuestCapacity?: number | null;
  maxGuestCapacity?: number | null;
  listingType?: "Venue" | "Stay" | null;
};

const EVENT_TYPES = ["Wedding", "Reception", "Birthday", "Corporate Event", "Anniversary", "Engagement", "Conference", "Party", "Other"];
const PRICE_UNIT_LABELS: Record<string, string> = {
  day: "/ day", per_day: "/ day",
  night: "/ night", per_night: "/ night",
  event: "/ event", per_event: "/ event",
  hour: "/ hour", per_hour: "/ hour",
};

function nextIsoDate(value: string): string {
  const parts = value.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) return earliestBookableDateIST();
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1)).toISOString().slice(0, 10);
}

export default function VenueBookingWidget({ venue }: { venue: BookingCardVenue }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isStay = venue.listingType === "Stay";
  const listedPrice = Number(venue.price);
  const hasPrice = Number.isFinite(listedPrice) && listedPrice > 0;
  const unitLabel = PRICE_UNIT_LABELS[String(venue.priceUnit || "").toLowerCase()] || " (host-listed rate)";
  const { minGuestCapacity: minG, maxGuestCapacity: maxG } = normalizeGuestCapacity(venue);
  const minimumBookingDate = useMemo(() => earliestBookableDateIST(), []);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [checkoutDate, setCheckoutDate] = useState("");
  const [guestCount, setGuestCount] = useState<number>(() => maxG !== null ? Math.min(Math.max(minG, 50), maxG) : Math.max(minG, 50));
  const [eventType, setEventType] = useState("Wedding");

  useEffect(() => {
    if (user) {
      setShowLogin(false);
      setErrorMsg("");
    }
  }, [user]);

  const stepGuests = (delta: number) => setGuestCount((count) => {
    const next = Math.max(minG, count + delta);
    return maxG !== null ? Math.min(maxG, next) : next;
  });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (authLoading) return;
    if (!user) {
      setShowLogin(true);
      setErrorMsg("Sign in with a verified email before sending an inquiry.");
      return;
    }
    if (!user.email || !user.emailVerified) {
      setErrorMsg("Verify your email address before sending an inquiry.");
      return;
    }
    if (!eventDate || !guestName.trim() || guestPhone.length !== 10) {
      setErrorMsg("Please enter your name, a valid 10-digit phone number, and an event date.");
      return;
    }
    if (isStay && (!checkoutDate || checkoutDate <= eventDate)) {
      setErrorMsg("Choose a check-out date after your check-in date.");
      return;
    }
    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const result = await submitLead({
        venueId: venue.id,
        guestName: guestName.trim(),
        guestPhone,
        eventDate,
        checkoutDate: isStay ? checkoutDate : undefined,
        guestCount,
        eventType: isStay ? "Stay" : (eventType || "Other"),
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
    <>
    <LoginModal open={showLogin} onClose={() => setShowLogin(false)} forceType="guest" />
    <div className="bg-white rounded-[1.5rem] border border-gray-200 shadow-[0_16px_48px_rgba(10,77,146,0.10)] p-6 md:p-7">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        {hasPrice ? (
          <p className="text-[1.65rem] leading-none font-black text-gray-900 tracking-tight">
            {formatINR(listedPrice)}
            <span className="text-sm font-bold text-gray-400">{unitLabel}</span>
          </p>
        ) : (
          <p className="text-xl font-black text-gray-900 tracking-tight">Price on host quote</p>
        )}
        <span className="flex items-center gap-1 text-[11px] font-black text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded-full uppercase tracking-wider">
          <BadgeIndianRupee className="w-3 h-3" aria-hidden="true" /> ₹0 Citiviser booking fee
        </span>
      </div>
      <p className="text-xs text-gray-500 leading-relaxed mb-5">Any listed price is supplied by the host and may not be the final quote.</p>

      <form onSubmit={handleSubmit} className="space-y-4" aria-label={`Request a quote for ${venue.propertyName}`}>
        {errorMsg && (
          <div role="alert" className="bg-red-50 border border-red-100 text-red-600 px-4 py-2.5 rounded-xl text-xs font-bold">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1 space-y-1.5">
            <label htmlFor="vw-date" className="text-[10px] font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[#F26B21]" aria-hidden="true" /> {isStay ? "Check-in date" : "Event date"}
            </label>
            <input
              id="vw-date" type="date" required min={minimumBookingDate} value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
            />
          </div>
          {isStay && (
            <div className="col-span-2 sm:col-span-1 space-y-1.5">
              <label htmlFor="vw-checkout" className="text-[10px] font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#F26B21]" aria-hidden="true" /> Check-out date
              </label>
              <input
                id="vw-checkout" type="date" required min={eventDate ? nextIsoDate(eventDate) : minimumBookingDate}
                value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
              />
            </div>
          )}
          {!isStay && <div className="col-span-2 sm:col-span-1 space-y-1.5">
            <label htmlFor="vw-type" className="text-[10px] font-black text-gray-500 uppercase tracking-widest block">Occasion</label>
            <select
              id="vw-type" value={eventType} onChange={(e) => setEventType(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all appearance-none"
            >
              {EVENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>}
        </div>

        <div className="space-y-1.5" role="group" aria-labelledby="vw-guests-label">
          <span id="vw-guests-label" className="text-[10px] font-black text-gray-500 uppercase tracking-widest flex items-center gap-1">
            <Users className="w-3 h-3 text-[#F26B21]" aria-hidden="true" /> Guests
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
          {maxG !== null && <p className="text-[11px] font-semibold text-gray-400 px-1">Listed capacity: {minG.toLocaleString("en-IN")}–{maxG.toLocaleString("en-IN")} guests</p>}
        </div>

        <p className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-xs font-medium leading-relaxed text-gray-600">
          This request does not reserve a date or charge you. The host will provide the final quote and terms; confirm availability and event time directly.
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
        <p className="text-[11px] text-gray-500 leading-relaxed">
          By sending this request, you agree that your contact details may be shared with the host so they can respond. See the <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>

        <button type="submit" disabled={isSubmitting || authLoading}
          className="w-full bg-gradient-to-r from-[#0A4D92] to-[#083d75] hover:from-[#083d75] hover:to-[#062f5c] text-white font-black text-base py-3.5 rounded-2xl shadow-lg shadow-[#0A4D92]/20 transition-all hover:-translate-y-0.5 active:scale-[0.99] disabled:opacity-70 disabled:hover:translate-y-0 flex items-center justify-center gap-2">
          {isSubmitting ? <>Sending request <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /></> : <>Request a quote <ArrowRight className="w-4.5 h-4.5" aria-hidden="true" /></>}
        </button>

        <p className="text-center text-[11px] font-bold text-gray-400 flex items-center justify-center gap-1.5">
          <BadgeIndianRupee className="w-3.5 h-3.5" aria-hidden="true" />
          No payment is taken with this inquiry. If you accept a quote, you pay the host directly.
        </p>
      </form>
    </div>
    </>
  );
}
