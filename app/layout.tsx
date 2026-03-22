import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { Sora, Plus_Jakarta_Sans } from "next/font/google";
import { generateRankMetadata } from "@/lib/rankEngine"; // 🌟 The Rank Engine Import

// ── Providers & Global Components ──────────────────────────────────────────────
import { AuthProvider } from "@/components/AuthProvider";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import GlobalErrorBoundary from "@/components/GlobalErrorBoundary";
import { RealtimeToastProvider } from "@/components/RealtimeToast";
import ConnectionBanner from "@/components/ConnectionBanner";
import ErrorMonitorInit from "@/components/ErrorMonitorInit";
import AIAssistant from "@/components/AIAssistant";
import OmniSEOEngine from "@/components/OmniSEOEngine"; // 🌟 The Dynamic Context Engine

// ── Premium Performance & Tracking Tools ───────────────────────────────────────
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import NextTopLoader from "nextjs-toploader";

// ── 1. GHO (Green Hosting) & VSO (Visual Search): Premium Typography ─────────
// Using 'swap' ensures text remains visible during webfont load, reducing Cumulative Layout Shift (CLS).
const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  weight: ["400", "600", "700", "800"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

// ── 2. MO (Mobile) & ASO (App Store): Viewport & PWA Theming ─────────────────
// userScalable: false prevents double-tap zoom, forcing the web app to feel exactly like a native iOS/Android App.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0A4D92",
  colorScheme: "light",
};

// ── 3. TECHNICAL SEO, VEO, GEO & Local SEO: Global Metadata Matrix ───────────
// Generate the core matrix from rankEngine, then spread it into the Next.js root config
const baseRankMeta = generateRankMetadata({
  title: "Citiviser — Book Verified Venues & Stays Across India",
  description: "India's first AI-governed marketplace for verified banquet halls, farmhouses, and resorts. 0% Commission, 20% Advance, 100% Verified.",
  urlPath: "",
  keywords: ["venue booking india", "banquet hall", "farmhouse booking", "wedding venues Delhi NCR", "Citiviser AI", "verified stays"],
});

export const metadata: Metadata = {
  ...baseRankMeta, // 🌟 Spreading the generated base engine
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.com"),
  applicationName: "Citiviser",
  manifest: "/manifest.json",
  title: {
    default: "Citiviser — Book Verified Venues & Stays Across India",
    template: "%s | Citiviser", // Programmatic SEO: Automatically appends to child pages
  },
  description: "India's first AI-governed marketplace for verified banquet halls, farmhouses, and resorts. 0% Commission, 20% Advance, 100% Verified.",
  keywords: ["venue booking india", "banquet hall", "farmhouse booking", "wedding venues Delhi NCR", "Citiviser AI", "verified stays"],
  authors: [{ name: "Abhijeet Jain", url: "https://www.linkedin.com/in/citiviser" }],
  creator: "Abhijeet Jain",
  publisher: "Citiviser",
  
  // VEO (Voice Engine Optimization): Prevents Safari/Voice bots from turning random numbers into phone links
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },

  alternates: { canonical: "/" },

  // VSO (Visual Search Optimization): OpenGraph & Twitter Cards for iMessage, WhatsApp, LinkedIn
  openGraph: {
    ...baseRankMeta.openGraph,
    type: "website",
    locale: "en_IN",
    url: "https://citiviser.vercel.com",
    siteName: "Citiviser",
    title: "Citiviser — AI-Verified Event Venues & Stays",
    description: "Book venues with confidence. AI-verified listings across India.",
    images: [{ url: "/logo.png", width: 1200, height: 630, alt: "Citiviser Branding" }],
  },
  twitter: {
    ...baseRankMeta.twitter,
    card: "summary_large_image",
    site: "@AbhijeetJain108",
    creator: "@AbhijeetJain108",
    images: ["/logo.png"],
  },

  // ASO (App Store Optimization): iOS specific capability mapping
  appleWebApp: {
    ...baseRankMeta.appleWebApp,
    capable: true,
    title: "Citiviser",
    statusBarStyle: "black-translucent",
  },

  // Technical SEO & Verification
  robots: { 
    index: true, 
    follow: true, 
    googleBot: { 
      index: true, 
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    } 
  },
  verification: { google: "TsT8Fpg_7TA86hgVgjGhhGNZ5nKajkG3deOupsS0XeE" },

  // GEO & Local SEO: Ties your digital entity to exact coordinates in New Delhi
  other: {
    "geo.region": "IN-DL",
    "geo.placename": "New Delhi",
    "geo.position": "28.6139;77.2090",
    "ICBM": "28.6139, 77.2090",
  },
};

