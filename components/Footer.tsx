"use client";

import { useState, useEffect } from "react";
import Link  from "next/link";
import Image from "next/image";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import * as RankEngine from "@/lib/rankEngine";
import { VENUE_CATEGORIES, INDIAN_CITIES } from "@/lib/utils";

export default function Footer() {
  const { user } = useAuth();
  const [role, setRole] = useState<"guest" | "host" | null>(null);

  // 🌟 STRICT SILO AWARENESS: Fetch role to hide backdoor links
  useEffect(() => {
    if (!user) {
      setRole(null);
      return;
    }
    let isMounted = true;
    const fetchRole = async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists() && isMounted) {
          setRole(snap.data().role || "guest");
        }
      } catch (err) {
        console.error("Footer Role Sync Error", err);
      }
    };
    fetchRole();
    return () => { isMounted = false; };
  }, [user]);

  // DYNAMIC SEO SPIDERWEB ENGINE
  const spiderLinks = INDIAN_CITIES.slice(0, 8).flatMap((city, idx) => {
    const category = VENUE_CATEGORIES[idx % VENUE_CATEGORIES.length];
    return RankEngine.getSpiderwebLinks(city, category);
  });

  // DYNAMIC EXPLORE ROUTING
  const exploreLinks = [
    { label: "Browse All Venues", href: "/venues" },
    ...VENUE_CATEGORIES.slice(0, 4).map(category => ({
      label: `${category}s`, 
      href: `/venues?category=${encodeURIComponent(category)}`
    })),
    { label: "Event Blog", href: "/blog" }
  ];

  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#0b1120] text-white mt-20 pb-24 md:pb-8 border-t border-white/5" role="contentinfo">
      <div className="max-w-7xl mx-auto px-6 py-12 md:py-16">

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-8 gap-y-12 mb-12">
          
          <div className="col-span-2 xl:col-span-2">
            <div className="flex items-center gap-3 mb-5">
              <Image src="/logo.png" alt="Citiviser Logo" width={40} height={40} className="w-10 h-10 rounded-xl shadow-lg border border-white/10 object-cover" />
              <span className="font-display font-black text-xl tracking-wide text-white">CITIVISER</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mb-5">
              India&apos;s first AI-governed marketplace for verified event venues in Tier-2 and Tier-3 cities. Zero commission. UPI-native. Instant booking.
            </p>
            <a href="mailto:citiviser@gmail.com" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-ember transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              citiviser@gmail.com
            </a>
          </div>

          {/* 🌟 GUEST SILO: Hide Explore from Hosts */}
          {role !== "host" && (
            <nav className="col-span-1" aria-label="Footer Explore Navigation">
              <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Explore</h4>
              <ul className="space-y-3">
                {exploreLinks.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-slate-400 hover:text-[#0A4D92] transition-colors">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* 🌟 HOST SILO: Hide Host Links from Guests */}
          {role !== "guest" && (
            <nav className="col-span-1" aria-label="Footer Host Navigation">
              <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Partners</h4>
              <ul className="space-y-3">
                {[
                  ["List Your Venue",   "/host"],
                  ["Host Dashboard",    "/host/listings"],
                  ["Track Bookings",    "/host/bookings"],
                ].map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="text-sm text-slate-400 hover:text-[#0A4D92] transition-colors">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <nav className="col-span-1" aria-label="Footer Company Navigation">
            <h4 className="font-bold text-sm text-white mb-5 uppercase tracking-wider">Company</h4>
            <ul className="space-y-3">
              {[
                ["About Us",     "/about"],
                ["Contact",      "/contact"],
                ["Help Center",  "/help-center"],
                ["Privacy",      "/privacy"],
                ["Terms",        "/terms"],
              ].map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-slate-400 hover:text-[#0A4D92] transition-colors">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {spiderLinks.length > 0 && (
          <div className="border-t border-white/5 pt-8 mb-8">
            <p className="text-[11px] font-bold text-slate-600 uppercase tracking-widest mb-4">Popular Searches</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {spiderLinks.slice(0, 20).map(link => (
                <Link key={link.href} href={link.href} className="text-[11px] text-slate-600 hover:text-slate-400 transition-colors">
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-white/5 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs text-slate-600 text-center md:text-left">
            © {currentYear} Citiviser. Built in Bharat, for Bharat. All rights reserved.
          </p>
          <div className="flex flex-wrap justify-center items-center gap-4 text-xs text-slate-600">
            <span>Zero Commission Platform</span>
            <span>·</span>
            <span>UPI-Native Payments</span>
            <span>·</span>
            <span>AI Verified Venues</span>
          </div>
        </div>
      </div>
    </footer>
  );
              }
