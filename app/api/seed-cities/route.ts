/**
 * CITIVISER | OMNI-MATRIX CITY SEEDER (PRO EDITION - CLIENT SDK PIVOT)
 * ─────────────────────────────────────────────────────────────────────────────
 * FIX: Pivoted from firebase-admin to standard firebase client to bypass 
 * private key requirements for a one-time data seed.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { NextResponse } from "next/server";
// 15. TECHNICAL SEO: Using your existing, verified client database connection
import { writeBatch, doc, collection } from "firebase/firestore";
import { db } from "@/lib/firebase"; 
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

function chunkArray<T>(array: T[], size: number): T[][] {
  const chunked = [];
  for (let i = 0; i < array.length; i += size) {
    chunked.push(array.slice(i, i + size));
  }
  return chunked;
}

const ELITE_CITIES = [
  { name: "Mumbai", slug: "mumbai", state: "Maharashtra" },
  { name: "Delhi", slug: "delhi", state: "Delhi" },
  { name: "Bangalore", slug: "bangalore", state: "Karnataka" },
  { name: "Hyderabad", slug: "hyderabad", state: "Telangana" },
  { name: "Ahmedabad", slug: "ahmedabad", state: "Gujarat" },
  { name: "Chennai", slug: "chennai", state: "Tamil Nadu" },
  { name: "Kolkata", slug: "kolkata", state: "West Bengal" },
  { name: "Surat", slug: "surat", state: "Gujarat" },
  { name: "Pune", slug: "pune", state: "Maharashtra" },
  { name: "Jaipur", slug: "jaipur", state: "Rajasthan" },
  { name: "Lucknow", slug: "lucknow", state: "Uttar Pradesh" },
  { name: "Kanpur", slug: "kanpur", state: "Uttar Pradesh" },
  { name: "Nagpur", slug: "nagpur", state: "Maharashtra" },
  { name: "Indore", slug: "indore", state: "Madhya Pradesh" },
  { name: "Thane", slug: "thane", state: "Maharashtra" },
  { name: "Bhopal", slug: "bhopal", state: "Madhya Pradesh" },
  { name: "Visakhapatnam", slug: "visakhapatnam", state: "Andhra Pradesh" },
  { name: "Pimpri-Chinchwad", slug: "pimpri-chinchwad", state: "Maharashtra" },
  { name: "Patna", slug: "patna", state: "Bihar" },
  { name: "Vadodara", slug: "vadodara", state: "Gujarat" },
  { name: "Ghaziabad", slug: "ghaziabad", state: "Uttar Pradesh" },
  { name: "Ludhiana", slug: "ludhiana", state: "Punjab" },
  { name: "Agra", slug: "agra", state: "Uttar Pradesh" },
  { name: "Nashik", slug: "nashik", state: "Maharashtra" },
  { name: "Faridabad", slug: "faridabad", state: "Haryana" },
  { name: "Meerut", slug: "meerut", state: "Uttar Pradesh" },
  { name: "Rajkot", slug: "rajkot", state: "Gujarat" },
  { name: "Kalyan-Dombivli", slug: "kalyan-dombivli", state: "Maharashtra" },
  { name: "Vasai-Virar", slug: "vasai-virar", state: "Maharashtra" },
  { name: "Varanasi", slug: "varanasi", state: "Uttar Pradesh" },
  { name: "Srinagar", slug: "srinagar", state: "Jammu and Kashmir" },
  { name: "Aurangabad", slug: "aurangabad", state: "Maharashtra" },
  { name: "Dhanbad", slug: "dhanbad", state: "Jharkhand" },
  { name: "Amritsar", slug: "amritsar", state: "Punjab" },
  { name: "Navi Mumbai", slug: "navi-mumbai", state: "Maharashtra" },
  { name: "Allahabad", slug: "allahabad", state: "Uttar Pradesh" },
  { name: "Howrah", slug: "howrah", state: "West Bengal" },
  { name: "Ranchi", slug: "ranchi", state: "Jharkhand" },
  { name: "Gwalior", slug: "gwalior", state: "Madhya Pradesh" },
  { name: "Jabalpur", slug: "jabalpur", state: "Madhya Pradesh" },
  { name: "Coimbatore", slug: "coimbatore", state: "Tamil Nadu" },
  { name: "Vijayawada", slug: "vijayawada", state: "Andhra Pradesh" },
  { name: "Jodhpur", slug: "jodhpur", state: "Rajasthan" },
  { name: "Madurai", slug: "madurai", state: "Tamil Nadu" },
  { name: "Raipur", slug: "raipur", state: "Chhattisgarh" },
  { name: "Kota", slug: "kota", state: "Rajasthan" },
  { name: "Guwahati", slug: "guwahati", state: "Assam" },
  { name: "Chandigarh", slug: "chandigarh", state: "Chandigarh" },
  { name: "Solapur", slug: "solapur", state: "Maharashtra" },
  { name: "Hubli-Dharwad", slug: "hubli-dharwad", state: "Karnataka" },
  { name: "Bareilly", slug: "bareilly", state: "Uttar Pradesh" },
  { name: "Moradabad", slug: "moradabad", state: "Uttar Pradesh" },
  { name: "Mysore", slug: "mysore", state: "Karnataka" },
  { name: "Gurgaon", slug: "gurgaon", state: "Haryana" },
  { name: "Aligarh", slug: "aligarh", state: "Uttar Pradesh" },
  { name: "Jalandhar", slug: "jalandhar", state: "Punjab" },
  { name: "Tiruchirappalli", slug: "tiruchirappalli", state: "Tamil Nadu" },
  { name: "Bhubaneswar", slug: "bhubaneswar", state: "Odisha" },
  { name: "Salem", slug: "salem", state: "Tamil Nadu" },
  { name: "Mira-Bhayandar", slug: "mira-bhayandar", state: "Maharashtra" },
  { name: "Thiruvananthapuram", slug: "thiruvananthapuram", state: "Kerala" },
  { name: "Bhiwandi", slug: "bhiwandi", state: "Maharashtra" },
  { name: "Saharanpur", slug: "saharanpur", state: "Uttar Pradesh" },
  { name: "Gorakhpur", slug: "gorakhpur", state: "Uttar Pradesh" },
  { name: "Guntur", slug: "guntur", state: "Andhra Pradesh" },
  { name: "Bikaner", slug: "bikaner", state: "Rajasthan" },
  { name: "Amravati", slug: "amravati", state: "Maharashtra" },
  { name: "Noida", slug: "noida", state: "Uttar Pradesh" },
  { name: "Jamshedpur", slug: "jamshedpur", state: "Jharkhand" },
  { name: "Bhilai", slug: "bhilai", state: "Chhattisgarh" },
  { name: "Cuttack", slug: "cuttack", state: "Odisha" },
  { name: "Firozabad", slug: "firozabad", state: "Uttar Pradesh" },
  { name: "Kochi", slug: "kochi", state: "Kerala" },
  { name: "Nellore", slug: "nellore", state: "Andhra Pradesh" },
  { name: "Bhavnagar", slug: "bhavnagar", state: "Gujarat" },
  { name: "Dehradun", slug: "dehradun", state: "Uttarakhand" },
  { name: "Durgapur", slug: "durgapur", state: "West Bengal" },
  { name: "Asansol", slug: "asansol", state: "West Bengal" },
  { name: "Rourkela", slug: "rourkela", state: "Odisha" },
  { name: "Nanded", slug: "nanded", state: "Maharashtra" },
  { name: "Kolhapur", slug: "kolhapur", state: "Maharashtra" },
  { name: "Ajmer", slug: "ajmer", state: "Rajasthan" },
  { name: "Akola", slug: "akola", state: "Maharashtra" },
  { name: "Gulbarga", slug: "gulbarga", state: "Karnataka" },
  { name: "Jamnagar", slug: "jamnagar", state: "Gujarat" },
  { name: "Ujjain", slug: "ujjain", state: "Madhya Pradesh" },
  { name: "Loni", slug: "loni", state: "Uttar Pradesh" },
  { name: "Siliguri", slug: "siliguri", state: "West Bengal" },
  { name: "Jhansi", slug: "jhansi", state: "Uttar Pradesh" },
  { name: "Ulhasnagar", slug: "ulhasnagar", state: "Maharashtra" },
  { name: "Jammu", slug: "jammu", state: "Jammu and Kashmir" },
  { name: "Sangli-Miraj-Kupwad", slug: "sangli-miraj-kupwad", state: "Maharashtra" },
  { name: "Mangalore", slug: "mangalore", state: "Karnataka" },
  { name: "Erode", slug: "erode", state: "Tamil Nadu" },
  { name: "Belgaum", slug: "belgaum", state: "Karnataka" },
  { name: "Ambattur", slug: "ambattur", state: "Tamil Nadu" },
  { name: "Tirunelveli", slug: "tirunelveli", state: "Tamil Nadu" },
  { name: "Malegaon", slug: "malegaon", state: "Maharashtra" },
  { name: "Gaya", slug: "gaya", state: "Bihar" },
  { name: "Udaipur", slug: "udaipur", state: "Rajasthan" }
];

export async function GET() {
  try {
    const batches = chunkArray(ELITE_CITIES, 450);
    let totalCommitted = 0;

    for (const chunk of batches) {
      // 14. GHO: Using the client SDK's writeBatch method
      const batch = writeBatch(db);
      
      for (const city of chunk) {
        // Create a reference to the specific city document
        const cityRef = doc(collection(db, "cities"), city.slug);
        
        batch.set(cityRef, {
          ...city,
          isMajor: true,
          venueCount: 0,
          status: "active",
          seoTitle: `Top Verified Venues & Banquet Halls in ${city.name} | Citiviser`,
          seoKeywords: [`banquet halls in ${city.name}`, `wedding venues ${city.name}`, `party halls ${city.name}`],
          aiDescription: `Discover the best verified banquet halls, farmhouses, and event spaces in ${city.name}. 0% commission direct bookings.`,
          faqsPrepared: true,
          voiceSearchQuery: `Find the best venues in ${city.name}`,
          isVerifiedHub: true,
          trustScore: 99,
          coverImagePlaceholder: "",
          appDeepLink: `citiviser://city/${city.slug}`,
          lastSyncedAt: new Date().toISOString(),
          createdAt: new Date().toISOString()
        }, { merge: true }); 
      }
      
      await batch.commit();
      totalCommitted += chunk.length;
    }

    return NextResponse.json({ 
      success: true, 
      message: `Omni-Matrix Initialized: Successfully seeded ${totalCommitted} urban centers into Firestore.`,
      status: "SEO Hubs Active"
    });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
