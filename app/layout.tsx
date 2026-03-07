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
  
  // ✅ GOOGLE SITE VERIFICATION (Updated with your current code)
  verification: {
    google: "TsT8Fpg_7TA86hgVgjGhhGNZ5nKajkG3deOupsS0XeE",
  },
};

// 🏛️ GLOBAL ORGANIZATION SCHEMA
const globalSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Citiviser",
  "url": "https://citiviser.vercel.app",
  // "logo": "https://citiviser.vercel.app/your-logo.png", 
  "description": "India's AI-governed marketplace for verified banquet halls, farmhouses, resorts, and event venues across Tier 2 & 3 cities.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className={`min-h-screen flex flex-col ${sora.variable} ${jakarta.variable}`}>
        
        {/* 🤖 THE GLOBAL SCHEMA: Injects into every page on the site */}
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
