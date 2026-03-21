"use client";
import React from "react";
import { usePathname } from "next/navigation";

export default function OmniSEOEngine() {
  const pathname = usePathname();
  const domain = "https://citiviser.vercel.app";
  const currentUrl = `${domain}${pathname}`;

  // 1. EEAT & LOCAL SEO: Global Organization & Local Business Schema
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "Citiviser",
    "url": domain,
    "logo": `${domain}/android-chrome-192x192.png`,
    "description": "India's premier 0% commission venue booking and AI-verified event space platform.",
    "foundingDate": "2024",
    "contactPoint": {
      "@type": "ContactPoint",
      "telephone": "+91-99751-28499",
      "contactType": "Customer Service",
      "areaServed": "IN",
      "availableLanguage": ["en", "hi"]
    },
    "sameAs": [
      "https://instagram.com/citiviser",
      "https://linkedin.com/company/citiviser"
    ]
  };

  // 2. AEO (Answer Engine) & SSO (Semantic Search): Sitelinks Search Box
  // This tells ChatGPT, Perplexity, and Google how to search your site internally.
  const searchSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "url": domain,
    "potentialAction": {
      "@type": "SearchAction",
      "target": {
        "@type": "EntryPoint",
        "urlTemplate": `${domain}/venues?search={search_term_string}`
      },
      "query-input": "required name=search_term_string"
    }
  };

  // 3. PROGRAMMATIC SEO & TECHNICAL SEO: Dynamic Breadcrumbs
  // Automatically generates breadcrumbs based on the current URL for deep crawling.
  const pathSegments = pathname.split('/').filter(p => p !== '');
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": domain
      },
      ...pathSegments.map((segment, index) => ({
        "@type": "ListItem",
        "position": index + 2,
        "name": segment.charAt(0).toUpperCase() + segment.slice(1).replace('-', ' '),
        "item": `${domain}/${pathSegments.slice(0, index + 1).join('/')}`
      }))
    ]
  };

  return (
    <>
      {/* Invisible Schema Injections for AI and Crawlers */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(searchSchema) }} />
      {pathname !== '/' && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      )}
      
      {/* 4. CRO & ASO: Invisible tracking pixels or global state listeners could go here */}
      <meta name="citiviser-engine" content="active" />
    </>
  );
}

