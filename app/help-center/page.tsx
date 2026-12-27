import { Metadata } from "next";
import HelpCenterClient from "./HelpCenterClient";
import { serializeJsonLd } from "@/lib/rankEngine";

// 1. TECHNICAL SEO & PROGRAMMATIC SEO
const HELP_URL_PATH = "/help-center";

export const metadata: Metadata = {
  title: "Help Center | Citiviser Venue & Stay Booking",
  description: "Get help with Citiviser listings, host quotes, direct UPI booking, cancellations, and support.",
  keywords: "Citiviser help, venue booking support, host quote, UPI booking support, cancellations",
  alternates: { canonical: HELP_URL_PATH },
  openGraph: {
    title: "Citiviser Support & Help Center",
    description: "Support for listings, host quotes, direct payments, and venue booking.",
    url: HELP_URL_PATH,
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
        "url": "https://citiviser.vercel.app",
        "logo": "https://citiviser.vercel.app/logo.png",
        "contactPoint": {
          "@type": "ContactPoint",
          "email": "citiviser@gmail.com",
          "contactType": "customer service",
          "areaServed": "IN",
          "url": "https://citiviser.vercel.app/contact",
          "availableLanguage": ["en"]
        }
      },
      {
        "@type": "FAQPage",
        "mainEntity": [
          {
            "@type": "Question",
            "name": "How do bookings and direct UPI payments work?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Guests submit a date inquiry and receive a host quote. If they accept, they pay the host directly through UPI and submit the UTR. A UTR is a guest claim, not proof of payment. The host checks their own bank statement and confirms the booking; only then does the app show payment as confirmed by the host. Citiviser does not process, hold, send or verify the money, and never labels a booking refunded."
            }
          },
          {
            "@type": "Question",
            "name": "Does publication mean a venue is physically verified?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "No. Publication and AI-assisted copy review are not proof of property existence, ownership, identity, current photos, amenities, or availability. Confirm details directly with the host before paying."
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
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      
      {/* 4. SEMANTIC HTML: Proper landmark tags for screen readers */}
      <main className="bg-slate-50 min-h-screen">
        <HelpCenterClient />
      </main>
    </>
  );
}

