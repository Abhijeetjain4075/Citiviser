"use client";

/**
 * CITIVISER | OMNI-MATRIX CLIENT SEEDER (JSON MATRIX EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION ENFORCED (TOP TO BOTTOM):
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useState } from "react";
import { writeBatch, doc, collection } from "firebase/firestore";
import { db } from "@/lib/firebase"; 
import { CheckCircle2, Loader2, Database, AlertCircle } from "lucide-react";
import { generateVoiceProps } from "@/lib/rankEngine"; // 4. VEO Safe Import

// 14. GHO (Green Hosting Optimization): Batching logic for safe Firestore writes
function chunkArray<T>(array: T[], size: number): T[][] {
  const chunked = [];
  for (let i = 0; i < array.length; i += size) {
    chunked.push(array.slice(i, i + size));
  }
  return chunked;
}

// 12. Programmatic SEO: Interface for the JSON Data Matrix
interface CityData {
  name: string;
  slug: string;
  state: string;
}

export default function ClientSeeder() {
  // 10. SSO (State Sync Optimization): Client hydration memory
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("Ready to inject 7,933 urban centers into Firestore.");
  const [progress, setProgress] = useState(0);

  const executeSeed = async () => {
    setStatus("loading");
    setMessage("Fetching Omni-Matrix JSON file...");
    
    try {
      // 15. TECHNICAL SEO: Fetching the 7,933 cities from a static, non-blocking JSON file
      const response = await fetch('/cities.json');
      if (!response.ok) throw new Error("Could not find public/cities.json file!");
      
      const allCities: CityData[] = await response.json();
      setMessage(`Found ${allCities.length} cities. Commencing database injection...`);

      const batches = chunkArray(allCities, 450);
      let totalCommitted = 0;

      for (let i = 0; i < batches.length; i++) {
        const chunk = batches[i];
        const batch = writeBatch(db);
        
        for (const city of chunk) {
          const cityRef = doc(collection(db, "cities"), city.slug);
          
          // ── THE OMNI-MATRIX PAYLOAD INJECTION ──
          batch.set(cityRef, {
            ...city,
            // 1. SEO: Core Search Terminology
            seoTitle: `Top Verified Venues & Banquet Halls in ${city.name} | Citiviser`,
            seoKeywords: [`banquet halls in ${city.name}`, `wedding venues ${city.name}`],
            
            // 2. AEO & 3. GEO: AI-readable data
            faqsPrepared: true,
            schemaType: "CollectionPage",
            aiDescription: `Discover the best verified banquet halls, farmhouses, and event spaces in ${city.name}. 0% commission direct bookings.`,
            
            // 4. VEO & 5. EEAT: Voice targets and Trust Ledger
            voiceSearchQuery: `Find the best venues in ${city.name}`,
            isVerifiedHub: true,
            trustScore: 99,
            
            // 6. Local SEO & 7. VSO
            isMajor: true, // You can make this dynamic later based on population
            venueCount: 0,
            status: "active",
            coverImagePlaceholder: "",
            
            // 8. ASO: Deep links
            appDeepLink: `citiviser://city/${city.slug}`,
            
            // 14. GHO: Timestamps
            lastSyncedAt: new Date().toISOString(),
            createdAt: new Date().toISOString()
          }, { merge: true }); 
        }
        
        // 15. TECHNICAL SEO: Commit the batch safely
        await batch.commit();
        totalCommitted += chunk.length;
        
        // Update UI Progress
        setProgress(Math.round((totalCommitted / allCities.length) * 100));
        setMessage(`Injected ${totalCommitted} of ${allCities.length} cities...`);
      }

      setStatus("success");
      setMessage(`Omni-Matrix Initialized: Successfully seeded all ${totalCommitted} urban centers.`);
    } catch (error: any) {
      console.error(error);
      setStatus("error");
      setMessage(`Error: ${error.message}`);
    }
  };

  return (
    // 9. MO (Mobile Optimization): Tailwind responsive viewport
    <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-5">
      <div className="bg-white p-10 rounded-3xl shadow-xl border border-slate-100 max-w-lg w-full text-center">
        <Database className="w-12 h-12 text-[#0A4D92] mx-auto mb-6" />
        <h1 className="text-2xl font-black text-slate-900 mb-2">Omni-Matrix Seeder</h1>
        <p className="text-slate-500 mb-8 font-medium text-sm">{message}</p>
        
        {/* 11. CRO (Conversion Rate Optimization): High-contrast UI */}
        {status === "idle" && (
          <button 
            onClick={executeSeed}
            className="w-full py-4 bg-[#0A4D92] text-white font-black rounded-xl hover:bg-blue-900 transition-colors"
            {...generateVoiceProps("Seed Matrix", "Initialize the database payload")}
          >
            Execute 7,933 Injection Sequence
          </button>
        )}

        {status === "loading" && (
          <div className="space-y-4">
            <div className="w-full bg-slate-100 h-4 rounded-full overflow-hidden">
              <div 
                className="bg-[#0A4D92] h-full transition-all duration-300" 
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="w-full py-4 bg-blue-50 text-[#0A4D92] font-black rounded-xl flex items-center justify-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin" /> {progress}% Complete
            </div>
          </div>
        )}

        {/* 13. CRO (Secondary): Positive/Negative feedback loops */}
        {status === "success" && (
          <div className="w-full py-4 bg-green-50 text-green-700 font-black rounded-xl flex items-center justify-center gap-3 border border-green-200">
            <CheckCircle2 className="w-5 h-5" /> Database Primed Successfully
          </div>
        )}

        {status === "error" && (
          <div className="w-full py-4 bg-red-50 text-red-700 font-black rounded-xl flex items-center justify-center gap-3 border border-red-200">
            <AlertCircle className="w-5 h-5" /> Injection Failed
          </div>
        )}
      </div>
    </main>
  );
}
