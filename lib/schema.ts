import { getBaseUrl } from "@/lib/site";
import type { Venue } from "@/types";
const BASE_URL = getBaseUrl();

// ── 1. CORE ORGANIZATION (E-E-A-T & Brand Authority) ──
export const getOrganizationSchema = () => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Citiviser",
  "url": BASE_URL,
  "logo": `${BASE_URL}/logo.png`,
  "description": "A venue and stay discovery platform connecting guests with hosts in India.",
  "sameAs": [
    "https://instagram.com/citiviser",
    "https://linkedin.com/company/citiviser"
  ],
  "contactPoint": {
    "@type": "ContactPoint",
    "contactType": "customer service",
    "availableLanguage": ["English", "Hindi"],
    "email": "citiviser@gmail.com",
    "url": `${BASE_URL}/contact`
  }
});

// ── 2. VENUE / ACCOMMODATION (For Search Pages & Individual Listings) ──
export const getVenueSchema = (venue: Venue) => ({
  "@context": "https://schema.org",
  "@type": "Accommodation",
  "name": venue.propertyName,
  "description": venue.aiDescription || venue.description,
  "image": venue.coverImage || venue.images?.[0],
  "url": `${BASE_URL}/venues/${venue.slug || venue.id}`,
  "address": {
    "@type": "PostalAddress",
    "streetAddress": venue.location,
    "addressLocality": venue.city,
    "addressRegion": venue.state || "India",
    "addressCountry": "IN"
  },
  "amenityFeature": venue.amenities?.map((amenity: string) => ({
    "@type": "LocationFeatureSpecification",
    "name": amenity,
    "value": true
  })),
  "offers": {
    "@type": "Offer",
    "priceCurrency": "INR",
    "price": venue.price,
    "seller": { "@type": "Organization", "name": "Citiviser" }
  },
  ...((venue.rating ?? 0) > 0 && Number(venue.reviewCount ?? 0) > 0 && {
    "aggregateRating": {
      "@type": "AggregateRating",
      "ratingValue": venue.rating,
      "reviewCount": Number(venue.reviewCount)
    }
  })
});

// ── 3. BREADCRUMB LIST (For Deep VEO & Mobile UX) ──
export const getBreadcrumbSchema = (items: { name: string; url: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": items.map((item, index) => ({
    "@type": "ListItem",
    "position": index + 1,
    "name": item.name,
    "item": `${BASE_URL}${item.url}`
  }))
});
