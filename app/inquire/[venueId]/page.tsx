"use client";

// app/inquire/[venueId]/page.tsx — Guest inquiry (lead) form.
//
// This page creates a quote inquiry through the Postgres-backed server action.
// The action requires a verified Supabase guest account and a published,
// claimed venue. Public venue context uses a safe column projection.

import { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Calendar, Users, ArrowRight, ShieldCheck, Loader2, MapPin, User, PartyPopper, Music, Wine, UtensilsCrossed, BadgeCheck } from "lucide-react";
import { submitLead } from "@/app/actions/leads";
import { formatINR } from "@/lib/utils";
import { getVenuePrice, getVenuePriceUnitLabel } from "@/lib/venuePricing";
import { earliestBookableDateIST } from "@/lib/bookingPolicy";

interface VenueContext {
  id: string;
  slug?: string;
  propertyName: string;
  propertyType?: string;
  listingType?: "Venue" | "Stay" | null;
  city?: string;
  price?: number | string | null;
  priceUnit?: string | null;
  minGuestCapacity?: number | null;
  maxGuestCapacity?: number | null;
  coverImage?: string | null;
  verified?: boolean;
  claimable?: boolean;
}

const EVENT_TYPES = ["Wedding", "Reception", "Birthday", "Corporate Event", "Anniversary", "Engagement", "Conference", "Party", "Other"];

function nextIsoDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return earliestBookableDateIST();
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export default function InquiryPage() {
  const params = useParams<{ venueId: string }>();
  const router = useRouter();
  const venueId = params?.venueId ?? "";
  const { user, loading: authLoading } = useAuth();
  const minimumBookingDate = earliestBookableDateIST();

  // ── 1. FORM STATE ────────────────────────────────────────────────────────
  const [guestName, setGuestName]   = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [eventDate, setEventDate]   = useState("");
  const [checkoutDate, setCheckoutDate] = useState("");
  const [guestCount, setGuestCount] = useState<number | "">("");
  const [eventType, setEventType]   = useState("Wedding");
  const [message, setMessage]       = useState("");
  const [djRequired, setDjRequired]           = useState(false);
  const [alcoholServed, setAlcoholServed]     = useState(false);
  const [outsideCatering, setOutsideCatering] = useState(false);

  // ── 2. UI & VENUE STATE ──────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [venue, setVenue] = useState<VenueContext | null>(null);
  const isStay = venue?.listingType === "Stay";
  const [errorMsg, setErrorMsg] = useState("");
  const [showLogin, setShowLogin] = useState(false);

  useEffect(() => {
    if (user) {
      setShowLogin(false);
      setErrorMsg("");
    }
  }, [user]);

  // ── 3. VENUE CONTEXT (public API, safe fields only) ──────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/venues/${encodeURIComponent(venueId)}`);
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json?.venue) setVenue(json.venue);
      } catch { /* header falls back to "this venue" */ }
    })();
    return () => { cancelled = true; };
  }, [venueId]);

  const venueName = venue?.propertyName || "this venue";

  // ── 4. SUBMIT (server action → Postgres) ─────────────────────────────────
  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue) {
      setErrorMsg("Venue details are still loading. Please try again.");
      return;
    }
    if (venue.claimable || venue.verified !== true) {
      setErrorMsg("This listing is not accepting inquiries until an administrator completes the host-authority review.");
      return;
    }
    if (!guestName.trim()) { setErrorMsg("Please enter your full name."); return; }
    if (!guestPhone.trim()) { setErrorMsg("Please enter your 10-digit WhatsApp number."); return; }
    if (!eventDate) { setErrorMsg("Please choose your event date."); return; }
    if (!guestCount) { setErrorMsg("Please enter your guest count."); return; }

    if (guestPhone.length !== 10) {
      setErrorMsg("Please enter a valid 10-digit WhatsApp number.");
      return;
    }
    if (authLoading) return;
    if (!user) {
      setShowLogin(true);
      setErrorMsg("Sign in with a verified email before sending an inquiry.");
      return;
    }
    if (!user.emailVerified) {
      setErrorMsg("Verify your email address before sending an inquiry.");
      return;
    }
    if (isStay && (!checkoutDate || checkoutDate <= eventDate)) {
      setErrorMsg("Choose a check-out date after your check-in date.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);

    const extras = [
      djRequired && "DJ & Music required",
      alcoholServed && "Alcohol will be served",
      outsideCatering && "Outside catering planned",
    ].filter(Boolean).join("; ");

    try {
      const result = await submitLead({
        venueId,
        guestName,
        guestPhone,
        eventDate,
        checkoutDate: isStay ? checkoutDate : undefined,
        guestCount: Number(guestCount),
        eventType: isStay ? "Stay" : eventType,
        message: [extras, message].filter(Boolean).join(" — ") || undefined,
      });

      if (result.success && result.data?.leadId) {
        router.push(`/track/${result.data.leadId}`);
        return;
      }
      setErrorMsg(result.error || "Could not submit your request. Please try again.");
    } catch {
      setErrorMsg("The inquiry service is temporarily unavailable. Please try again shortly.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── 5. PRICE HINT (never shows a fake ₹0) ────────────────────────────────
  const listedPrice = getVenuePrice(venue?.price);
  const priceUnitLabel = getVenuePriceUnitLabel(venue?.priceUnit);
  const showPrice = listedPrice !== null;
  const capHint = venue?.maxGuestCapacity ? `Up to ${venue.maxGuestCapacity.toLocaleString("en-IN")} guests` : null;

  // ── 6. RENDER ────────────────────────────────────────────────────────────
  return (
    <>
    <LoginModal open={showLogin} onClose={() => setShowLogin(false)} forceType="guest" />
    <main className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto">

        <div className="text-center mb-8">
          <span className="inline-flex items-center gap-1.5 bg-[#0A4D92]/5 border border-[#0A4D92]/15 text-[#0A4D92] text-[11px] font-black px-3 py-1.5 rounded-full uppercase tracking-widest mb-4">
            <BadgeCheck className="w-3.5 h-3.5" /> Zero commission · Direct to host
          </span>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 tracking-tight">Request Availability</h1>
          <div className="flex items-center justify-center gap-2 text-gray-600 mt-3 font-semibold">
            <MapPin className="w-4 h-4 text-[#F26B21]" />
            <Link href={venue?.slug ? `/venues/${venue.slug}` : "#"} className="hover:text-[#0A4D92] transition-colors hover:underline underline-offset-2">
              {venueName}
            </Link>
            {venue?.city && <span className="text-gray-400">•</span>}
            {venue?.city && <span>{venue.city}</span>}
          </div>
          {(showPrice || capHint) && (
            <div className="flex items-center justify-center gap-3 mt-3 text-sm font-bold text-gray-500">
              {showPrice && <span className="text-gray-900">{formatINR(listedPrice!)}{priceUnitLabel ? <span className="text-gray-500 font-semibold"> {priceUnitLabel}</span> : <span className="text-gray-500 font-semibold"> · unit to confirm</span>}</span>}
              {capHint && <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" />{capHint}</span>}
            </div>
          )}
        </div>

        <div className="bg-white rounded-[1.75rem] shadow-[0_12px_40px_rgba(10,77,146,0.08)] border border-gray-100 overflow-hidden">
          <form onSubmit={handleFinalSubmit} className="p-6 md:p-10 space-y-8">

            {errorMsg && (
              <div role="alert" className="bg-red-50 border border-red-100 text-red-600 px-4 py-3 rounded-xl text-sm font-bold text-center">
                {errorMsg}
              </div>
            )}

            {/* Contact capture */}
            <section aria-labelledby="details-heading" className="space-y-6">
              <h2 id="details-heading" className="text-sm font-black text-gray-900 border-b border-gray-100 pb-2 flex items-center gap-2">
                <User className="w-4 h-4 text-[#0A4D92]" /> 1. Your Details
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label htmlFor="inq-name" className="text-[11px] font-black text-gray-500 uppercase tracking-widest block">Full Name</label>
                  <input
                    id="inq-name" type="text" required autoComplete="name"
                    placeholder="e.g. Rahul Sharma" value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="inq-phone" className="text-[11px] font-black text-gray-500 uppercase tracking-widest block">WhatsApp Number</label>
                  <input
                    id="inq-phone" type="tel" required inputMode="numeric" maxLength={10}
                    placeholder="10-digit number" value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                  />
                </div>
              </div>
            </section>

            {/* Event logistics */}
            <section aria-labelledby="logistics-heading" className="space-y-6 pt-2">
              <h2 id="logistics-heading" className="text-sm font-black text-gray-900 border-b border-gray-100 pb-2 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0A4D92]" /> 2. Event Logistics
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label htmlFor="inq-date" className="text-[11px] font-black text-gray-500 uppercase tracking-widest block">{isStay ? "Check-in Date" : "Event Date"}</label>
                  <input
                    id="inq-date" type="date" required
                    min={minimumBookingDate}
                    value={eventDate} onChange={(e) => setEventDate(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                  />
                </div>
                {isStay && (
                  <div className="space-y-2">
                    <label htmlFor="inq-checkout" className="text-[11px] font-black text-gray-500 uppercase tracking-widest block">Check-out Date</label>
                    <input
                      id="inq-checkout" type="date" required
                      min={eventDate ? nextIsoDate(eventDate) : minimumBookingDate}
                      value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <label htmlFor="inq-count" className="text-[11px] font-black text-gray-500 uppercase tracking-widest block">Total Guests</label>
                  <input
                    id="inq-count" type="number" required inputMode="numeric" min={1}
                    placeholder="e.g. 250" value={guestCount}
                    onChange={(e) => setGuestCount(e.target.value ? Number(e.target.value) : "")}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                  />
                </div>
                {!isStay && <div className="space-y-2 md:col-span-2">
                  <label htmlFor="inq-type" className="text-[11px] font-black text-gray-500 uppercase tracking-widest block">Occasion</label>
                  <select
                    id="inq-type" value={eventType} onChange={(e) => setEventType(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all"
                  >
                    {EVENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>}
              </div>
            </section>

            {/* Special requirements */}
            <fieldset className="space-y-3">
              <legend className="text-[11px] font-black text-gray-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                <PartyPopper className="w-4 h-4 text-[#F26B21]" /> Special Requirements
              </legend>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 hover:border-[#0A4D92]/30 transition-colors has-[:checked]:border-[#0A4D92]/50 has-[:checked]:bg-[#0A4D92]/[0.03]">
                <input type="checkbox" checked={djRequired} onChange={(e) => setDjRequired(e.target.checked)} className="w-5 h-5 accent-[#0A4D92] rounded mt-0.5" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2"><Music className="w-4 h-4 text-[#0A4D92]" /> DJ &amp; Music Required</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Establishes decibel limits with host.</div>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 hover:border-[#0A4D92]/30 transition-colors has-[:checked]:border-[#0A4D92]/50 has-[:checked]:bg-[#0A4D92]/[0.03]">
                <input type="checkbox" checked={alcoholServed} onChange={(e) => setAlcoholServed(e.target.checked)} className="w-5 h-5 accent-[#0A4D92] rounded mt-0.5" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2"><Wine className="w-4 h-4 text-[#0A4D92]" /> Alcohol Will Be Served</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Subject to host policies and local licenses.</div>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 hover:border-[#0A4D92]/30 transition-colors has-[:checked]:border-[#0A4D92]/50 has-[:checked]:bg-[#0A4D92]/[0.03]">
                <input type="checkbox" checked={outsideCatering} onChange={(e) => setOutsideCatering(e.target.checked)} className="w-5 h-5 accent-[#0A4D92] rounded mt-0.5" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2"><UtensilsCrossed className="w-4 h-4 text-[#0A4D92]" /> Outside Catering Planned</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Allows external food vendors on site.</div>
                </div>
              </label>
            </fieldset>

            <div className="pt-2 space-y-4">
              <textarea
                id="inq-msg" aria-label="Anything else the host should know" rows={2} value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder="Anything else the host should know? (optional)"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-semibold text-gray-900 placeholder:text-gray-300 focus:ring-2 focus:ring-[#0A4D92]/40 focus:border-[#0A4D92] outline-none transition-all resize-none"
              />
              <button
                type="submit"
                disabled={isSubmitting || authLoading}
                className="w-full bg-gradient-to-r from-[#0A4D92] to-[#083d75] hover:from-[#083d75] hover:to-[#062f5c] text-white font-black text-lg py-4 rounded-2xl shadow-lg shadow-[#0A4D92]/25 transition-all transform hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-center gap-3 disabled:opacity-70 disabled:hover:translate-y-0"
              >
                {isSubmitting ? (
                  <>Processing <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /></>
                ) : (
                  <>Request Direct Quote <ArrowRight className="w-5 h-5" aria-hidden="true" /></>
                )}
              </button>
              <p className="text-center text-xs font-semibold text-gray-400 flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> No payment is required to send an inquiry.
              </p>
            </div>
          </form>
        </div>
      </div>
    </main>
    </>
  );
}
