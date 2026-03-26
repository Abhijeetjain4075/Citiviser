import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { Sora, Plus_Jakarta_Sans } from "next/font/google";
import { generateRankMetadata } from "@/lib/rankEngine"; 

// ── Providers & Global Components ──────────────────────────────────────────────
import { AuthProvider } from "@/components/AuthProvider";
import Navbar from "@/components/Navbar";
import GlobalErrorBoundary from "@/components/GlobalErrorBoundary";
import { RealtimeToastProvider } from "@/components/RealtimeToast";
import ConnectionBanner from "@/components/ConnectionBanner";
import ErrorMonitorInit from "@/components/ErrorMonitorInit";
import AIAssistant from "@/components/AIAssistant";
import OmniSEOEngine from "@/components/OmniSEOEngine"; 

// ── Premium Performance & Tracking Tools ───────────────────────────────────────
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import NextTopLoader from "nextjs-toploader";

// ── 1. GHO (Green Hosting) & VSO (Visual Search): Premium Typography ─────────
const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  weight: ["400", "600", "700", "800"],
  display: "swap",
  preload: true, // Forces immediate download of the critical font subset
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  preload: true,
});

// ── 2. MO (Mobile) & ASO (App Store): Viewport & PWA Theming ─────────────────
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5, // WCAG AAA requirement: Must allow users to zoom up to 500%
  themeColor: "#0A4D92",
  colorScheme: "light",
};

// ── 3. TECHNICAL SEO, VEO, GEO & Local SEO: Global Metadata Matrix ───────────
const SITE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

const baseRankMeta = generateRankMetadata({
  title: "Citiviser — Book Verified Venues & Stays Across India",
  description: "India's first AI-governed marketplace for verified banquet halls, farmhouses, and resorts. 0% Commission, 20% Advance, 100% Verified.",
  urlPath: "",
  keywords: ["venue booking india", "banquet hall", "farmhouse booking", "wedding venues Delhi NCR", "Citiviser AI", "verified stays"],
});

export const metadata: Metadata = {
  ...baseRankMeta, 
  
  metadataBase: new URL(SITE_URL),
  applicationName: "Citiviser",
  manifest: "/manifest.json",
  title: {
    default: "Citiviser — Book Verified Venues & Stays Across India",
    template: "%s | Citiviser", 
  },
  
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },

  alternates: { 
    canonical: "/",
    languages: {
      "en-IN": "/",
    }
  },

  robots: { 
    index: true, 
    follow: true, 
    nocache: false, // Allows Google to cache the page for faster SERP delivery
    googleBot: { 
      index: true, 
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    } 
  },
  verification: { google: "TsT8Fpg_7TA86hgVgjGhhGNZ5nKajkG3deOupsS0XeE" },

  other: {
    "geo.region": "IN-DL",
    "geo.placename": "New Delhi",
    "geo.position": "28.6139;77.2090",
    "ICBM": "28.6139, 77.2090",
  },
};

// ── 4. E-E-A-T & SSO: Deep Semantic JSON-LD SCHEMA ───────────────────────────
const globalSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      "url": SITE_URL,
      "name": "Citiviser",
      "inLanguage": "en-IN",
      "publisher": { "@id": `${SITE_URL}/#organization` },
      "potentialAction": {
        "@type": "SearchAction",
        "target": {
          "@type": "EntryPoint",
          "urlTemplate": `${SITE_URL}/venues?search={search_term_string}`
        },
        "query-input": "required name=search_term_string"
      }
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      "name": "Citiviser",
      "url": SITE_URL,
      "logo": {
        "@type": "ImageObject",
        "url": `${SITE_URL}/logo.png`,
        "width": 512,
        "height": 512
      },
      "contactPoint": {
        "@type": "ContactPoint",
        "email": "citiviser@gmail.com",
        "contactType": "customer support",
        "availableLanguage": ["English", "Hindi"]
      },
      "sameAs": [
        "https://www.instagram.com/abhijeett_jain",
        "https://www.linkedin.com/in/citiviser",
        "https://x.com/AbhijeetJain108"
      ]
    },
    {
      "@type": "Person",
      "@id": `${SITE_URL}/#founder`,
      "name": "Abhijeet Jain",
      "jobTitle": "Founder",
      "url": "https://x.com/AbhijeetJain108",
      "sameAs": ["https://x.com/AbhijeetJain108"]
    }
  ]
};

// ── 5. MAIN ROOT LAYOUT ──────────────────────────────────────────────────────
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // dir="ltr" is a strict WCAG requirement for screen readers
    <html lang="en-IN" dir="ltr" className="scroll-smooth">
      <head>
        {/* DNS-Prefetch acts as a hyper-fast fallback for older browsers */}
        <link rel="dns-prefetch" href="https://www.clarity.ms" />
        <link rel="dns-prefetch" href="https://firebasestorage.googleapis.com" />
        <link rel="dns-prefetch" href="https://identitytoolkit.googleapis.com" />
        
        <link rel="preconnect" href="https://www.clarity.ms" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
        
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(globalSchema) }}
        />
      </head>
      
      <body className={`min-h-screen flex flex-col bg-white text-[#0d2137] font-sans antialiased selection:bg-[#F26B21] selection:text-white ${sora.variable} ${jakarta.variable}`}>

        {/* PERFORMANCE SECURED: lazyOnload prevents this script from blocking the main thread */}
        <Script id="microsoft-clarity" strategy="lazyOnload">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i+"?ref=bwt";
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "vske42ooox");
          `}
        </Script>

        <Script id="pwa-register" strategy="lazyOnload">
          {`
            if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
              window.addEventListener('load', function() {
                navigator.serviceWorker.register('/sw.js').catch(function(err) {
                  console.log('PWA Registration Error:', err);
                });
              });
            }
          `}
        </Script>

        <OmniSEOEngine />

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
              
              {/* ACCESSIBILITY SECURED: id="main-content" allows screen readers to skip navigation */}
              <main id="main-content" className="flex-1 w-full">
                {children}
              </main>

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
