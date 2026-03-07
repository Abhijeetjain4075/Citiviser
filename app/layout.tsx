import type { Metadata, Viewport }  from "next";
import "./globals.css";
import { Sora, Plus_Jakarta_Sans } from "next/font/google";
import { AuthProvider }      from "@/components/AuthProvider";
import Navbar                 from "@/components/Navbar";
import Footer                 from "@/components/Footer";
import GlobalErrorBoundary    from "@/components/GlobalErrorBoundary";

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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d2137",
};

export const metadata: Metadata = {
  title: {
    default:  "Citiviser — Book Verified Venues & Stays Across India",
    template: "%s | Citiviser",
  },
  description: "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues across Tier 2 & 3 cities.",
  keywords:    ["venue booking india", "banquet hall", "farmhouse booking", "event venue", "wedding venue", "citiviser"],
  authors:     [{ name: "Citiviser" }],
  metadataBase: new URL("https://citiviser.vercel.app"),
  openGraph: {
    type:        "website",
    locale:      "en_IN",
    url:         "https://citiviser.vercel.app",
    siteName:    "Citiviser",
    title:       "Citiviser — Book Verified Venues & Stays Across India",
    description: "AI-verified event venues and stays across India.",
  },
  twitter: { card: "summary_large_image" },
  robots:  { index: true, follow: true },
  
  // 👇 GOOGLE SITE VERIFICATION ADDED HERE 👇
  verification: {
    google: "4J1IhKHPPOnLCACn4f7X3SXd43Zzy7AIgxXT8WPdOEw",
  },
};

// 👇 1. GLOBAL ORGANIZATION SCHEMA CREATED HERE 👇
const globalSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Citiviser",
  "url": "https://citiviser.vercel.app",
  "description": "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues across Tier 2 & 3 cities.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className={`min-h-screen flex flex-col ${sora.variable} ${jakarta.variable}`}>
        
        {/* 👇 2. GLOBAL SCHEMA SCRIPT INJECTED HERE 👇 */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(globalSchema) }}
        />

        <GlobalErrorBoundary>
          <AuthProvider>
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
          </AuthProvider>
        </GlobalErrorBoundary>
      </body>
    </html>
  );
}
