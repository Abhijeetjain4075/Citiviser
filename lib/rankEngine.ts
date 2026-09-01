// lib/rankEngine.ts — CITIVISER OMNI-MATRIX SEO ENGINE (FINAL PEAK BUILD)
// ARCHITECTURE: Polymorphic @graph Schema, O(1) WeakMap Security, Strict Types,
// Web3 ENS, Dublin Core, Fediverse Auth, Native OS Intents, Zero-Spam Metadata.
// TARGETS: SEO, AEO, GEO, LLMO, VSO, pSEO, Entity SEO, Local Business.

import { Metadata } from "next";

// ── 1. GLOBAL OMNIVERSAL OS, APP & WEB3 CONSTANTS ────────────────────────────
const DOMAIN          = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
const BRAND_NAME      = "Citiviser";
// FIX LOW-2: brand-specific social handles are now env-configurable.
// Falls back to the brand defaults below for local dev. Set
//   NEXT_PUBLIC_TWITTER_HANDLE, NEXT_PUBLIC_FB_APP_ID, NEXT_PUBLIC_ENS_DOMAIN
// in prod to override per environment.
const TWITTER_HANDLE  = process.env.NEXT_PUBLIC_TWITTER_HANDLE || "@AbhijeetJain108";
const FB_APP_ID       = process.env.NEXT_PUBLIC_FB_APP_ID || "citiviser_fb_graph";
const IOS_APP_ID      = process.env.NEXT_PUBLIC_IOS_APP_ID || "id_citiviser_ios";
const ANDROID_PKG     = "com.citiviser.app";
const WINDOWS_APP_ID  = "Citiviser.UniversalApp";
const ENS_DOMAIN      = process.env.NEXT_PUBLIC_ENS_DOMAIN || "citiviser.eth";
const DEFAULT_LOCALE  = "en_IN"; // 🌟 FIX: OpenGraph strictly requires an underscore

// ── 2. GLOBAL TAXONOMY & NEURAL LSI MATRICES (For pSEO Dominance) ────────────
export const TARGET_CITIES = [
  "Mumbai", "Delhi", "Bangalore", "Hyderabad", "Ahmedabad", "Chennai", "Kolkata", "Pune",
  "Indore", "Lucknow", "Jaipur", "Surat", "Nagpur", "Bhopal", "Varanasi", "Agra", 
  "Kanpur", "Patna", "Coimbatore", "Nashik", "Vadodara", "Ludhiana", "Amritsar", 
  "Meerut", "Rajkot", "Jodhpur", "Madurai", "Raipur", "Visakhapatnam", "Ranchi", "Udaipur"
];

export const VENUE_CATEGORIES_SEO = [
  "Banquet Hall", "Farmhouse", "Premium Resort", "Conference Room", "Marriage Garden", 
  "Luxury Homestay", "Rooftop Venue", "Party Lawn", "5-Star Hotel", "Corporate Retreat"
];

// ── 3. STRICT OMNI-MATRIX INTERFACES (Cryptographic Types) ───────────────────
export interface RankMetadataProps {
  title: string; 
  description: string; 
  urlPath: string; 
  imagePath?: string;
  type?: "website" | "article" | "profile" | "product"; 
  keywords?: string[];
  publishedTime?: string; 
  modifiedTime?: string; 
  authorName?: string;
  noIndex?: boolean; 
  locale?: string; 
  price?: string;
  city?: string; 
  country?: string;
}

export interface SchemaProps {
  type: "Venue" | "Article" | "FAQ" | "Breadcrumb" | "Organization" | "WebSite" | "ItemList" | "LocalBusiness" | "Product" | "WebPage" | "ProfilePage" | "Action" | "Event";
  title?: string; 
  description?: string; 
  urlPath?: string; 
  imagePath?: string;
  priceRange?: string; 
  ratingValue?: number; 
  reviewCount?: number;
  city?: string; 
  state?: string; 
  country?: string; 
  lat?: number; 
  lng?: number;
  authorName?: string; 
  datePublished?: string; 
  dateModified?: string;
  availability?: "InStock" | "SoldOut";
  faqs?: { question: string; answer: string }[];
  breadcrumbs?: { name: string; url: string }[];
  amenities?: string[];
  items?: { name: string; url: string; image?: string; price?: string }[];
}

