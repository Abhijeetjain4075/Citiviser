import { Metadata } from "next";

// ── GLOBAL CONSTANTS ────────────────────────────────────────────────────────
const DOMAIN = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";
const BRAND_NAME = "Citiviser";
const TWITTER_HANDLE = "@AbhijeetJain108";

// ── TYPES & INTERFACES ──────────────────────────────────────────────────────
export interface RankMetadataProps {
  title: string;
  description: string;
  urlPath: string;
  imagePath?: string;
  type?: "website" | "article" | "profile" | "place";
  keywords?: string[];
  publishedTime?: string;
  authorName?: string;
}

export interface SchemaProps {
  type: "Venue" | "Article" | "FAQ";
  title: string;
  description: string;
  urlPath: string;
  imagePath?: string;
  priceRange?: string;
  ratingValue?: number;
  reviewCount?: number;
  city?: string;
  authorName?: string;
  faqs?: { question: string; answer: string }[];
}

// ── 1. TECHNICAL SEO, VSO, ASO, & PROGRAMMATIC SEO GENERATOR ───────────────
/**
 * Injects perfect Metadata for OpenGraph, Twitter, Canonical, and Apple Web App.
 */
export function generateRankMetadata({
  title,
  description,
  urlPath,
  imagePath = "/logo.png",
  type = "website",
  keywords = [],
  publishedTime,
  authorName = "Citiviser Engineering",
}: RankMetadataProps): Metadata {
  const fullUrl = `${DOMAIN}${urlPath}`;
  const fullImageUrl = `${DOMAIN}${imagePath}`;

  return {
    title, // Note: layout.tsx automatically appends " | Citiviser"
    description,
    keywords: ["venue booking india", "0% commission venues", ...keywords],
    authors: [{ name: authorName }],
    alternates: {
      canonical: fullUrl,
    },
    // VSO (Visual Search Optimization) & ASO (App Store Optimization)
    openGraph: {
      title,
      description,
      url: fullUrl,
      type,
      siteName: BRAND_NAME,
      images: [
        {
          url: fullImageUrl,
          width: 1200,
          height: 630,
          alt: `${title} - Verified by Citiviser`,
        },
      ],
      ...(publishedTime && { publishedTime }),
    },
    twitter: {
      card: "summary_large_image",
      site: TWITTER_HANDLE,
      creator: TWITTER_HANDLE,
      title,
      description,
      images: [fullImageUrl],
    },
    // ASO & MO: Forces native app behavior when saved to iOS/Android home screen
    appleWebApp: {
      title: BRAND_NAME,
      statusBarStyle: "black-translucent",
      capable: true,
    },
  };
}

// ── 2. AEO, GEO, EEAT, & LOCAL SEO: JSON-LD SCHEMA FACTORY ─────────────────
/**
 * Generates exact Machine-Readable structured data for ChatGPT, Google, and Meta AI.
 */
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

  // 🏛️ EEAT & LOCAL SEO FOR VENUES
  if (props.type === "Venue") {
    return {
      ...baseSchema,
      "@type": "EventVenue",
      // Local SEO: Geo-targeting the exact city
      address: {
        "@type": "PostalAddress",
        addressLocality: props.city || "India",
        addressCountry: "IN",
      },
      // EEAT: Social Proof & Trust Signals mathematically injected
      ...(props.ratingValue && props.reviewCount ? {
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: props.ratingValue.toString(),
          reviewCount: props.reviewCount.toString(),
          bestRating: "5",
          worstRating: "1"
        }
      } : {}),
      priceRange: props.priceRange || "₹₹",
      brand: {
        "@type": "Brand",
        name: BRAND_NAME
      }
    };
  }

  // 📝 GEO (Generative Engine Optimization) FOR BLOGS
  if (props.type === "Article") {
    return {
      ...baseSchema,
      "@type": "Article",
      headline: props.title,
      author: {
        "@type": "Person",
        name: props.authorName || "Citiviser Experts",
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

  return baseSchema;
}

// ── 3. CRO & PROGRAMMATIC SEO: THE "SPIDERWEB" LINK GENERATOR ──────────────
/**
 * Generates perfect internal links with keyword-rich anchor text.
 * Passes maximum link juice across your domain.
 */
export function getSpiderwebLinks(city: string, category: string) {
  const safeCity = encodeURIComponent(city.toLowerCase());
  const safeCategory = encodeURIComponent(category.toLowerCase());
  
  return [
    { label: `Top AI-Verified ${category}s in ${city}`, href: `/venues?city=${safeCity}&category=${safeCategory}` },
    { label: `0% Commission Event Spaces in ${city}`, href: `/venues?city=${safeCity}` },
    { label: `View all Premium ${category}s`, href: `/venues?category=${safeCategory}` },
    { label: `Citiviser Trust & Safety Policy`, href: `/trust-safety` }, // EEAT Link
  ];
}

// ── 4. VEO (VOICE ENGINE OPTIMIZATION): ARIA LABEL GENERATOR ───────────────
/**
 * Generates mathematically perfect, descriptive aria-labels for Siri, Alexa, 
 * and Accessibility Screen Readers (which Google uses for Voice Search ranking).
 */
export function generateVoiceLabel(action: string, context: string, price?: number) {
  if (price) {
    return `${action} ${context} for ${price} rupees per day via secure UPI.`;
  }
  return `${action} ${context}.`;
}

// ── 5. GHO (GREEN HOSTING OPTIMIZATION): PAYLOAD COMPRESSOR ────────────────
/**
 * Strips all null, undefined, or empty strings from objects before sending 
 * them to the client to save bandwidth and reduce carbon emissions.
 */
export function compressPayload<T extends Record<string, any>>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([_, v]) => v != null && v !== "")
  ) as Partial<T>;
      }

