const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// ── 1. CORE ORGANIZATION (E-E-A-T & Brand Authority) ──
export const getOrganizationSchema = () => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Citiviser",
  "url": BASE_URL,
  "logo": `${BASE_URL}/logo.png`,
  "description": "India's premier AI-verified marketplace for zero-commission event venues, farmhouses, and banquets.",
  "sameAs": [
    "https://instagram.com/citiviser",
    "https://linkedin.com/company/citiviser"
  ],
  "contactPoint": {
    "@type": "ContactPoint",
    "contactType": "customer service",
    "availableLanguage": ["English", "Hindi"],
    "email": "support@citiviser.com"
  }
});

// ── 2. VENUE / ACCOMMODATION (For Search Pages & Individual Listings) ──
export const getVenueSchema = (venue: any) => ({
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
  "numberOfRooms": venue.capacity, // Mapped capacity for search engines
  "amenityFeature": venue.amenities?.map((amenity: string) => ({
    "@type": "LocationFeatureSpecification",
    "name": amenity,
    "value": true
  })),
  "offers": {
    "@type": "Offer",
    "priceCurrency": "INR",
    "price": venue.price,
    "availability": "https://schema.org/InStock",
    "seller": { "@type": "Organization", "name": "Citiviser AI Verified" }
  },
  ...(venue.rating > 0 && {
    "aggregateRating": {
      "@type": "AggregateRating",
      "ratingValue": venue.rating,
      "reviewCount": venue.bookingCount || 1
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
