import type { Metadata, Viewport }  from "next";
import "./globals.css";
import { AuthProvider }   from "@/components/AuthProvider";
import Navbar             from "@/components/Navbar";
import Footer             from "@/components/Footer";
import { SpeedInsights }  from "@vercel/speed-insights/next";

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
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen flex flex-col">
        <AuthProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </AuthProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}