// ── 4. E-E-A-T & SSO (Semantic Search Optimization): JSON-LD SCHEMA ──────────
const globalSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://citiviser.vercel.com/#website",
      "url": "https://citiviser.vercel.com",
      "name": "Citiviser",
      "publisher": { "@id": "https://citiviser.vercel.com/#organization" },
      // SSO: Enables Google to place a Citiviser search bar directly on the Google Results Page!
      "potentialAction": {
        "@type": "SearchAction",
        "target": {
          "@type": "EntryPoint",
          "urlTemplate": "https://citiviser.vercel.com/venues?search={search_term_string}"
        },
        "query-input": "required name=search_term_string"
      }
    },
    {
      "@type": "Organization",
      "@id": "https://citiviser.vercel.com/#organization",
      "name": "Citiviser",
      "url": "https://citiviser.vercel.com",
      "logo": "https://citiviser.vercel.com/logo.png",
      "contactPoint": {
        "@type": "ContactPoint",
        "email": "citiviser@gmail.com",
        "contactType": "customer support"
      },
      "sameAs": [
        "https://www.instagram.com/abhijeett_jain",
        "https://www.linkedin.com/in/citiviser",
        "https://x.com/AbhijeetJain108"
      ]
    },
    {
      "@type": "Person",
      "@id": "https://citiviser.vercel.com/#founder",
      "name": "Abhijeet Jain",
      "jobTitle": "Founder",
      "sameAs": ["https://x.com/AbhijeetJain108"]
    }
  ]
};

// ── 5. MAIN ROOT LAYOUT (The Omni-Matrix) ──────────────────────────────────
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Local SEO & VEO: "en-IN" tells Voice Assistants to use Indian English pronunciation
    // CRO: scroll-smooth ensures buttery navigation when clicking anchor links
    <html lang="en-IN" className="scroll-smooth">
      <head>
        {/* GHO (Green Hosting): Preconnecting to heavy external domains saves TTFB (Time To First Byte) */}
        <link rel="preconnect" href="https://www.clarity.ms" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
      </head>
      
      {/* CRO & VSO: Custom selection colors (selection:bg) make highlighting text feel premium */}
      <body className={`min-h-screen flex flex-col bg-white text-[#0d2137] font-sans antialiased selection:bg-[#F26B21] selection:text-white ${sora.variable} ${jakarta.variable}`}>
        
        {/* 🤖 AEO & SEO: Static JSON-LD SCHEMA */}
        <Script
          id="global-schema"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(globalSchema) }}
          strategy="beforeInteractive"
        />

        {/* 📈 MICROSOFT CLARITY: BEHAVIORAL TRACKING */}
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i+"?ref=bwt";
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "vske42ooox");
          `}
        </Script>

        {/* 🚀 ASO: PWA SERVICE WORKER */}
        <Script id="pwa-register" strategy="lazyOnload">
          {`
            if ('serviceWorker' in navigator) {
              window.addEventListener('load', function() {
                navigator.serviceWorker.register('/sw.js').then(function(reg) {
                  console.log('Citiviser PWA Registered');
                }).catch(function(err) {
                  console.log('PWA Registration Error:', err);
                });
              });
            }
          `}
        </Script>

        {/* ── THE GOD-LEVEL DYNAMIC ENGINE ── */}
        <OmniSEOEngine />

        {/* ── APP PROVIDERS & STRUCTURE ── */}
        <GlobalErrorBoundary>
          <AuthProvider>
            <RealtimeToastProvider>
              
              <NextTopLoader 
                color="#F26B21" 
                showSpinner={false} 
                shadow="0 0 10px #F26B21"
              />

              <ConnectionBanner />
              <ErrorMonitorInit />

              <Navbar />
              <main className="flex-1 w-full">{children}</main>
              <Footer />

              {/* ── FLOATING LAYERS ── */}
              <AIAssistant />
              <Analytics />
              <SpeedInsights />

            </RealtimeToastProvider>
          </AuthProvider>
        </GlobalErrorBoundary>
      </body>
    </html>
  );
             }
          
