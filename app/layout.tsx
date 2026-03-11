import type { Metadata, Viewport }    from "next";
import Script                         from "next/script";
import "./globals.css";
import { Sora, Plus_Jakarta_Sans }    from "next/font/google";

// ── Providers & Global Components ──────────────────────────────────────────────
import { AuthProvider }               from "@/components/AuthProvider";
import Navbar                         from "@/components/Navbar";
import Footer                         from "@/components/Footer";
import GlobalErrorBoundary            from "@/components/GlobalErrorBoundary";
import { RealtimeToastProvider }      from "@/components/RealtimeToast";
import ConnectionBanner               from "@/components/ConnectionBanner";
import ErrorMonitorInit               from "@/components/ErrorMonitorInit";
import AIAssistant                    from "@/components/AIAssistant";

// ── Premium Performance & Tracking Tools ───────────────────────────────────────
import { Analytics }                  from "@vercel/analytics/react";
import { SpeedInsights }              from "@vercel/speed-insights/next";
import NextTopLoader                  from "nextjs-toploader";

// ── 1. FONT CONFIGURATION ──────────────────────────────────────────────────
const sora = Sora({
  subsets:  ["latin"],
  variable: "--font-sora",
  weight:   ["400", "600", "700", "800"],
  display:  "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets:  ["latin"],
  variable: "--font-jakarta",
  weight:   ["400", "500", "600", "700", "800"],
  display:  "swap",
});

// ── 2. VIEWPORT & PWA THEMING ──────────────────────────────────────────────
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1, // Prevents auto-zoom on mobile forms
  themeColor: "#0A4D92", // 🎯 Citiviser Brand Blue
  colorScheme: "light",
};

// ── 3. GLOBAL METADATA (SEO, GEO, Apple PWA, Twitter Cards) ────────────────
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app"),
  applicationName: "Citiviser",
  title: {
    default:  "Citiviser — Book Verified Venues & Stays Across India",
    template: "%s | Citiviser",
  },
  description: "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues across Tier 2 & 3 cities.",
  keywords:    ["venue booking india", "banquet hall", "farmhouse booking", "event venue", "wedding venue", "citiviser", "zero-fee booking"],
  authors:     [{ name: "Abhijeet Jain", url: "https://www.linkedin.com/in/citiviser" }, { name: "Citiviser" }],
  creator:     "Abhijeet Jain",
  publisher:   "Citiviser",
  
  alternates: {
    canonical: "/",
  },

  openGraph: {
    type:        "website",
    locale:      "en_IN",
    url:         "https://citiviser.vercel.app",
    siteName:    "Citiviser",
    title:       "Citiviser — Book Verified Venues & Stays Across India",
    description: "AI-verified event venues and stays across India.",
    images: [
      {
        url: "/logo.png",
        width: 1200, // Optimized for high-res social sharing
        height: 630,
        alt: "Citiviser Official Logo",
      }
    ],
  },
  
  twitter: { 
    card: "summary_large_image",
    site: "@AbhijeetJain108",
    creator: "@AbhijeetJain108",
    images: ["/logo.png"],
  },

  appleWebApp: {
    capable: true,
    title: "Citiviser",
    statusBarStyle: "black-translucent",
  },

  robots:  { index: true, follow: true, googleBot: { index: true, follow: true } },
  
  verification: {
    google: "TsT8Fpg_7TA86hgVgjGhhGNZ5nKajkG3deOupsS0XeE",
  },
};

// ── 4. E-E-A-T ENTITY GRAPH SCHEMA (JSON-LD) ───────────────────────────────
const globalSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://citiviser.vercel.app/#website",
      "url": "https://citiviser.vercel.app",
      "name": "Citiviser",
      "publisher": { "@id": "https://citiviser.vercel.app/#organization" }
    },
    {
      "@type": "Organization",
      "@id": "https://citiviser.vercel.app/#organization",
      "name": "Citiviser",
      "url": "https://citiviser.vercel.app",
      "logo": {
        "@type": "ImageObject",
        "url": "https://citiviser.vercel.app/logo.png",
        "width": 512,
        "height": 512
      },
      "foundingLocation": {
        "@type": "Place",
        "name": "New Delhi, NCR, India"
      },
      "founder": { "@id": "https://citiviser.vercel.app/#founder" },
      "sameAs": [
        "https://www.instagram.com/abhijeett_jain",
        "https://www.linkedin.com/in/citiviser",
        "https://x.com/AbhijeetJain108"
      ],
      "description": "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues across Tier 2 & 3 cities."
    },
    {
      "@type": "Person",
      "@id": "https://citiviser.vercel.app/#founder",
      "name": "Abhijeet Jain",
      "jobTitle": "Founder & CEO",
      "url": "https://www.linkedin.com/in/citiviser",
      "sameAs": [
        "https://www.instagram.com/abhijeett_jain",
        "https://x.com/AbhijeetJain108"
      ]
    }
  ]
};

// ── 5. MAIN ROOT LAYOUT ────────────────────────────────────────────────────
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        {/* NEW: DNS Prefetching for Firebase & Clarity to boost load times */}
        <link rel="preconnect" href="https://www.clarity.ms" />
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" />
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" />
      </head>
      
      {/* STRICT CITIVISER BRANDING: 
        bg-white (pure background) 
        text-[#0d2137] (Citiviser Navy for crisp readability) 
        antialiased (smooth font rendering) 
      */}
      <body className={`min-h-screen flex flex-col bg-white text-[#0d2137] font-sans antialiased ${sora.variable} ${jakarta.variable}`}>
        
        {children}

        {/* --- PWA Service Worker Registration --- */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(function(registration) {
                    console.log('ServiceWorker registration successful');
                  }, function(err) {
                    console.log('ServiceWorker registration failed: ', err);
                  });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
       
        {/* 🤖 GLOBAL SCHEMA INJECTION (Upgraded to Next.js native Script tag) */}
        <Script
          id="global-schema"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(globalSchema) }}
          strategy="beforeInteractive"
        />

        {/* 📈 MICROSOFT CLARITY TRACKING CODE */}
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i+"?ref=bwt";
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "vske42ooox");
          `}
        </Script>

        <GlobalErrorBoundary>
          <AuthProvider>
            <RealtimeToastProvider>
              
              {/* 🚀 NextTopLoader - STRICTLY Citiviser Orange */}
              <NextTopLoader 
                color="#F26B21" 
                initialPosition={0.08} 
                crawlSpeed={200} 
                height={3} 
                crawl={true} 
                showSpinner={false} 
                easing="ease" 
                speed={200} 
                shadow="0 0 10px #F26B21,0 0 5px #F26B21" 
                zIndex={1600} // Ensures it stays above all your modals
              />

              {/* Background Monitors */}
              <ConnectionBanner />
              <ErrorMonitorInit />

              {/* Core App Structure */}
              <Navbar />
              <main className="flex-1 w-full">{children}</main>
              <Footer />

              {/* AI & Tracking Layer */}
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
export const metadata = {
  manifest: '/manifest.webmanifest', // or '/manifest.json' depending on your config
  // ... other metadata
}

