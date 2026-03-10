import type { Metadata, Viewport }    from "next";
import "./globals.css";
import { Sora, Plus_Jakarta_Sans }    from "next/font/google";
import { AuthProvider }               from "@/components/AuthProvider";
import Navbar                         from "@/components/Navbar";
import Footer                         from "@/components/Footer";
import GlobalErrorBoundary            from "@/components/GlobalErrorBoundary";
import { RealtimeToastProvider }      from "@/components/RealtimeToast";
import ConnectionBanner               from "@/components/ConnectionBanner";
import ErrorMonitorInit               from "@/components/ErrorMonitorInit";
import Script                         from "next/script";

// ── 1. FONT CONFIGURATION ──────────────────────────────────────────────────
// Both fonts are loaded via next/font — NOT via @import in globals.css.
// CSS variables are applied to <body> below.
const sora = Sora({
  subsets:  ["latin"],
  variable: "--font-sora",
  weight:   ["400", "600", "700", "800", "900"],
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
  width:      "device-width",
  initialScale: 1,
  themeColor: "#0A4D92", // 🎯 Updated to Citiviser Brand Blue
};

// ── 3. GLOBAL METADATA (SEO, GEO, Apple PWA, Twitter Cards) ────────────────
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app"),
  title: {
    default:  "Citiviser — Book Verified Venues & Stays Across India",
    template: "%s | Citiviser",
  },
  description: "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues across Tier 2 & 3 cities.",
  keywords:    ["venue booking india", "banquet hall", "farmhouse booking", "event venue", "wedding venue", "citiviser", "zero-fee booking"],
  authors:     [{ name: "Abhijeet Jain", url: "https://www.linkedin.com/in/citiviser" }, { name: "Citiviser" }],
  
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
        width: 800,
        height: 800,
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

  robots:  { index: true, follow: true },
  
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
        {/* 🤖 THE GLOBAL SCHEMA INJECTION */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(globalSchema) }}
        />
      </head>
      <body className={`min-h-screen flex flex-col ${sora.variable} ${jakarta.variable}`}>
        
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

        {/*
          Provider hierarchy:
            GlobalErrorBoundary  — catches React render errors
              AuthProvider       — Firebase auth context
                RealtimeToastProvider — toast queue + real-time notification watcher
                  ConnectionBanner    — offline/reconnecting top banner (client)
                  ErrorMonitorInit    — installs window.onerror handlers
                  Navbar
                  <main>
                  Footer
        */}
        <GlobalErrorBoundary>
          <AuthProvider>
            <RealtimeToastProvider>
              {/* Offline banner — fixed to top, z-300 */}
              <ConnectionBanner />

              {/* Error monitor — side-effect only, renders nothing */}
              <ErrorMonitorInit />

              <Navbar />
              <main className="flex-1">{children}</main>
              <Footer />
            </RealtimeToastProvider>
          </AuthProvider>
        </GlobalErrorBoundary>
      </body>
    </html>
  );
}
