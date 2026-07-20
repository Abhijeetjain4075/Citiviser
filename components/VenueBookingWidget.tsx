"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Users, ArrowRight, Loader2, Phone, User, PartyPopper } from "lucide-react";
import { auth, db } from "@/lib/firebase"; 
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { doc, setDoc, serverTimestamp, Timestamp } from "firebase/firestore";
import { notifyHostOfNewLead } from "@/app/actions/booking";
import type { Venue } from "@/types";

// FIX: Tightened prop type from `any` to `Venue`. The previous `any` let
// silent type bugs through — e.g. the legacy page could pass a partial
// object missing `id` or `propertyName` and the component would just render
// `undefined` instead of failing fast.
export default function VenueBookingWidget({ venue }: { venue: Venue }) {
  const router = useRouter();
  
  // ── 1. WIDGET & FORM STATE ────────────────────────────────────────────────
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [guestCount, setGuestCount] = useState<number | "">("");
  const [eventType, setEventType] = useState(""); 
  const [djRequired, setDjRequired] = useState(false);
  const [alcoholServed, setAlcoholServed] = useState(false);
  const [outsideCatering, setOutsideCatering] = useState(false);

  // ── 2. SILENT AUTHENTICATION ──────────────────────────────────────────────
  useEffect(() => {
    // Only initialize silent auth when the modal is actually opened to save resources
    if (!isModalOpen) return;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        try {
          await signInAnonymously(auth);
        } catch (error) {
          console.error("Silent Auth Failed:", error);
        }
      }
    });

    return () => unsubscribe();
  }, [isModalOpen]);

  // ── 3. ZERO-FRICTION DATABASE COMMIT ──────────────────────────────────────
  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate || !guestCount || !guestName || !guestPhone || !eventType) return;
    
    // 🌟 THE FIREWALL: Guarantee a valid WhatsApp number
    if (guestPhone.length < 10) {
      setErrorMsg("Please enter a valid 10-digit WhatsApp number.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);

    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const cred = await signInAnonymously(auth);
        currentUser = cred.user;
      }

      // FIX P1-8: crypto.randomUUID() gives 122 bits of randomness with no timing
      // component. Old format lead_${Date.now()}_${Math.random()} was partially
      // guessable — timestamp narrowed the search space significantly.
      const leadId = `lead_${crypto.randomUUID().replace(/-/g, "")}`;
      
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 12);

      const newLead = {
        id: leadId,
        venueId: venue.id,
        venueName: venue.propertyName,
        guestUid: currentUser.uid,
        guestName: guestName.trim(),       
        guestEmail: currentUser.email || "",
        guestPhone: guestPhone.trim(),     
        eventDate: eventDate,
        guestCount: Number(guestCount),
        eventType: eventType,
        djRequired,
        alcoholServed,
        outsideCatering,
        status: "new",
        expiresAt: Timestamp.fromDate(expiresAt),
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, "leads", leadId), newLead);

      // FIX #4: Notify host of new lead (non-blocking — guest navigates regardless)
      try {
        const fd = new FormData();
        fd.append("leadId",    leadId);
        fd.append("venueId",   venue.id);
        fd.append("guestName", guestName.trim());
        fd.append("eventDate", eventDate);
        fd.append("guestPhone", guestPhone.trim());
        await notifyHostOfNewLead(fd);
      } catch (notifErr) {
        console.error("Host notification failed (non-fatal):", notifErr);
      }

      // Route immediately to the Tracking UI
      router.push(`/track/${leadId}`);

    } catch (error) {
      console.error("Final submission failed", error);
      setErrorMsg("Failed to securely route request. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {/* ── THE TRIGGER BUTTON (Rendered inside the Slug Page sticky box) ── */}
      <button 
        onClick={() => setIsModalOpen(true)}
        className="w-full bg-[#0A4D92] hover:bg-[#083d75] text-white font-black py-4 rounded-xl transition-all duration-300 shadow-lg hover:shadow-xl hover:-translate-y-1"
      >
        Request Quote to Unlock
      </button>

      {/* ── THE INQUIRY MODAL (The Sales Trap) ── */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-[#0b1120]/80 z-50 flex items-center justify-center p-4 backdrop-blur-md">
          <div className="bg-white rounded-[2rem] w-full max-w-md shadow-2xl relative animate-in fade-in zoom-in duration-200 overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Header */}
            <div className="p-6 border-b border-slate-100 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">Request Quote</h2>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">For {venue.propertyName}</p>
              </div>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-900 transition-all"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Form */}
            <div className="p-6 overflow-y-auto">
              <form onSubmit={handleFinalSubmit} className="space-y-6">
                
                {errorMsg && (
                  <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm font-bold text-center">
                    {errorMsg}
                  </div>
                )}

                <div className="space-y-4">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 pb-2">1. Contact Details</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5"><User className="w-3 h-3 text-[#0A4D92]"/> Name</label>
                      <input type="text" required placeholder="Full Name" value={guestName} onChange={e => setGuestName(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold outline-none focus:border-[#0A4D92]" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5"><Phone className="w-3 h-3 text-[#0A4D92]"/> WhatsApp</label>
                      <input type="tel" required maxLength={15} placeholder="10 digits" value={guestPhone} onChange={e => setGuestPhone(e.target.value.replace(/\D/g, "").slice(-10))} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold outline-none focus:border-[#0A4D92]" />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 pt-2">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 pb-2">2. Event Logistics</h3>
                  
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5"><PartyPopper className="w-3 h-3 text-[#0A4D92]"/> Event Type</label>
                    <select required value={eventType} onChange={e => setEventType(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold outline-none focus:border-[#0A4D92] appearance-none">
                      <option value="" disabled>Select Event Type...</option>
                      <option value="Wedding / Reception">Wedding / Reception</option>
                      <option value="Pre-Wedding / Haldi">Pre-Wedding / Haldi</option>
                      <option value="Corporate Event">Corporate Event</option>
                      <option value="Birthday / Party">Birthday / Party</option>
                      <option value="Other">Other Gathering</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5"><Calendar className="w-3 h-3 text-[#0A4D92]"/> Date</label>
                      <input type="date" required min={new Date().toISOString().split("T")[0]} value={eventDate} onChange={e => setEventDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold outline-none focus:border-[#0A4D92]" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5"><Users className="w-3 h-3 text-[#0A4D92]"/> Guests</label>
                      <input type="number" required min="1" placeholder="Est. count" value={guestCount} onChange={e => setGuestCount(e.target.value ? Number(e.target.value) : "")} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold outline-none focus:border-[#0A4D92]" />
                    </div>
                  </div>
                </div>

                <div className="pt-4 mt-2 border-t border-slate-100">
                  <button type="submit" disabled={isSubmitting} className="w-full bg-[#0A4D92] text-white font-black text-base py-4 rounded-xl shadow-lg hover:-translate-y-1 transition-all disabled:opacity-70 flex justify-center items-center gap-2">
                    {isSubmitting ? <><Loader2 className="w-5 h-5 animate-spin" /> Processing...</> : <>Request Direct Quote <ArrowRight className="w-5 h-5" /></>}
                  </button>
                  <p className="text-center text-[10px] font-bold text-slate-400 mt-3 uppercase tracking-widest">No payment required</p>
                </div>

              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
      }

