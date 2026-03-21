import { Metadata } from "next";

// ── GLOBAL CONSTANTS ────────────────────────────────────────────────────────
const DOMAIN = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";
const BRAND_NAME = "Citiviser";
const TWITTER_HANDLE = "@AbhijeetJain108";
const DEFAULT_LOCALE = "en-IN";

// ── TYPES & INTERFACES ──────────────────────────────────────────────────────
export interface RankMetadataProps {
  title: string;
  description: string;
  urlPath: string;
  imagePath?: string;
  type?: "website" | "article" | "profile"; 
  keywords?: string[];
  publishedTime?: string;
  modifiedTime?: string; // NEW: For freshness algorithms
  authorName?: string;
  videoUrl?: string; 
  noIndex?: boolean; // NEW: To protect private pages (like checkout) from being crawled
}

export interface SchemaProps {
  type: "Venue" | "Article" | "FAQ" | "Breadcrumb";
  title: string;
  description: string;
  urlPath: string;
  imagePath?: string;
  priceRange?: string;
  ratingValue?: number;
  reviewCount?: number;
  city?: string;
  lat?: number; // NEW: Geo-Spatial Local SEO
  lng?: number; // NEW: Geo-Spatial Local SEO
  authorName?: string;
  datePublished?: string; // NEW: E-E-A-T Freshness
  dateModified?: string; // NEW: E-E-A-T Freshness
  videoUrl?: string; 
  availability?: "InStock" | "SoldOut"; 
  faqs?: { question: string; answer: string }[];
  breadcrumbs?: { name: string; url: string }[]; 
  amenities?: string[]; // NEW: Semantic extraction for AI
}

// ── 1. METADATA: TECHNICAL SEO, VSO, ASO, HREFLANG & DEEP LINKING ──────────
export function generateRankMetadata({
  title,
  description,
  urlPath,
  imagePath = "/logo.png",
  type = "website",
  keywords = [],
  publishedTime,
  modifiedTime,
  authorName = "Citiviser Engineering",
  videoUrl,
  noIndex = false,
}: RankMetadataProps): Metadata {
  const fullUrl = `${DOMAIN}${urlPath}`;
  const fullImageUrl = `${DOMAIN}${imagePath}`;

  const openGraphData: any = {
    title,
    description,
    url: fullUrl,
    type,
    siteName: BRAND_NAME,
    locale: DEFAULT_LOCALE,
    images: [
      {
        url: fullImageUrl,
        width: 1200, 
        height: 630,
        alt: `${title} - AI-Verified by Citiviser`,
      },
    ],
  };

  // Advanced Article E-E-A-T
  if (type === "article") {
    openGraphData.authors = [authorName];
    if (publishedTime) openGraphData.publishedTime = publishedTime;
    if (modifiedTime) openGraphData.modifiedTime = modifiedTime;
  }
  
  if (videoUrl) openGraphData.videos = [{ url: videoUrl }]; 

  return {
    title, 
    description,
    keywords: ["venue booking india", "0% commission venues", "Citiviser AI", ...keywords],
    authors: [{ name: authorName }],
    // Hreflang: Tells Google the specific language and region targets
    alternates: {
      canonical: fullUrl,
      languages: {
        "en-IN": fullUrl,
        "hi-IN": `${DOMAIN}/hi${urlPath}`, // Future-proofing for Hindi support
      },
    },
    robots: {
      index: !noIndex,
      follow: !noIndex,
      googleBot: {
        index: !noIndex,
        follow: !noIndex,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    openGraph: openGraphData,
    twitter: {
      card: "summary_large_image",
      site: TWITTER_HANDLE,
      creator: TWITTER_HANDLE,
      title,
      description,
      images: [fullImageUrl],
    },
    appleWebApp: {
      title: BRAND_NAME,
      statusBarStyle: "black-translucent",
      capable: true,
    },
    appLinks: {
      ios: { url: `citiviser:/${urlPath}`, app_store_id: "COMING_SOON" },
      android: { package: "com.citiviser.app", app_name: BRAND_NAME },
      web: { url: fullUrl, should_fallback: true }
    }
  };
}

// ── 2. SCHEMA: AEO, GEO, EEAT, HYPER-LOCAL SEO, & GOOGLE DISCOVER ──────────
export function generateGodLevelSchema(props: SchemaProps) {
  const fullUrl = `${DOMAIN}${props.urlPath}`;
  const fullImageUrl = `${DOMAIN}${props.imagePath || "/logo.png"}`;

  const baseSchema = {
    "@context": "https://schema.org",
    "@id": fullUrl,
    url: fullUrl,
    name: props.title,
    description: props.description,
    image: fullImageUrl,
  };

  // 🏛️ HYPER-LOCAL EVENT VENUE SCHEMA
  if (props.type === "Venue") {
    return {
      ...baseSchema,
      "@type": "EventVenue",
      address: {
        "@type": "PostalAddress",
        addressLocality: props.city || "India",
        addressCountry: "IN",
      },
      // HYPER-LOCAL: Lat/Lng coordinates for Google Maps algorithms
      ...(props.lat && props.lng ? {
        geo: {
          "@type": "GeoCoordinates",
          latitude: props.lat.toString(),
          longitude: props.lng.toString(),
        }
      } : {}),
      ...(props.ratingValue && props.reviewCount ? {
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: props.ratingValue.toString(),
          reviewCount: props.reviewCount.toString(),
          bestRating: "5",
          worstRating: "1"
        }
      } : {}),
      offers: {
        "@type": "Offer",
        priceCurrency: "INR",
        price: props.priceRange ? props.priceRange.replace(/\D/g, '') : "0",
        availability: props.availability === "SoldOut" ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
        url: fullUrl,
        seller: {
          "@type": "Organization",
          name: BRAND_NAME
        }
      },
      ...(props.amenities && props.amenities.length > 0 ? {
        amenityFeature: props.amenities.map(amenity => ({
          "@type": "LocationFeatureSpecification",
          name: amenity,
          value: true
        }))
      } : {}),
      ...(props.videoUrl ? {
        video: {
          "@type": "VideoObject",
          name: `${props.title} - Virtual Tour`,
          description: `Take a virtual tour of ${props.title}`,
          thumbnailUrl: fullImageUrl,
          uploadDate: new Date().toISOString(),
          contentUrl: props.videoUrl
        }
      } : {}),
    };
  }

  // 📝 GEO (Generative Engine Optimization) FOR BLOGS
  if (props.type === "Article") {
    return {
      ...baseSchema,
      "@type": "Article",
      headline: props.title,
      datePublished: props.datePublished || new Date().toISOString(),
      dateModified: props.dateModified || new Date().toISOString(),
      author: {
        "@type": "Person",
        name: props.authorName || "Citiviser Experts",
        url: `${DOMAIN}/about` // E-E-A-T: Links author to an entity
      },
      publisher: {
        "@type": "Organization",
        name: BRAND_NAME,
        logo: {
          "@type": "ImageObject",
          url: `${DOMAIN}/logo.png`
        }
      },
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": fullUrl
      }
    };
  }

  // 🗣️ AEO (Answer Engine) FOR FAQS
  if (props.type === "FAQ" && props.faqs) {
    return {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: props.faqs.map(faq => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer
        }
      }))
    };
  }

  // 🗺️ SSO (Semantic Search): BREADCRUMBS
  if (props.type === "Breadcrumb" && props.breadcrumbs) {
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: props.breadcrumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: `${DOMAIN}${crumb.url}`
      }))
    };
  }

  return baseSchema;
}

