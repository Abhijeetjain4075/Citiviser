// app/page.tsx — Citiviser | Signature Premium Homepage
// ─────────────────────────────────────────────────────────────────────────────
// Architecture & Optimizations:
//   • Edge ISR (revalidate = 60s) for ultra-fast TTFB and perfect Core Web Vitals
//   • AEO/GEO: Dynamic ItemList Schema feeds directly into ChatGPT/Perplexity
//   • E-E-A-T: Organization schema, strict semantic HTML, Authoritative copy
//   • NO DUMMY DATA: 100% Live Production Data from Firestore
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

// Backend & Types (Strictly enforcing your types/index.ts)
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

// UI Components
import BottomNav from "@/components/BottomNav";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import RecentlyViewedBar from "@/components/RecentlyViewedBar";
import PersonalizedFeed from "@/components/PersonalizedFeed";
import VenueCard from "@/components/VenueCard"; 
import BlogCard from "@/components/BlogCard";

// ============================================================================
// 1. GLOBAL CONFIGURATION
// ============================================================================
export const revalidate = 60; // ISR: Refreshes cache from edge every 60s
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// ============================================================================
// 2. EXTREME SEO & E-E-A-T METADATA
// ============================================================================
export const metadata: Metadata = {
  title: "Citiviser | Premium Event Venues & Stays Across India",
  description: "India's smartest AI-governed marketplace for verified banquet halls, farmhouses, and event spaces. Zero commission. Direct owner contact.",
  keywords: ["venue booking india", "banquet hall booking", "farmhouse booking india", "wedding venue india", "zero commission venues"],
  authors: [{ name: "Citiviser Network", url: `${BASE_URL}/about` }],
  creator: "Citiviser Platform",
  publisher: "Citiviser India",
  category: "Events & Travel",
  alternates: { canonical: BASE_URL }, 
  openGraph: {
    title: "Citiviser — Discover India's Best Venues",
    description: "AI-verified venues across India. 0% commission. Direct booking.",
    url: BASE_URL,
    siteName: "Citiviser",
    type: "website",
    locale: "en_IN",
    images: [{ url: `${BASE_URL}/og-home.jpg`, width: 1200, height: 630, alt: "Citiviser — Verified Venues Across India" }],
  },
  twitter: { card: "summary_large_image", creator: "@citiviser" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};
// ============================================================================
// 3. STATIC PLATFORM COPY (Trust Signals & AEO FAQs)
// ============================================================================
const STATS = [
  { value: "500+", label: "Premium Venues" },
  { value: "0%", label: "Platform Fees" },
  { value: "100%", label: "AI Verified" },
];

const FAQS = [
  { q: "How is Citiviser different from other platforms?", a: "We charge zero commission. You deal directly with AI-verified property owners, ensuring you get the absolute best B2B pricing without middleman markups." },
  { q: "What does AI-Verified mean?", a: "Before a listing goes live, our system cross-checks property photos, geolocation, and host reliability to eliminate scams and fake listings." },
  { q: "How does the payment process work?", a: "You pay a secure 20% advance via UPI to lock your date instantly. The remaining 80% is paid directly to the venue owner on the day of your event." },
];

// ============================================================================
// 4. CRASH-PROOF DATA FETCHING (Strictly Typed, No Dummy Data)
// ============================================================================
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues")
      .where("status", "==", "active")
      .orderBy("bookingCount", "desc")
      .limit(6)
      .get();
      
    if (snap.empty) return [];
    
    // Explicitly mapping to your strict Venue type
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch (error) { 
    console.error("Firebase Venue Fetch Error:", error); 
    return []; 
  }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(3)
      .get();
      
    if (snap.empty) return [];
    
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch (error) { 
    console.error("Firebase Blog Fetch Error:", error);
    return []; 
  }
}
// ============================================================================
// 5. MAIN PAGE COMPONENT
// ============================================================================
export default async function HomePage() {
  // Fetch live production data in parallel for speed
  const [venues, blogs] = await Promise.all([getFeaturedVenues(), getLatestBlogs()]);

  // ------------------------------------------------------------------------
  // AEO/GEO BRAIN: Dynamic JSON-LD injection
  // ------------------------------------------------------------------------
  const JSON_LD: any = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${BASE_URL}/#organization`,
        "name": "Citiviser",
        "url": BASE_URL,
        "logo": `${BASE_URL}/logo.png`,
        "description": "India's premium zero-commission venue booking marketplace."
      },
      {
        "@type": "WebSite",
        "@id": `${BASE_URL}/#website`,
        "url": BASE_URL,
        "name": "Citiviser",
        "potentialAction": {
          "@type": "SearchAction",
          "target": `${BASE_URL}/venues?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      },
      {
        "@type": "FAQPage",
        "mainEntity": FAQS.map(faq => ({
          "@type": "Question",
          "name": faq.q,
          "acceptedAnswer": { "@type": "Answer", "text": faq.a }
        }))
      }
    ]
  };

  // Only inject the ItemList if we actually pulled live venues from Firebase
  if (venues.length > 0) {
    JSON_LD["@graph"].push({
      "@type": "ItemList",
      "name": "Top Rated AI-Verified Event Venues in India",
      "itemListElement": venues.map((v, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "url": `${BASE_URL}/venues/${v.slug || v.id}`,
        "name": v.propertyName
      }))
    });
  }
  
