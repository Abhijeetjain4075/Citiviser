"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Building2, Sparkles, ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";

export default function PreferencesPage() {
  const router = useRouter();
  const [city, setCity] = useState("");
  const [venueType, setVenueType] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // You can customize these arrays later to match your exact database
  const CITIES = ["Delhi NCR", "Mumbai", "Bangalore", "Pune", "Jaipur", "Udaipur", "Goa", "Hyderabad"];
  const VENUE_TYPES = ["Wedding Venue", "Corporate Event", "Party Hall", "Luxury Resort", "Banquet Hall", "Farmhouse"];

  // Load existing preferences when the page opens
  useEffect(() => {
    setCity(localStorage.getItem("cv_pref_city") || "");
    setVenueType(localStorage.getItem("cv_pref_type") || "");
  }, []);

  // Save the new preferences and return home
  const savePreferences = () => {
    setIsSaving(true);
    if (city) localStorage.setItem("cv_pref_city", city);
    if (venueType) localStorage.setItem("cv_pref_type", venueType);
    
    // Slight delay so the button animation feels satisfying
    setTimeout(() => {
      router.push("/");
      router.refresh(); // Forces the homepage to update
    }, 800);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 py-12">
      
      {/* Back Button */}
      <div className="w-full max-w-2xl mb-6">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-blue transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-xl border border-slate-100 p-8 md:p-12 overflow-hidden relative">
        
        {/* Header Section */}
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-blue/10 text-blue rounded-full flex items-center justify-center mx-auto mb-4">
            <Sparkles className="w-8 h-8" />
          </div>
          <h1 className="font-heading font-black text-3xl text-slate-900 mb-3">Personalise Your Feed</h1>
          <p className="text-slate-500">Select your preferences below to get AI-curated venue recommendations perfectly matched to your event.</p>
        </div>

        <div className="space-y-8">
          {/* City Selection */}
          <div>
            <label className="flex items-center gap-2 font-bold text-slate-900 mb-4">
              <MapPin className="w-5 h-5 text-blue" /> Which city are you planning in?
            </label>
            <div className="flex flex-wrap gap-3">
              {CITIES.map(c => (
                <button 
                  key={c}
                  onClick={() => setCity(c)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-300 ${city === c ? 'bg-blue text-white shadow-md shadow-blue/20 scale-105' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Venue Type Selection */}
          <div>
            <label className="flex items-center gap-2 font-bold text-slate-900 mb-4">
              <Building2 className="w-5 h-5 text-blue" /> What type of venue do you need?
            </label>
            <div className="flex flex-wrap gap-3">
              {VENUE_TYPES.map(t => (
                <button 
                  key={t}
                  onClick={() => setVenueType(t)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-300 ${venueType === t ? 'bg-blue text-white shadow-md shadow-blue/20 scale-105' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div className="mt-12 pt-8 border-t border-slate-100">
          <button 
            onClick={savePreferences}
            disabled={isSaving || (!city && !venueType)}
            className="w-full py-4 bg-blue text-white font-black uppercase tracking-wider rounded-xl shadow-lg shadow-blue/20 hover:bg-navy disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
          >
            {isSaving ? (
              <><Loader2 className="w-5 h-5 animate-spin" /> Saving Preferences...</>
            ) : (
              "Save & Curate My Feed"
            )}
          </button>
        </div>

      </div>
    </div>
  );
                                   }