// ── 3. CRO & PROGRAMMATIC SEO: THE "SPIDERWEB" LINK GENERATOR ──────────────
export function getSpiderwebLinks(city: string, category: string) {
  const safeCity = encodeURIComponent(city.toLowerCase());
  const safeCategory = encodeURIComponent(category.toLowerCase());
  
  return [
    { label: `Top AI-Verified ${category}s in ${city}`, href: `/venues?city=${safeCity}&category=${safeCategory}` },
    { label: `0% Commission Event Spaces in ${city}`, href: `/venues?city=${safeCity}` },
    { label: `View all Premium ${category}s`, href: `/venues?category=${safeCategory}` },
    { label: `Citiviser Trust & Safety Policy`, href: `/trust-safety` }, 
  ];
}

// ── 4. VEO 2.0 (VOICE ENGINE OPTIMIZATION): SEMANTIC ARIA GENERATOR ────────
/**
 * Advanced VEO: Returns props to spread onto buttons/elements so Screen Readers 
 * and Voice Assistants can understand complex UI states.
 */
export function generateVoiceProps(action: string, context: string, price?: number, isExpanded?: boolean) {
  const label = price 
    ? `${action} ${context} for ${price} rupees per day via secure UPI.` 
    : `${action} ${context}.`;
    
  return {
    "aria-label": label,
    role: "button",
    ...(typeof isExpanded === "boolean" ? { "aria-expanded": isExpanded } : {})
  };
}

// ── 5. GHO 2.0 (GREEN HOSTING): RECURSIVE PAYLOAD COMPRESSOR ───────────────
/**
 * Advanced GHO: Recursively deep-cleans objects, removing nulls, undefined, 
 * empty strings, and empty arrays. Saves max bandwidth and server CPU cycles.
 */
export function compressPayload(obj: any): any {
  if (Array.isArray(obj)) {
    const cleanedArr = obj.map(compressPayload).filter(val => val != null && val !== "");
    return cleanedArr.length ? cleanedArr : undefined;
  } else if (typeof obj === 'object' && obj !== null) {
    const cleanedObj = Object.fromEntries(
      Object.entries(obj)
        .map(([k, v]) => [k, compressPayload(v)])
        .filter(([_, v]) => v != null && v !== "")
    );
    return Object.keys(cleanedObj).length ? cleanedObj : undefined;
  }
  return obj;
    }
