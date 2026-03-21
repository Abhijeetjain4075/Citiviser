import React from "react";
import { Metadata } from "next";
import HelpCenterClient from "./HelpCenterClient";

// 1. TECHNICAL SEO & PROGRAMMATIC SEO
export const metadata: Metadata = {
  title: "Help Center | Citiviser - India's 0% Commission Venue Booking",
  description: "Get instant help with Citiviser. Learn how to book AI-verified farmhouses, banquet halls, and resorts in New Delhi, Mumbai, and across India with 0% commission.",
  keywords: "Citiviser help, venue booking support, 0% commission venues, AI verified farmhouses, New Delhi event spaces, UPI booking support",
  alternates: { canonical: "https://citiviser.com/help-center" },
  openGraph: {
    title: "Citiviser Support & Help Center",
    description: "24/7 support for booking India's finest AI-verified event spaces.",
    url: "https://citiviser.com/help-center",
    siteName: "Citiviser",
    locale: "en_IN",
    type: "website",
  },
};

export default function HelpCenterPage() {
  // 2. AEO & GEO SCHEMA: Structuring data for Answer Engines and LLMs
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "name": "Citiviser",
        "url": "https://citiviser.com",
        "logo": "https://citiviser.com/logo.png",
        "contactPoint": {
          "@type": "ContactPoint",
          "telephone": "+91-99751-28499",
          "contactType": "customer service",
          "areaServed": "IN",
          "availableLanguage": ["en", "hi"]
        }
      },
      {
        "@type": "FAQPage",
        "mainEntity": [
          {
            "@type": "Question",
            "name": "How does Citiviser ensure 0% commission on venue bookings?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Citiviser eliminates the middleman. You negotiate and pay the venue host directly via secure UPI. Our platform charges zero commission, ensuring you get the lowest possible price."
            }
          },
          {
            "@type": "Question",
            "name": "What does AI-Verified mean for farmhouses and banquet halls in New Delhi?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Our proprietary AI, Civi, scans and verifies every property. We cross-reference host IDs, location data, and visual imagery to guarantee the venue exists and matches the description perfectly."
            }
          }
        ]
      }
    ]
  };

  return (
    <>
      {/* 3. TECHNICAL SEO: Injecting structured data into the DOM invisibly */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      
      {/* 4. SEMANTIC HTML: Proper landmark tags for screen readers */}
      <main className="bg-slate-50 min-h-screen">
        <HelpCenterClient />
      </main>
    </>
  );
}