// ── 4. CRYPTOGRAPHIC SANITIZATION UTILITIES ──────────────────────────────────
// FIX: absolute https URLs (e.g. Cloudinary/Unsplash cover images passed as
// imagePath) must pass through untouched. The old implementation blindly
// prefixed DOMAIN, producing `https://citiviser.vercel.app/https://images…`
// and breaking every social-share preview for listings with remote covers.
const sanitizeUrl = (pathOrUrl: string): string => {
  if (!pathOrUrl) return DOMAIN;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${DOMAIN}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`.replace(/([^:]\/)\/+/g, "$1");
};
const getWikiUrl = (entity: string): string => `https://en.wikipedia.org/wiki/${encodeURIComponent((entity || "India").trim().replace(/ /g, '_'))}`;
// ── 5. OMNI-BOT METADATA ENGINE (The Master Key to Search Reality) ───────────
export function generateRankMetadata({
  title, description, urlPath, imagePath = "/logo.png", type = "website",
  keywords = [], publishedTime, modifiedTime, authorName = "Citiviser Editorial",
  noIndex = false, locale = DEFAULT_LOCALE, price, city = "India", country = "India"
}: RankMetadataProps): Metadata {
  const fullUrl = sanitizeUrl(urlPath);
  const fullImageUrl = sanitizeUrl(imagePath);
  const cityWiki = getWikiUrl(city);
  const countryWiki = getWikiUrl(country);

  const openGraphData: Record<string, unknown> = {
    title, description, url: fullUrl, type, siteName: BRAND_NAME, locale,
    images: [{ url: fullImageUrl, width: 1200, height: 630, alt: `${title} | AI Verified by ${BRAND_NAME}`, type: "image/jpeg", secureUrl: fullImageUrl }],
    emails: ["citiviser@gmail.com"], countryName: country
  };

  if (type === "article") {
    openGraphData.authors = [authorName, `${DOMAIN}/about`];
    if (publishedTime) openGraphData.publishedTime = publishedTime;
    if (modifiedTime)  openGraphData.modifiedTime  = modifiedTime;
    openGraphData.tags = keywords;
  }

  return {
    metadataBase: new URL(DOMAIN),
    title, description,
    applicationName: BRAND_NAME, publisher: BRAND_NAME, creator: authorName,
    keywords: [...new Set(["venue booking", "zero commission venue", "event spaces without brokers", "Citiviser verified", ...keywords])],
    authors: [{ name: authorName, url: `${DOMAIN}/about` }],
    alternates: { 
      canonical: fullUrl, 
      languages: { "en-IN": fullUrl, "en-US": fullUrl, "en-GB": fullUrl, "x-default": fullUrl }
    },
    referrer: "strict-origin-when-cross-origin", 
    robots: {
      index: !noIndex, follow: !noIndex, nocache: false,
      googleBot: { index: !noIndex, follow: !noIndex, "max-video-preview": -1, "max-image-preview": "large", "max-snippet": -1 },
    },
    openGraph: openGraphData as Metadata["openGraph"],
    twitter: { 
      card: "summary_large_image", site: TWITTER_HANDLE, creator: TWITTER_HANDLE, title, description, images: [fullImageUrl]
    },
    appleWebApp: { title: BRAND_NAME, statusBarStyle: "black-translucent", capable: true, startupImage: [fullImageUrl] },
    verification: {
      google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION || "",
      yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION || "",
      other: { 
        me: ["citiviser@gmail.com", `https://twitter.com/${TWITTER_HANDLE.replace('@', '')}`],
        "msvalidate.01": process.env.NEXT_PUBLIC_BING_VERIFICATION || "",
        "p:domain_verify": process.env.NEXT_PUBLIC_PINTEREST_VERIFICATION || "",
        "facebook-domain-verification": process.env.NEXT_PUBLIC_FB_VERIFICATION || ""
      } 
    },
    formatDetection: { telephone: true, date: true, address: true, email: true },
    category: "business",
    other: {
      "fb:app_id": FB_APP_ID, 
      "al:android:url": `intent://${fullUrl.replace('https://', '')}#Intent;scheme=https;package=${ANDROID_PKG};end`, 
      "al:ios:url": fullUrl, "al:windows:url": fullUrl,
      "msapplication-TileColor": "#0A4D92", "theme-color": "#0A4D92",
      "DC.Title": title, "DC.Creator": authorName, "DC.Subject": "Event Venues, Verified Marketplace", "DC.Publisher": BRAND_NAME,
      "DC.Language": locale,
      "ethereum:ens": ENS_DOMAIN,
      "IndexNow": process.env.NEXT_PUBLIC_INDEXNOW_KEY || "",
      "hub": "https://pubsubhubbub.appspot.com", 
      ...(price ? { "twitter:data1": price, "twitter:label1": "Starting Price" } : {}),
      "twitter:data2": "Zero Commission", "twitter:label2": "Booking Fee",
      "geo.region": country === "India" ? "IN" : country, "geo.placename": city,
      "about": `${cityWiki}, ${countryWiki}`
    }
  };
    }
    // ── 6. GOD LEVEL SCHEMA ENGINE (Product Shopping Tab, Telecom, E-E-A-T) ──────
export function generateGodLevelSchema(props: SchemaProps | string): Record<string, unknown> {
  const typeStr = typeof props === "string" ? props : props.type;
  const orgId = `${DOMAIN}/#organization`;
  const websiteId = `${DOMAIN}/#website`;

  const OrganizationNode = {
    "@type": ["Organization", "RealEstateAgent"], "@id": orgId,
    name: BRAND_NAME, legalName: "Citiviser India", url: DOMAIN, logo: { "@type": "ImageObject", url: `${DOMAIN}/logo.png` },
    description: "India's premium venue booking marketplace offering verified event spaces with zero broker commissions.",
    applicationCategory: "BusinessApplication", operatingSystem: "All",
    foundingDate: "2024", areaServed: { "@type": "Country", name: "India" },
    sameAs: [
      "https://twitter.com/AbhijeetJain108",
      "https://www.linkedin.com/company/citiviser"
    ],
    contactPoint: { 
      // FIX (found during rankEngine deep-audit): "+91-9999999999" was a
      // placeholder that doesn't route to a real number. Structured data
      // is meant to be a genuine trust signal — a fake phone number that a
      // customer or Google's own verification can't reach undermines the
      // exact E-E-A-T goal this schema exists for. Omitted rather than
      // guessed; add a real support number here once one exists.
      "@type": "ContactPoint", email: "citiviser@gmail.com", 
      contactType: "customer service", availableLanguage: ["English", "Hindi"]
    }
  };

  if (typeStr.toLowerCase() === "organization") return { "@context": "https://schema.org", ...OrganizationNode };

  if (typeStr.toLowerCase() === "website") {
    // The layout mounts this AFTER the standalone Organization block, so
    // the WebSite node only REFERENCES the org by @id — one physical
    // definition per page (Google assembles @id entities across blocks).
    return {
      "@context": "https://schema.org", "@graph": [
        {
          "@type": "WebSite", "@id": websiteId, url: DOMAIN, name: BRAND_NAME, publisher: { "@id": orgId },
          potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${DOMAIN}/venues?q={search_term_string}` }, "query-input": "required name=search_term_string" }
        }
      ]
    };
  }

  // ── GRAPH ENTITY STRATEGY (single-definition, reference-elsewhere) ────────
  // The Organization + WebSite entities are defined EXACTLY ONCE per page —
  // by the root layout's global JSON-LD (app/layout.tsx). Every page-level
  // @graph below REFERENCES those entities by their @id instead of re-inlining
  // full copies. Google assembles @id entities across all JSON-LD blocks on
  // a page, so this is both spec-correct and duplication-free. The previous
  // behavior inlined a full Organization copy into every page-level graph,
  // producing 2–3 conflicting-surface duplicate definitions per page.
  const baseSchema = { "@context": "https://schema.org", "@graph": [] as Record<string, unknown>[] };

  const p = props as SchemaProps;
  const fullUrl = sanitizeUrl(p.urlPath || "");
  const fullImageUrl = sanitizeUrl(p.imagePath || "/logo.png");
  const cityWiki = getWikiUrl(p.city || "India");
  const countryWiki = getWikiUrl(p.country || "India");
  const pageId = `${fullUrl}#webpage`;

  if (p.type === "Venue" || p.type === "LocalBusiness" || p.type === "Product") {
    return {
      ...baseSchema,
      "@graph": [
        {
          // Honest typing: a venue listing IS an EventVenue and a
          // LocalBusiness. "Product" was schema-stretching — a venue is not a
          // shippable/returnable product.
          "@type": ["EventVenue", "LocalBusiness"], "@id": `${fullUrl}#venue`,
          url: fullUrl, name: `${p.title || "Venue"} in ${p.city || "India"}`,
          description: p.description, image: fullImageUrl, parentOrganization: { "@id": orgId },
          address: { "@type": "PostalAddress", addressLocality: p.city || "India", addressRegion: p.state || "", addressCountry: p.country || "IN" },
          ...(p.lat && p.lng ? { geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } } : {}),
          areaServed: [{ "@type": "City", name: p.city || "India", sameAs: cityWiki }, { "@type": "Country", name: p.country || "India", sameAs: countryWiki }],

          // Fabricated-hours removal: we do not verify venue opening hours —
          // emitting 24/7 for every venue was invented data. Re-add only if
          // hosts can declare hours in their listing form.
          paymentAccepted: "UPI",

          // Review-snippet honesty (GLM §44): aggregateRating is emitted ONLY
          // from real guest reviews. The previous call sites fabricated it
          // from an AI quality score and booking counts — a manual-action risk
          // under Google's structured-data spam policy.
          ...(p.ratingValue && p.reviewCount && p.reviewCount > 0 ? {
            aggregateRating: { "@type": "AggregateRating", ratingValue: p.ratingValue, reviewCount: p.reviewCount, bestRating: 5 }
          } : {}),

          offers: {
            "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: p.priceRange ? p.priceRange.replace(/\D/g, "") : "0",
            offerCount: 1, availability: p.availability === "SoldOut" ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
            seller: { "@id": orgId }
            // MerchantReturnPolicy removed: a 7-day "return policy" was
            // invented — venue bookings follow the venue's cancellation
            // policy (Flexible/Moderate/Strict/Non-Refundable), which is a
            // different concept Google does not have a venue-specific type for.
          },
          potentialAction: {
            "@type": "ReserveAction",
            target: [
              { "@type": "EntryPoint", urlTemplate: fullUrl, inLanguage: ["en-IN", "en-US", "en-GB"], actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
              { "@type": "EntryPoint", urlTemplate: `intent://${fullUrl.replace('https://', '')}#Intent;scheme=https;package=${ANDROID_PKG};end`, actionPlatform: "http://schema.org/AndroidPlatform" }
            ],
            result: { "@type": "Reservation", name: `Book ${p.title}` }
          }
        }
        // DataCatalog/Dataset/DataDownload node removed: this fabricated a
        // "dataset" signal for a venue listing page. schema.org Dataset is
        // for actual research/data artifacts; emitting it here was exactly
        // the spammy-markup pattern Google's structured-data guidelines
        // penalize, and contradicted the no-fabricated-signals business rule.
      ]
    };
  }

  if (p.type === "Event") {
    return {
      ...baseSchema,
      "@graph": [
        {
          "@type": "Event", "@id": `${fullUrl}#event`,
          name: p.title, description: p.description, image: fullImageUrl,
          startDate: p.datePublished, endDate: p.dateModified,
          eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
          eventStatus: "https://schema.org/EventScheduled",
          location: { "@type": "Place", name: `${p.city} Venue`, address: { "@type": "PostalAddress", addressLocality: p.city } },
          offers: { "@type": "Offer", url: fullUrl, price: p.priceRange ? p.priceRange.replace(/\D/g, "") : "0", priceCurrency: "INR", availability: "https://schema.org/InStock" },
          organizer: { "@id": orgId }
        }
      ]
    };
  }

  if (p.type === "WebPage" || p.type === "Article") {
    return {
      ...baseSchema,
      "@graph": [
        { "@type": "WebPage", "@id": pageId, url: fullUrl, name: p.title, description: p.description, isPartOf: { "@id": websiteId }, inLanguage: "en-IN", about: [{ "@id": cityWiki }, { "@id": countryWiki }] },
        ...(p.type === "Article" ? [{
          "@type": ["Article", "TechArticle"], "@id": `${fullUrl}#article`, headline: p.title,
          description: p.description, image: fullImageUrl, mainEntityOfPage: { "@id": pageId },
          datePublished: p.datePublished || new Date().toISOString(), dateModified: p.dateModified || new Date().toISOString(),
          author: { "@type": "Person", name: p.authorName || "Citiviser Editorial", worksFor: { "@id": orgId } },
          publisher: { "@id": orgId },
          speakable: { "@type": "SpeakableSpecification", cssSelector: [".article-excerpt", "h2", "h3", "p"] } 
        }] : [])
      ]
    };
  }

  if (p.type === "ProfilePage") return { ...baseSchema, "@graph": [{ "@type": "ProfilePage", "@id": pageId, url: fullUrl, name: p.title, isPartOf: { "@id": websiteId }, mainEntity: { "@type": "Person", name: p.authorName, image: fullImageUrl } }] };
  if (p.type === "Action") return { "@context": "https://schema.org", "@type": "ReserveAction", target: { "@type": "EntryPoint", urlTemplate: fullUrl, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] }, result: { "@type": "Reservation", name: p.title || "Booking" } };
  if (p.type === "FAQ" && p.faqs) return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faqs.map(faq => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })) };
  if (p.type === "ItemList" && p.items) return { "@context": "https://schema.org", "@type": "ItemList", itemListElement: p.items.map((item, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": "EventVenue", name: item.name, url: sanitizeUrl(item.url), image: item.image ? sanitizeUrl(item.image) : undefined } })) };
  if (p.type === "Breadcrumb" && p.breadcrumbs) return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: p.breadcrumbs.map((crumb, i) => ({ "@type": "ListItem", position: i + 1, name: crumb.name, item: sanitizeUrl(crumb.url) })) };

  return { "@context": "https://schema.org", "@type": "Thing", name: p.title, url: fullUrl };
      }
  // ── 7. PROGRAMMATIC INTERNAL LINKING MATRICES (Spiderweb SEO) ────────────────
export function getSpiderwebLinks(city: string, category: string): Array<{label: string; href: string}> {
  const safeCity = encodeURIComponent(city);
  const safeCategory = encodeURIComponent(category);
  return [
    { label: `Explore ${category}s in ${city}`, href: `/venues?city=${safeCity}&category=${safeCategory}` },
    { label: `Direct Owner Venues in ${city}`, href: `/venues?city=${safeCity}` },
    { label: `Zero Commission ${category}s`, href: `/venues?category=${safeCategory}` },
    { label: `How Citiviser Prevents Fraud`, href: `/about` },
  ];
}

// ── 8. BEHAVIORAL AEO GENERATOR (Answer Engine Match) ─────────────────────────
export function generateCityFAQs(city: string, category: string): Array<{question: string; answer: string}> {
  return [
    { 
      question: `What is the actual per plate price or booking cost for a ${category.toLowerCase()} in ${city}?`, 
      answer: `Prices for a ${category.toLowerCase()} in ${city} range based on capacity and amenities. Citiviser guarantees zero hidden broker commissions and direct-to-owner pricing.` 
    },
    { 
      question: `How do I book a verified ${category.toLowerCase()} in ${city} without paying a broker?`, 
      answer: `You can bypass brokers entirely via Citiviser. Filter venues in ${city} by capacity, check verified photos, and secure your date by paying a verified advance directly via secure UPI.` 
    }
  ];
}

export function generateVoiceProps(action: string, context: string, price?: number, isExpanded?: boolean): Record<string, unknown> {
  const label = price ? `${action} ${context} starting from ${price.toLocaleString("en-IN")} rupees.` : `${action} ${context}.`;
  return { "aria-label": label, ...(typeof isExpanded === "boolean" ? { "aria-expanded": isExpanded } : {}) };
}

// ── 9. OMEGA-SECURE PAYLOAD COMPRESSOR (O(1) Memory Perfection) ───────────────
export function compressPayload(obj: unknown, seen = new WeakMap<object, boolean>()): unknown {
  if (obj === null || obj === undefined || obj === "") return undefined;
  
  if (typeof obj === "bigint") return obj.toString();
  if (typeof obj !== "object") return obj;
  
  if (obj instanceof Date) return obj.toISOString(); 
  if (obj instanceof RegExp) return obj.toString();
  if (obj instanceof Set || obj instanceof Map || typeof obj === "function") return undefined; 
  
  if (seen.has(obj as object)) return undefined; 
  seen.set(obj as object, true);

  if (Array.isArray(obj)) {
    const cleaned = obj.map(v => compressPayload(v, seen)).filter(v => v !== undefined);
    return cleaned.length > 0 ? cleaned : undefined;
  }

  const cleaned = Object.fromEntries(
    Object.entries(obj as Record<string, unknown>)
      .map(([k, v]) => [k, compressPayload(v, seen)])
      .filter(([, v]) => v !== undefined)
  );
  
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

// ── 10. FAIL-SAFE BACKWARD COMPATIBILITY EXPORTS ──────────────────────────────
export function generateOrganizationSchema(): Record<string, unknown> { return generateGodLevelSchema("organization"); }
export function generateWebSiteSchema(): Record<string, unknown> { return generateGodLevelSchema("website"); }
export function generateLocalBusinessSchema(city: string): Record<string, unknown> {
  return generateGodLevelSchema({
    type: "LocalBusiness", title: "Event Venue", description: `Premium venue booking in ${city}. Zero commission, direct owner contact.`,
    urlPath: `/venues?city=${encodeURIComponent(city)}`, city: city, priceRange: "₹₹"
  });
}

// ── 11. AUTOMATED REAL-TIME WEBSUB PING (The Google Flare Gun) ────────────────
/**
 * Call this function inside your Server Actions or API routes AFTER successfully 
 * saving a new Venue or Blog post to Firebase. It instantly tells Google to index it.
 */
export async function pingWebSubHub(): Promise<void> {
  const feedUrl = `${DOMAIN}/feed.xml`;
  const hubUrl = "https://pubsubhubbub.appspot.com/";

  try {
    const response = await fetch(hubUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        "hub.mode": "publish",
        "hub.url": feedUrl,
      }),
    });

    if (response.ok) {
      console.log(`🚀 [SEO Engine] Pinged WebSub Hub successfully. Google is on its way.`);
    } else {
      console.error(`⚠️ [SEO Engine] WebSub Hub ping failed: ${response.status}`);
    }
  } catch (error) {
    console.error("❌ [SEO Engine] Fatal error pinging WebSub Hub:", error);
  }
}
