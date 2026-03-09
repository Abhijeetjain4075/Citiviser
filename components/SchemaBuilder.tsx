import React from 'react';

type SchemaType = 'home' | 'venues_directory' | 'venue_single' | 'about' | 'contact';

interface SchemaProps {
  type: SchemaType;
  data?: any; // Dynamic data for specific venues
}

export default function SchemaBuilder({ type, data }: SchemaProps) {
  const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://citiviser.vercel.app';
  let schemaData = {};

  switch (type) {
    case 'home':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "url": BASE_URL,
        "potentialAction": {
          "@type": "SearchAction",
          "target": {
            "@type": "EntryPoint",
            "urlTemplate": `${BASE_URL}/venues?q={search_term_string}`
          },
          "query-input": "required name=search_term_string"
        }
      };
      break;

    case 'venues_directory':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": "All Venues & Stays | Citiviser",
        "description": "Browse India's top verified banquet halls, farmhouses, and stays. Zero platform fees.",
        "url": `${BASE_URL}/venues`
      };
      break;

    case 'venue_single':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "EventVenue",
        "name": data?.name || "Citiviser Venue",
        "description": data?.description || "A verified venue on Citiviser.",
        "image": data?.image || `${BASE_URL}/logo.png`,
        "url": `${BASE_URL}/venues/${data?.slug}`,
        "address": {
          "@type": "PostalAddress",
          "addressLocality": data?.city || "New Delhi",
          "addressRegion": "NCR",
          "addressCountry": "IN"
        },
        "priceRange": data?.priceRange || "₹₹₹"
      };
      break;

    case 'about':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "AboutPage",
        "mainEntity": {
          "@type": "Organization",
          "name": "Citiviser",
          "founder": { "@type": "Person", "name": "Abhijeet Jain" }
        }
      };
      break;

    case 'contact':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "ContactPage",
        "url": `${BASE_URL}/contact`,
        "contactPoint": {
          "@type": "ContactPoint",
          "contactType": "customer support",
          "areaServed": "IN",
          "availableLanguage": ["English", "Hindi"]
        }
      };
      break;
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
    />
  );
}

