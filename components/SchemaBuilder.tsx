import React from 'react';

// ── 1. DEFINING EVERY POSSIBLE PAGE TYPE ──────────────────────────────────
type SchemaType = 
  | 'home' 
  | 'venues_directory' 
  | 'venue_single' 
  | 'blog_directory' 
  | 'blog_single' 
  | 'about' 
  | 'contact'
  | 'host';

interface SchemaProps {
  type: SchemaType;
  // data is optional because static pages (like Contact) don't need dynamic data
  data?: Record<string, any>; 
}

export default function SchemaBuilder({ type, data }: SchemaProps) {
  const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://citiviser.vercel.app';
  let schemaData: any = null;

  switch (type) {
    // ── HOME PAGE (Search Box Schema) ─────────────────────────────────────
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

    // ── VENUES DIRECTORY (/venues) ────────────────────────────────────────
    case 'venues_directory':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": "All Verified Venues & Stays | Citiviser",
        "description": "Browse India's top verified banquet halls, farmhouses, and event stays with zero platform fees.",
        "url": `${BASE_URL}/venues`
      };
      break;

    // ── SINGLE VENUE PAGE (/venues/[slug]) ────────────────────────────────
    case 'venue_single':
      if (data) {
        schemaData = {
          "@context": "https://schema.org",
          "@type": "EventVenue",
          "name": data.name || "Citiviser Venue",
          "description": data.description || "A verified event space on Citiviser.",
          "image": data.image || `${BASE_URL}/logo.png`,
          "url": `${BASE_URL}/venues/${data.slug}`,
          "address": {
            "@type": "PostalAddress",
            "addressLocality": data.city || "New Delhi",
            "addressRegion": "NCR",
            "addressCountry": "IN"
          },
          "offers": {
            "@type": "Offer",
            "price": data.priceRange?.replace(/[^0-9.]/g, '') || "0", // Strips symbols for strict schema parsing
            "priceCurrency": "INR"
          }
        };
      }
      break;

    // ── BLOG DIRECTORY (/blog) ────────────────────────────────────────────
    case 'blog_directory':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "Blog",
        "name": "Citiviser Insights & Event Guides",
        "description": "Expert tips on booking venues, organizing events, and hosting properties in India.",
        "url": `${BASE_URL}/blog`,
        "publisher": {
          "@type": "Organization",
          "name": "Citiviser",
          "logo": {
            "@type": "ImageObject",
            "url": `${BASE_URL}/logo.png`
          }
        }
      };
      break;

    // ── SINGLE BLOG POST (/blog/[slug]) ───────────────────────────────────
    case 'blog_single':
      if (data) {
        schemaData = {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          "mainEntityOfPage": {
            "@type": "WebPage",
            "@id": `${BASE_URL}/blog/${data.slug}`
          },
          "headline": data.title || "Citiviser Guide",
          "description": data.description || "Event planning insights from Citiviser.",
          "image": data.image || `${BASE_URL}/logo.png`,
          "datePublished": data.publishedAt || new Date().toISOString(),
          "dateModified": data.updatedAt || data.publishedAt || new Date().toISOString(),
          "author": {
            "@type": "Person",
            "name": "Abhijeet Jain",
            "url": "https://www.linkedin.com/in/citiviser"
          },
          "publisher": {
            "@type": "Organization",
            "name": "Citiviser",
            "logo": {
              "@type": "ImageObject",
              "url": `${BASE_URL}/logo.png`
            }
          }
        };
      }
      break;

    // ── ABOUT PAGE (/about) ───────────────────────────────────────────────
    case 'about':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "AboutPage",
        "url": `${BASE_URL}/about`,
        "name": "About Citiviser",
        "description": "Learn about Citiviser's mission to decentralize and secure event venue bookings in India.",
        "mainEntity": {
          "@type": "Organization",
          "name": "Citiviser",
          "founder": { 
            "@type": "Person", 
            "name": "Abhijeet Jain",
            "jobTitle": "Founder & CEO"
          }
        }
      };
      break;

    // ── CONTACT PAGE (/contact) ───────────────────────────────────────────
    case 'contact':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "ContactPage",
        "url": `${BASE_URL}/contact`,
        "name": "Contact Citiviser Support",
        "description": "Get in touch with the Citiviser team for booking support or hosting inquiries.",
        "mainEntity": {
          "@type": "Organization",
          "contactPoint": {
            "@type": "ContactPoint",
            "contactType": "customer support",
            "areaServed": "IN",
            "availableLanguage": ["English", "Hindi"]
          }
        }
      };
      break;

    // ── HOST REGISTRATION PAGE (/host) ────────────────────────────────────
    case 'host':
      schemaData = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "url": `${BASE_URL}/host`,
        "name": "List Your Venue on Citiviser",
        "description": "Join India's fastest-growing venue marketplace. List your banquet hall or farmhouse for free and get direct UPI bookings.",
        "audience": {
          "@type": "Audience",
          "audienceType": "Property Owners, Venue Managers, Event Hosts"
        }
      };
      break;
  }

  // If no matching type is found, or if a dynamic page is missing data, return nothing
  if (!schemaData) return null;

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
    />
  );
            }
