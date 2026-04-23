// lib/rankEngine.ts — The Ultimate Omni-Matrix Engine
// OPTIMIZATIONS ACTIVE: SEO, AEO, GEO, LLMO, VSO, LSO, pSEO, Entity SEO, Zero-Click.

import { Metadata } from "next";

// ── 1. GLOBAL CONSTANTS & BRAND ENTITY ───────────────────────────────────────
const DOMAIN         = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
const BRAND_NAME     = "Citiviser";
const TWITTER_HANDLE = "@AbhijeetJain108";
const DEFAULT_LOCALE = "en-IN";

// ── 2. PROGRAMMATIC SEO (pSEO) MATRICES ──────────────────────────────────────
export const TARGET_STATES = [
  "Maharashtra", "Uttar Pradesh", "Gujarat", "Karnataka", "Tamil Nadu", 
  "West Bengal", "Rajasthan", "Madhya Pradesh", "Bihar", "Punjab", "Haryana",
  "Kerala", "Telangana", "Andhra Pradesh", "Odisha", "Delhi", "Uttarakhand"
];

export const TARGET_CITIES = [
  // Tier 1
  "Mumbai", "Delhi", "Bangalore", "Hyderabad", "Ahmedabad", "Chennai", "Kolkata", "Pune",
  // Tier 2 & 3 (The Core Bharat Market)
  "Indore", "Lucknow", "Jaipur", "Surat", "Nagpur", "Bhopal", "Varanasi", "Agra", 
  "Kanpur", "Patna", "Coimbatore", "Nashik", "Vadodara", "Ludhiana", "Amritsar", 
  "Meerut", "Rajkot", "Jodhpur", "Madurai", "Raipur", "Visakhapatnam", "Ranchi", 
  "Jabalpur", "Gwalior", "Vijayawada", "Faridabad", "Ghaziabad", "Aurangabad", 
  "Solapur", "Hubli", "Mysore", "Bareilly", "Moradabad", "Jalandhar", "Bhubaneswar", 
  "Allahabad", "Gorakhpur", "Kota", "Udaipur", "Dehradun", "Kochi", "Trivandrum", 
  "Guwahati", "Chandigarh", "Noida", "Gurgaon", "Mangalore", "Belgaum", "Ujjain"
];

export const VENUE_CATEGORIES_SEO = [
  "Banquet Hall", "Farmhouse", "Premium Resort", "Conference Room", "Marriage Garden", 
  "Luxury Homestay", "Rooftop Venue", "Party Lawn", "5-Star Hotel", "Corporate Retreat"
];

export const OCCASIONS_SEO = [
  "Wedding", "Corporate Event", "Birthday Party", "Pre-Wedding Shoot", "Anniversary", "Offsite"
];

// ── 3. STRICT TYPES ──────────────────────────────────────────────────────────
export interface RankMetadataProps {
  title: string; description: string; urlPath: string; imagePath?: string;
  type?: "website" | "article" | "profile"; keywords?: string[];
  publishedTime?: string; modifiedTime?: string; authorName?: string;
  videoUrl?: string; noIndex?: boolean;
}

export interface SchemaProps {
  type: "Venue" | "Article" | "FAQ" | "Breadcrumb" | "Organization" | "WebSite" | "ItemList";
  title?: string; description?: string; urlPath?: string; imagePath?: string;
  priceRange?: string; ratingValue?: number; reviewCount?: number;
  city?: string; state?: string; lat?: number; lng?: number;
  authorName?: string; datePublished?: string; dateModified?: string;
  availability?: "InStock" | "SoldOut";
  faqs?: { question: string; answer: string }[];
  breadcrumbs?: { name: string; url: string }[];
  amenities?: string[];
  items?: { name: string; url: string; image?: string }[]; // For ItemList (E-commerce SEO)
}

const sanitizeUrl = (path: string) => {
  if (!path) return DOMAIN;
  return `${DOMAIN}${path.startsWith('/') ? path : `/${path}`}`;
};
  // ── 4. METADATA ENGINE (CTR, Mobile, & Discover SEO) ─────────────────────────
