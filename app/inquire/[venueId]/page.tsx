"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Users, Music, Wine, ChefHat, ArrowRight, ShieldCheck, Loader2, MapPin } from "lucide-react";
// Ensure these match your actual client-side Firebase config export
import { auth, db } from "@/lib/firebase"; 
import { signInWithPopup, signInWithRedirect, GoogleAuthProvider, onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp, Timestamp } from "firebase/firestore";

export default function InquiryPage({ params }: { params: { venueId: string } }) {
  const router = useRouter();
  
  // ── 1. FORM STATE ────────────────────────────────────────────────────────
  const [eventDate, setEventDate] = useState("");
  const [guestCount, setGuestCount] = useState<number | "">("");
  const [eventType, setEventType] = useState("Wedding"); // Default, can be expanded to a dropdown later
  const [djRequired, setDjRequired] = useState(false);
  const [alcoholServed, setAlcoholServed] = useState(false);
  const [outsideCatering, setOutsideCatering] = useState(false);
  
  // ── 2. UI & VENUE STATE ──────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [venueName, setVenueName] = useState("this venue");
  const [venueCity, setVenueCity] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
    // ── 3. MOUNT EFFECTS (Fetch Venue & Monitor Auth) ────────────────────────
  useEffect(() => {
    // A. Fetch Venue Details for UI Context
    const fetchVenueContext = async () => {
      try {
        const venueRef = doc(db, "venues", params.venueId);
        const venueSnap = await getDoc(venueRef);
        if (venueSnap.exists()) {
          const data = venueSnap.data();
          setVenueName(data.propertyName || "this venue");
          setVenueCity(data.city || "");
        }
      } catch (err) {
        console.error("Failed to fetch venue context for inquiry", err);
      }
    };
    fetchVenueContext();

    // B. Check Pre-Auth Cache (The Sunk Cost Recovery)
    const cachedData = localStorage.getItem(`citiviser_lead_${params.venueId}`);
    if (cachedData) {
      try {
        const parsed = JSON.parse(cachedData);
        setEventDate(parsed.eventDate || "");
        setGuestCount(parsed.guestCount || "");
        setDjRequired(parsed.djRequired || false);
        setAlcoholServed(parsed.alcoholServed || false);
        setOutsideCatering(parsed.outsideCatering || false);
      } catch (e) {
        localStorage.removeItem(`citiviser_lead_${params.venueId}`);
      }
    }

    // C. Monitor Auth State for Auto-Submission
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsAuthChecking(false);
      // If user logs in AND we have cached data, trigger the final commit!
      if (user && cachedData) {
        await processFinalSubmission(user);
      }
    });

    return () => unsubscribe();
  }, [params.venueId]);
    // ── 4. INITIAL SUBMIT & AUTH TRAP ────────────────────────────────────────
  const handleInitialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate || !guestCount) return;
    
    setErrorMsg("");
    setIsSubmitting(true);

    const leadPayload = {
      eventDate,
      guestCount: Number(guestCount),
      eventType,
      djRequired,
      alcoholServed,
      outsideCatering,
      venueName // Save the fetched name so the DB has accurate context
    };

    // 🌟 THE FIREWALL: Cache data instantly to survive page redirects
    localStorage.setItem(`citiviser_lead_${params.venueId}`, JSON.stringify(leadPayload));

    if (!auth.currentUser) {
      // Trigger Google Auth Trap
      try {
        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth, provider);
        // Note: onAuthStateChanged will catch the success and fire processFinalSubmission
      } catch (error: any) {
        console.warn("Popup blocked or failed, attempting redirect...", error);
        if (error.code === 'auth/popup-blocked' || error.code === 'auth/popup-closed-by-user') {
          const provider = new GoogleAuthProvider();
          await signInWithRedirect(auth, provider); // Fallback for strict mobile browsers
        } else {
          setErrorMsg("Authentication failed. Please try again.");
          setIsSubmitting(false);
        }
      }
    } else {
      // Already authenticated
      await processFinalSubmission(auth.currentUser);
    }
  };

  // ── 5. DATABASE COMMIT (The Secure Payload) ──────────────────────────────
  const processFinalSubmission = async (user: any) => {
    setIsSubmitting(true);
    try {
      const cachedData = JSON.parse(localStorage.getItem(`citiviser_lead_${params.venueId}`) || "{}");
      
      const leadId = `lead_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Calculate Expiration precisely for Firestore (12 hours from now)
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 12);

      const newLead = {
        id: leadId,
        venueId: params.venueId,
        venueName: cachedData.venueName || venueName,
        guestUid: user.uid,
        guestName: user.displayName || "Guest",
        guestEmail: user.email || "",
        guestPhone: user.phoneNumber || "Pending", 
        eventDate: cachedData.eventDate,
        guestCount: cachedData.guestCount,
        eventType: cachedData.eventType || "Wedding",
        djRequired: cachedData.djRequired || false,
        alcoholServed: cachedData.alcoholServed || false,
        outsideCatering: cachedData.outsideCatering || false,
        status: "new",
        expiresAt: Timestamp.fromDate(expiresAt), // Secure Firestore timestamp
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, "leads", leadId), newLead);
      
      // Clean up cache to prevent infinite loops on reload
      localStorage.removeItem(`citiviser_lead_${params.venueId}`);
      
      // Route to the Enterprise Tracking UI
      router.push(`/track/${leadId}`);
      
    } catch (error) {
      console.error("Final submission failed", error);
      setErrorMsg("Failed to securely route request. Please try again.");
      setIsSubmitting(false);
      // We explicitly DO NOT clear the cache here, so they don't lose their data if they hit retry.
    }
  };
    // ── 6. RENDER UI ─────────────────────────────────────────────────────────
  if (isAuthChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto">
        
        <div className="text-center mb-10">
          <ShieldCheck className="w-12 h-12 text-blue-600 mx-auto mb-4" strokeWidth={1.5} />
          <h1 className="text-3xl font-black text-gray-900 tracking-tight">Check Availability</h1>
          <div className="flex items-center justify-center gap-2 text-gray-600 mt-3 font-semibold">
             <MapPin className="w-4 h-4 text-gray-400" />
             <span>{venueName} {venueCity && `• ${venueCity}`}</span>
          </div>
        </div>

        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 overflow-hidden">
          <form onSubmit={handleInitialSubmit} className="p-6 md:p-10 space-y-8">
            
            {errorMsg && (
              <div className="bg-red-50 border border-red-100 text-red-600 px-4 py-3 rounded-xl text-sm font-bold text-center">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" /> Event Date
                </label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().split("T")[0]}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" /> Total Guests
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="e.g. 250"
                  value={guestCount}
                  onChange={(e) => setGuestCount(e.target.value ? Number(e.target.value) : "")}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-blue-600 focus:border-transparent outline-none transition-all"
                />
              </div>
            </div>

            <hr className="border-gray-100" />

            <div className="space-y-3">
              <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest block mb-4">
                Event Requirements
              </label>
              
              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox" checked={djRequired} onChange={(e) => setDjRequired(e.target.checked)} className="w-5 h-5 text-blue-600 rounded mt-0.5 focus:ring-blue-500" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2">DJ & Music Required</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Establishes decibel limits with host.</div>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox" checked={alcoholServed} onChange={(e) => setAlcoholServed(e.target.checked)} className="w-5 h-5 text-blue-600 rounded mt-0.5 focus:ring-blue-500" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2">Alcohol Will Be Served</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Subject to host policies and local licenses.</div>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox" checked={outsideCatering} onChange={(e) => setOutsideCatering(e.target.checked)} className="w-5 h-5 text-blue-600 rounded mt-0.5 focus:ring-blue-500" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2">Outside Catering Planned</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Allows external food vendors on site.</div>
                </div>
              </label>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-gray-900 hover:bg-black text-white font-black text-lg py-4 rounded-xl shadow-xl transition-all transform hover:-translate-y-1 active:scale-95 flex items-center justify-center gap-3 disabled:opacity-70 disabled:hover:translate-y-0"
              >
                {isSubmitting ? (
                  <>Processing <Loader2 className="w-5 h-5 animate-spin" /></>
                ) : (
                  <>Request Direct Quote <ArrowRight className="w-5 h-5" /></>
                )}
              </button>
              <p className="text-center text-xs font-semibold text-gray-400 mt-4">
                Secure inquiry. No payment required.
              </p>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
    }

