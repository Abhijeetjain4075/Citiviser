"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Building2, Sparkles, ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { toast } from "@/components/Toast";
import { useAuth } from "@/components/AuthProvider";
import { getMyPreferences, saveMyPreferences } from "@/app/actions/preferences";

export default function PreferencesPage() {
  const router      = useRouter();
  const [city,      setCity]      = useState("");
  const [venueType, setVenueType] = useState("");
  const [isSaving,  setIsSaving]  = useState(false);

  // FIX: Tier-2/3 cities listed first — these are Citiviser's target market
  const CITIES = [
    // Tier-2 & Tier-3 (primary targets)
    "Indore", "Lucknow", "Jaipur", "Surat", "Nagpur",
    "Bhopal", "Varanasi", "Agra", "Kanpur", "Patna",
    "Coimbatore", "Nashik", "Vadodara", "Ludhiana", "Amritsar",
    "Meerut", "Rajkot", "Jodhpur", "Madurai", "Raipur",
    // Tier-1 & Metros
    "Delhi NCR", "Mumbai", "Bangalore", "Hyderabad", "Chennai",
    "Kolkata", "Pune", "Ahmedabad",
  ];

  const VENUE_TYPES = [
    "Banquet Hall",
    "Farmhouse",
    "Wedding Garden",
    "Conference Room",
    "Resort",
    "Rooftop Venue",
    "Luxury Hotel",
    "Homestay",
  ];

  const { user } = useAuth();

  useEffect(() => {
    setCity(localStorage.getItem("cv_pref_city") || "");
    setVenueType(localStorage.getItem("cv_pref_type") || "");
    // Server prefs win for signed-in users (single source going forward).
    if (user) {
      getMyPreferences().then((res) => {
        if (res.success && res.data) {
          if (res.data.preferredCity) {
            setCity(res.data.preferredCity);
            try { localStorage.setItem("cv_pref_city", res.data.preferredCity); } catch {}
          }
          const firstCat = res.data.preferredCategories?.[0];
          if (firstCat) {
            setVenueType(firstCat);
            try { localStorage.setItem("cv_pref_type", firstCat); } catch {}
          }
        }
      }).catch(() => {});
    }
  }, [user]);

  const savePreferences = () => {
    setIsSaving(true);
    // Persist server-side for signed-in users (anon keeps localStorage only).
    if (user) {
      saveMyPreferences({
        preferredCity: city,
        preferredCategories: venueType ? [venueType] : [],
      }).catch(() => {});
    }
    try {
      if (city) localStorage.setItem("cv_pref_city", city);
      if (venueType) localStorage.setItem("cv_pref_type", venueType);
    } catch {
      toast.error("Could not save preferences in this browser (private mode?). Continuing without saving.");
    }
    const qs = new URLSearchParams();
    if (city) qs.set("city", city);
    if (venueType) qs.set("category", venueType);
    const dest = qs.toString() ? `/venues?${qs.toString()}` : "/venues";
    setTimeout(() => {
      router.push(dest);
    }, 600);
  };

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">

        <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-blue mb-8 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>

        <div className="bg-white rounded-3xl border border-slate-100 p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-blue/10 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-blue" />
            </div>
            <div>
              <h1 className="font-display font-black text-xl text-slate-900">Personalise your feed</h1>
              <p className="text-xs text-slate-500 mt-0.5">Takes 10 seconds — saves you hours</p>
            </div>
          </div>

          {/* City */}
          <div className="mb-6">
            <label htmlFor="pref-city" className="flex items-center gap-2 text-sm font-bold text-slate-700 mb-3">
              <MapPin className="w-4 h-4 text-blue" /> Your city
            </label>
            <select
              id="pref-city"
              value={city}
              onChange={e => setCity(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border-2 border-slate-200 text-sm font-semibold outline-none focus:border-blue transition-colors appearance-none"
            >
              <option value="">Select your city</option>
              <optgroup label="Tier-2 & Tier-3 Cities">
                {CITIES.slice(0, 20).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </optgroup>
              <optgroup label="Metro Cities">
                {CITIES.slice(20).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Venue type */}
          <div className="mb-8">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700 mb-3">
              <Building2 className="w-4 h-4 text-blue" /> What are you looking for?
            </label>
            <div className="flex flex-wrap gap-2">
              {VENUE_TYPES.map(t => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={venueType === t}
                  onClick={() => setVenueType(v => v === t ? "" : t)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border-2 transition-all ${
                    venueType === t
                      ? "bg-blue border-blue text-white"
                      : "bg-white border-slate-200 text-slate-600 hover:border-blue hover:text-blue"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={savePreferences}
            disabled={isSaving || (!city && !venueType)}
            className="w-full py-4 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSaving
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
              : "Find Venues Near Me →"
            }
          </button>
        </div>
      </div>
    </main>
  );
}
