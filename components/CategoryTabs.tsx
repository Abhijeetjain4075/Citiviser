"use client";
/**
 * components/CategoryTabs.tsx
 * Horizontal scrollable category filter row for the homepage.
 * Reads the current category from URL searchParams and highlights it.
 * Links each tab to /venues?category=X for SEO-friendly navigation.
 */

import { useSearchParams } from "next/navigation";
import Link               from "next/link";

const TABS: { label: string; value: string; emoji: string }[] = [
  { label: "All Venues",       value: "",                emoji: "🏛️" },
  { label: "Banquet Halls",    value: "Banquet Hall",    emoji: "🎊" },
  { label: "Farmhouses",       value: "Farmhouse",       emoji: "🌿" },
  { label: "Resorts",          value: "Resort",          emoji: "🏖️" },
  { label: "Conference Rooms", value: "Conference Room", emoji: "💼" },
  { label: "Marriage Gardens", value: "Marriage Garden", emoji: "💐" },
  { label: "Rooftops",         value: "Rooftop",         emoji: "🌇" },
  { label: "Lawns",            value: "Lawn",            emoji: "🌱" },
  { label: "Hotels",           value: "Hotel",           emoji: "🏨" },
  { label: "Homestays",        value: "Homestay",        emoji: "🏡" },
];

export default function CategoryTabs() {
  const searchParams = useSearchParams();
  const active       = searchParams.get("category") ?? "";

  return (
    <div
      className="sticky top-[64px] md:top-[80px] z-40 bg-white border-b border-citi-border"
      role="navigation"
      aria-label="Venue category filter"
    >
      <div className="page-container">
        <div
          className="flex items-center gap-1 overflow-x-auto py-3 scrollbar-hide no-select"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
        >
          {TABS.map(tab => {
            const href = tab.value
              ? `/venues?category=${encodeURIComponent(tab.value)}`
              : "/venues";
            const isActive = active === tab.value;

            return (
              <Link
                key={tab.value}
                href={href}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all flex-shrink-0 ${
                  isActive
                    ? "bg-navy text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                <span aria-hidden="true">{tab.emoji}</span>
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