export function generateRankMetadata({
  title, description, urlPath, imagePath = "/logo.png", type = "website",
  keywords = [], publishedTime, modifiedTime, authorName = "Citiviser",
  videoUrl, noIndex = false,
}: RankMetadataProps): Metadata {
  const fullUrl = sanitizeUrl(urlPath);
  const fullImageUrl = sanitizeUrl(imagePath);

  const openGraphData: Record<string, unknown> = {
    title, description, url: fullUrl, type, siteName: BRAND_NAME, locale: DEFAULT_LOCALE,
    images: [{ url: fullImageUrl, width: 1200, height: 630, alt: `${title} — ${BRAND_NAME}` }],
  };

  if (type === "article") {
    openGraphData.authors = [authorName];
    if (publishedTime) openGraphData.publishedTime = publishedTime;
    if (modifiedTime)  openGraphData.modifiedTime  = modifiedTime;
  }
  if (videoUrl) openGraphData.videos = [{ url: videoUrl }];

  return {
    title, description,
    keywords: [
      "venue booking india", "zero commission venue", "premium event spaces", 
      "book banquet hall online", "farmhouse for party", "Citiviser verified",
      ...keywords,
    ],
    authors: [{ name: authorName }],
    alternates: { canonical: fullUrl, languages: { "en-IN": fullUrl } },
    robots: {
      index: !noIndex, follow: !noIndex,
      googleBot: {
        index: !noIndex, follow: !noIndex,
        "max-video-preview": -1, "max-image-preview": "large", "max-snippet": -1,
      },
    },
    openGraph: openGraphData as Metadata["openGraph"],
    twitter: {
      card: "summary_large_image", site: TWITTER_HANDLE, creator: TWITTER_HANDLE,
      title, description, images: [fullImageUrl],
    },
    appleWebApp: { title: BRAND_NAME, statusBarStyle: "black-translucent", capable: true },
    formatDetection: { telephone: true, date: true, address: true, email: true }, // Local SEO Signals
  };
  }
