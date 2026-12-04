import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Script from "next/script";
import "./globals.css";
import { Sora, Plus_Jakarta_Sans } from "next/font/google";

// 🌟 THE RANK ENGINE: We specifically import the Global Foundation tools here.
// Page-specific tools (like WebSub pings or Venue schemas) belong in pages/actions.
import { generateRankMetadata, generateGodLevelSchema, serializeJsonLd } from "@/lib/rankEngine"; 

// ── Providers & Global Components ──────────────────────────────────────────────
import { AuthProvider }          from "@/components/AuthProvider";
import Navbar                    from "@/components/Navbar";
import GlobalErrorBoundary       from "@/components/GlobalErrorBoundary";
import { RealtimeToastProvider } from "@/components/RealtimeToast";
import ConnectionBanner          from "@/components/ConnectionBanner";
import { SkipLink }              from "@/components/SkipLink";
import ErrorMonitorInit          from "@/components/ErrorMonitorInit";
import SiloRedirector            from "@/components/SiloRedirector";
import AIAssistant               from "@/components/AIAssistant";

// ── Premium Performance & Tracking Tools ───────────────────────────────────────
import { Analytics }     from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import NextTopLoader     from "nextjs-toploader";

// ── 1. GHO (Green Hosting) & VSO (Visual Search): Premium Typography ─────────
// Only the weights the design system actually uses. `font-display` headings are
// 700/800 and body text is 400/600/700/800, so the extra Sora 400/600 and
// Jakarta 500 faces were two fonts every visitor downloaded and never saw.
// Only the body face is preloaded: blocking a request on a display face that is
// always used after first paint is a worse trade than a swapped headline.
const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  weight: ["700", "800"],
  display: "swap",
  preload: false,
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "600", "700", "800"],
  display: "swap",
  preload: true,
});

// ── 2. MO (Mobile) & ASO (App Store): Viewport & PWA Theming ─────────────────
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5, // WCAG AAA requirement: Must allow users to zoom up to 500%
  viewportFit: "cover", // let content extend under notches/dynamic island; safe-area padding applied in CSS
  themeColor: "#0A4D92",
  colorScheme: "light",
};

// ── 3. TECHNICAL SEO: Global Metadata Matrix ─────────────────────────────────
// All verification, canonicals, and OpenGraph logic is handled securely inside rankEngine
export const metadata: Metadata = {
  ...generateRankMetadata({
    title: "Citiviser | Venues & Stays — Request a Host Quote",
    description: "Discover published event venue and stay listings, request host quotes, and coordinate booking details directly. Availability depends on live listings; Citiviser does not process guest payments.",
    urlPath: "",
    type: "website",
    keywords: ["venue booking india", "banquet hall", "farmhouse booking", "wedding venues Delhi NCR", "event venues India", "zero commission venue"],
  }),
  // Keep the standard manifest explicitly discoverable by browsers and crawlers.
  manifest: "/manifest.webmanifest",
};

// ── 4. MAIN ROOT LAYOUT ──────────────────────────────────────────────────────
export default function RootLayout({ children }: { children: React.ReactNode }) {
  // No hardcoded fallback: session recording must never run on a deployment
  // whose owner did not explicitly configure it (and there is no consent UI).
  const clarityId = process.env.NEXT_PUBLIC_CLARITY_ID;
  // 🌟 AEO & SSO: Deep Semantic JSON-LD SCHEMA generated Server-Side
  // This replaces the removed OmniSEOEngine.tsx (layout owns global schema).
  const organizationSchema = generateGodLevelSchema("organization");
  const websiteSchema      = generateGodLevelSchema("website");

  return (
    // HTML 'lang' strictly requires hyphens (en-IN) for WCAG/Google compliance
    // OpenGraph requires underscores (en_IN), which is automatically handled in rankEngine.ts
    <html lang="en-IN" dir="ltr" className="scroll-smooth">
      <head>
        {/* Feed autodiscovery for browsers, feed readers, and compatible integrations. */}
        <link rel="alternate" type="application/rss+xml" title="Citiviser RSS Feed" href="/feed.xml" />
        <link rel="alternate" type="application/atom+xml" title="Citiviser Atom Feed" href="/atom.xml" />

        {/* DNS-Prefetch/preconnect: only origins the app actually talks to.
            (Firebase Auth/Firestore origins removed — that architecture is gone;
            Firebase Storage is kept for legacy image rows still in the DB.) */}
        <link rel="dns-prefetch" href="https://www.clarity.ms" />
        <link rel="dns-prefetch" href="https://firebasestorage.googleapis.com" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />

        <link rel="preconnect" href="https://www.clarity.ms" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        
        {/* 🌟 INVISIBLE KNOWLEDGE GRAPH INJECTION */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteSchema) }}
        />
      </head>
      
      <body className={`min-h-screen flex flex-col bg-canvas text-navy font-sans antialiased selection:bg-ember selection:text-white ${sora.variable} ${jakarta.variable}`}>

        {/* ACCESSIBILITY (WCAG 2.4.1): hidden keyboard skip-link */}
        <SkipLink />

        {/* PERFORMANCE SECURED: lazyOnload prevents tracking scripts from blocking the main thread */}
        {clarityId ? <Script id="microsoft-clarity" strategy="lazyOnload">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i+"?ref=bwt";
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "${clarityId}");
          `}
        </Script> : null}

        <Script id="pwa-register" strategy="afterInteractive">
          {`
            if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
              var registerCitiviserWorker = function() {
                navigator.serviceWorker.register('/sw.js').catch(function(err) {
                  console.error('PWA registration failed:', err);
                });
              };
              if (document.readyState === 'complete') registerCitiviserWorker();
              else window.addEventListener('load', registerCitiviserWorker, { once: true });
            }
          `}
        </Script>

        <GlobalErrorBoundary>
          <AuthProvider>
            <RealtimeToastProvider>
              
              <NextTopLoader 
                color="#c2410c" 
                showSpinner={false} 
                shadow="0 0 10px #c2410c"
              />

              <ConnectionBanner />
              <ErrorMonitorInit />
              {/* FIX (found investigating the login white-screen report): this
                  component existed, well-designed, with real host/admin-vs-
                  guest access-control logic, but was never actually mounted
                  anywhere in the app -- confirmed via a repo-wide grep. It
                  ran nowhere. Mounted here as a defense-in-depth layer
                  alongside each page's own auth checks, not a replacement
                  for them. */}
              <Suspense fallback={null}>
                <SiloRedirector />
              </Suspense>

              <Navbar />
              
              {/* ACCESSIBILITY SECURED: id="main" allows screen readers to skip navigation */}
              <main id="main" className="flex-1 w-full">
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