// ── 5. GOD LEVEL SCHEMA (Semantic Entity & LLMO Optimization) ───────────────
export function generateGodLevelSchema(props: SchemaProps | string) {
  const typeStr = typeof props === "string" ? props : props.type;
  
  // A. ORGANIZATION (Knowledge Graph & Brand SEO)
  if (typeStr.toLowerCase() === "organization") {
    return {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": `${DOMAIN}/#organization`,
      name: BRAND_NAME,
      url: DOMAIN,
      logo: `${DOMAIN}/logo.png`,
      description: "India's premium venue booking marketplace. Zero commission, UPI-native, verified properties.",
      foundingDate: "2024",
      foundingLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "New Delhi", addressCountry: "IN" } },
      areaServed: { "@type": "Country", name: "India" },
      knowsAbout: ["Venue Booking", "Banquet Halls", "Event Management", "Farmhouse Booking", "Wedding Venues"],
      sameAs: [
        "https://twitter.com/AbhijeetJain108",
        "https://www.linkedin.com/company/citiviser"
      ],
      contactPoint: {
        "@type": "ContactPoint", email: "citiviser@gmail.com", contactType: "customer service",
        areaServed: "IN", availableLanguage: ["English", "Hindi"],
      },
    };
  }

  // B. WEBSITE & SEARCHBOX (Sitelinks & Zero-Click)
  if (typeStr.toLowerCase() === "website") {
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${DOMAIN}/#website`,
      url: DOMAIN,
      name: BRAND_NAME,
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${DOMAIN}/venues?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    };
  }

  const p = props as SchemaProps;
  const fullUrl = sanitizeUrl(p.urlPath || "");
  const fullImageUrl = sanitizeUrl(p.imagePath || "/logo.png");

  const baseSchema = {
    "@context": "https://schema.org",
    "@id": fullUrl,
    url: fullUrl,
    name: p.title || BRAND_NAME,
    description: p.description || "",
    image: fullImageUrl,
  };

  // C. VENUE / LOCAL BUSINESS (Local SEO & Maps Optimization)
  if (p.type === "Venue") {
    return {
      ...baseSchema,
      "@type": ["EventVenue", "LocalBusiness"],
      address: {
        "@type": "PostalAddress",
        addressLocality: p.city || "India",
        addressRegion: p.state || "",
        addressCountry: "IN",
      },
      ...(p.lat && p.lng ? {
        geo: { "@type": "GeoCoordinates", latitude: p.lat.toString(), longitude: p.lng.toString() },
      } : {}),
      ...(p.ratingValue && p.reviewCount ? {
        aggregateRating: {
          "@type": "AggregateRating", ratingValue: p.ratingValue.toString(),
          reviewCount: p.reviewCount.toString(), bestRating: "5", worstRating: "1",
        },
      } : {}),
      offers: {
        "@type": "Offer", priceCurrency: "INR",
        price: p.priceRange ? p.priceRange.replace(/\D/g, "") : "0",
        availability: p.availability === "SoldOut" ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
        seller: { "@type": "Organization", name: BRAND_NAME },
      },
      ...(p.amenities?.length ? {
        amenityFeature: p.amenities.map(a => ({
          "@type": "LocationFeatureSpecification", name: a, value: true,
        })),
      } : {}),
    };
  }

  // D. ARTICLE (Topical Authority & Content SEO)
  if (p.type === "Article") {
    return {
      ...baseSchema,
      "@type": "Article",
      headline: p.title,
      datePublished: p.datePublished || new Date().toISOString(),
      dateModified: p.dateModified || new Date().toISOString(),
      author: { "@type": "Person", name: p.authorName || "Citiviser Team", url: `${DOMAIN}/about` },
      publisher: { "@type": "Organization", name: BRAND_NAME, logo: { "@type": "ImageObject", url: `${DOMAIN}/logo.png` } },
      mainEntityOfPage: { "@type": "WebPage", "@id": fullUrl },
    };
  }

  // E. FAQ (Answer Engine & "People Also Ask" Optimization)
  if (p.type === "FAQ" && p.faqs) {
    return {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: p.faqs.map(faq => ({
        "@type": "Question", name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    };
  }

  // F. ITEM LIST (E-commerce / Marketplace Grid Optimization)
  if (p.type === "ItemList" && p.items) {
    return {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: p.items.map((item, i) => ({
        "@type": "ListItem", position: i + 1,
        item: { "@type": "EventVenue", name: item.name, url: sanitizeUrl(item.url), image: item.image ? sanitizeUrl(item.image) : undefined }
      }))
    };
  }

  // G. BREADCRUMBS (Site Structure & Crawlability)
  if (p.type === "Breadcrumb" && p.breadcrumbs) {
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: p.breadcrumbs.map((crumb, i) => ({
        "@type": "ListItem", position: i + 1, name: crumb.name, item: sanitizeUrl(crumb.url),
      })),
    };
  }

  return baseSchema;
      }
                   // ── 6. PROGRAMMATIC SEO SPIDERWEB (Internal Linking & Content Gaps) ─────────
export function getSpiderwebLinks(city: string, category: string) {
  const safeCity = encodeURIComponent(city);
  const safeCategory = encodeURIComponent(category);

  return [
    { label: `Premium ${category}s in ${city}`, href: `/venues?city=${safeCity}&category=${safeCategory}` },
    { label: `Book Event Spaces in ${city}`, href: `/venues?city=${safeCity}` },
    { label: `Top ${category}s Across India`, href: `/venues?category=${safeCategory}` },
    { label: `Wedding Venues in ${city}`, href: `/venues?city=${safeCity}&category=Wedding` },
  ];
}

// ── 7. ZERO-CLICK FAQ GENERATOR (Answer Engine Match) ────────────────────────
export function generateCityFAQs(city: string, category: string) {
  return [
    {
      question: `How do I book a premium ${category.toLowerCase()} in ${city}?`,
      answer: `You can book a verified ${category.toLowerCase()} in ${city} directly on Citiviser. Browse AI-verified listings, select your date, and pay a secure 20% advance via UPI. No commission, no hidden fees.`,
    },
    {
      question: `What is the average price of a ${category.toLowerCase()} in ${city}?`,
      answer: `Prices for a ${category.toLowerCase()} in ${city} on Citiviser start from ₹15,000 for standard spaces and can exceed ₹2,00,000 for luxury properties. All prices shown are final with zero platform commission.`,
    },
    {
      question: `Are the venues in ${city} physically verified?`,
      answer: `Yes. Every ${category.toLowerCase()} listed on Citiviser undergoes strict verification for location accuracy, pricing transparency, and amenity quality before receiving the Verified badge.`,
    },
  ];
}

// ── 8. VOICE SEARCH & UX OPTIMIZATION (VSO & UXO) ───────────────────────────
export function generateVoiceProps(action: string, context: string, price?: number, isExpanded?: boolean) {
  // Generates "Speakable" aria-labels for Siri/Google Assistant indexing
  const label = price
    ? `${action} ${context} for ${price.toLocaleString("en-IN")} rupees via secure UPI.`
    : `${action} ${context}.`;

  return {
    "aria-label": label,
    ...(typeof isExpanded === "boolean" ? { "aria-expanded": isExpanded } : {}),
  };
}

// ── 9. PAYLOAD COMPRESSOR (Core Web Vitals & Rendering Optimization) ────────
export function compressPayload(obj: unknown): unknown {
  // Recursively strips null/undefined/empty data to minimize JSON payload size
  if (Array.isArray(obj)) {
    const cleaned = obj.map(compressPayload).filter(v => v != null && v !== "");
    return cleaned.length ? cleaned : undefined;
  }
  if (typeof obj === "object" && obj !== null) {
    const cleaned = Object.fromEntries(
      Object.entries(obj as Record<string, unknown>)
        .map(([k, v]) => [k, compressPayload(v)])
        .filter(([, v]) => v != null && v !== "")
    );
    return Object.keys(cleaned).length ? cleaned : undefined;
  }
  return obj;
     }
      // ── 10. BACKWARD COMPATIBILITY EXPORTS (Fixes Vercel Build Error) ─────────────
// These functions explicitly export the unified schema calls so existing 
// pages like /about do not crash during the Turbopack build phase.

export function generateOrganizationSchema() {
  return generateGodLevelSchema("organization");
}

export function generateWebSiteSchema() {
  return generateGodLevelSchema("website");
          }

