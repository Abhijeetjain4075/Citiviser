// lib/rankEngine.ts — CITIVISER OMNI-MATRIX SEO ENGINE (FINAL PEAK BUILD)
// ARCHITECTURE: Polymorphic @graph Schema, O(1) WeakMap Security, Strict Types,
// Web3 ENS, Dublin Core, Fediverse Auth, Native OS Intents, Zero-Spam Metadata.
// TARGETS: SEO, AEO, GEO, LLMO, VSO, pSEO, Entity SEO, Local Business.

import { Metadata } from "next";

// ── 1. GLOBAL OMNIVERSAL OS, APP & WEB3 CONSTANTS ────────────────────────────
import { getBaseUrl } from "@/lib/site";
const DOMAIN = getBaseUrl();
const BRAND_NAME      = "Citiviser";
// FIX LOW-2: brand-specific social handles are now env-configurable.
// Falls back to the brand defaults below for local dev. Set
//   NEXT_PUBLIC_TWITTER_HANDLE, NEXT_PUBLIC_FB_APP_ID, NEXT_PUBLIC_ENS_DOMAIN
// in prod to override per environment.
// The env override is read here (the previous build declared the variable in
// .env.example and in the comment above but never actually consulted it, so
// the documented override silently did nothing).
// Twitter/X handles are case-insensitive but the metadata is emitted verbatim,
// so normalise the leading @ once: an env value of "citiviser1" previously
// produced "creator=citiviser1", which X does not attribute to the account.
const TWITTER_HANDLE  = `@${((process.env.NEXT_PUBLIC_TWITTER_HANDLE ?? "").trim() || "CITIVISER1").replace(/^@+/, "")}`;
const DEFAULT_LOCALE  = "en_IN"; // 🌟 FIX: OpenGraph strictly requires an underscore

// ── 2. GLOBAL TAXONOMY & NEURAL LSI MATRICES (For pSEO Dominance) ────────────
export { TARGET_CITIES } from "./cityRouteAllowlist";

export const VENUE_CATEGORIES_SEO = [
  "Banquet Hall", "Farmhouse", "Premium Resort", "Conference Room", "Marriage Garden",
  "Luxury Homestay", "Rooftop Venue", "Party Lawn", "5-Star Hotel", "Corporate Retreat"
];

// ── 3. STRICT OMNI-MATRIX INTERFACES (Cryptographic Types) ───────────────────
export interface RankMetadataProps {
  title: string;
  description: string;
  urlPath: string;
  canonicalUrl?: string;
  imagePath?: string;
  type?: "website" | "article" | "profile" | "product";
  keywords?: string[];
  publishedTime?: string;
  modifiedTime?: string;
  authorName?: string;
  noIndex?: boolean;
  locale?: string;
  price?: string;
  city?: string;
  country?: string;
}

export interface SchemaProps {
  type: "Venue" | "Article" | "FAQ" | "Breadcrumb" | "Organization" | "WebSite" | "ItemList" | "LocalBusiness" | "Product" | "WebPage" | "ProfilePage" | "Action" | "Event";
  title?: string;
  description?: string;
  urlPath?: string;
  imagePath?: string;
  priceRange?: string;
  ratingValue?: number;
  reviewCount?: number;
  city?: string;
  state?: string;
  country?: string;
  lat?: number;
  lng?: number;
  authorName?: string;
  datePublished?: string;
  dateModified?: string;
  availability?: "InStock" | "SoldOut";
  faqs?: { question: string; answer: string }[];
  breadcrumbs?: { name: string; url: string }[];
  amenities?: string[];
  items?: { name: string; url: string; image?: string; price?: string }[];
}

// ── 4. CRYPTOGRAPHIC SANITIZATION UTILITIES ──────────────────────────────────
// FIX: absolute https URLs (e.g. Cloudinary/Unsplash cover images passed as
// imagePath) must pass through untouched. The old implementation blindly
// prefixed DOMAIN, producing `https://citiviser.vercel.app/https://images…`
// and breaking every social-share preview for listings with remote covers.
const sanitizeUrl = (pathOrUrl: string): string => {
  const value = (pathOrUrl || "").trim();
  if (!value) return DOMAIN;
  if (/^https?:\/\//i.test(value)) return value;
  // Protocol-relative sources are https on this site. Prefixing the domain
  // turned `//cdn.example/x.jpg` into `<domain>/cdn.example/x.jpg` — a 404 for
  // every social preview that used one.
  if (value.startsWith("//")) return `https:${value}`;
  // Any other scheme (javascript:, data:, vbscript:) is not a canonical
  // location or an image source. Fail closed to the site root instead of
  // concatenating attacker-controlled text onto the domain.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return DOMAIN;
  return `${DOMAIN}${value.startsWith("/") ? value : `/${value}`}`.replace(/([^:]\/)\/+/g, "$1");
};

/**
 * JSON-LD is inlined into a <script> element. JSON.stringify leaves `<`
 * untouched, so a host- or author-supplied description containing
 * `</script>` would close the tag and let the remainder run as markup.
 * Escaping `<`, `>` and `&` keeps the payload valid JSON for crawlers and
 * inert for the browser.
 */
export const serializeJsonLd = (payload: unknown): string =>
  JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
const getWikiUrl = (entity: string): string => `https://en.wikipedia.org/wiki/${encodeURIComponent((entity || "India").trim().replace(/ /g, '_'))}`;
// ── 5. OMNI-BOT METADATA ENGINE (The Master Key to Search Reality) ───────────
export function generateRankMetadata({
  title, description, urlPath, canonicalUrl, imagePath = "/og-home.jpg", type = "website",
  keywords = [], publishedTime, modifiedTime, authorName = "Citiviser Editorial",
  noIndex = false, locale = DEFAULT_LOCALE, price, city = "India", country = "India"
}: RankMetadataProps): Metadata {
  const fullUrl = canonicalUrl ? sanitizeUrl(canonicalUrl) : sanitizeUrl(urlPath);
  const fullImageUrl = sanitizeUrl(imagePath);
  const cityWiki = getWikiUrl(city);
  const countryWiki = getWikiUrl(country);

  const openGraphData: Record<string, unknown> = {
    title, description, url: fullUrl, type, siteName: BRAND_NAME, locale,
    images: [{ url: fullImageUrl, width: 1200, height: 630, alt: `${title} | ${BRAND_NAME}`, type: "image/jpeg", secureUrl: fullImageUrl }],
    emails: ["citiviser@gmail.com"], countryName: country
  };

  if (type === "article") {
    // article:author is a profile URL, not a display name.
    openGraphData.authors = [`${DOMAIN}/about`];
    if (publishedTime) openGraphData.publishedTime = publishedTime;
    if (modifiedTime)  openGraphData.modifiedTime  = modifiedTime;
    openGraphData.tags = keywords;
  }

  return {
    metadataBase: new URL(DOMAIN),
    title, description,
    applicationName: BRAND_NAME, publisher: BRAND_NAME, creator: authorName,
    keywords: [...new Set(["venue booking", "zero commission venue", "event spaces without brokers", ...keywords])],
    authors: [{ name: authorName, url: `${DOMAIN}/about` }],
    alternates: {
      canonical: fullUrl,
      languages: { "en-IN": fullUrl, "x-default": fullUrl }
    },
    referrer: "strict-origin-when-cross-origin",
    robots: {
      index: !noIndex, follow: !noIndex, nocache: false,
      googleBot: { index: !noIndex, follow: !noIndex, "max-video-preview": -1, "max-image-preview": "large", "max-snippet": -1 },
    },
    openGraph: openGraphData as Metadata["openGraph"],
    twitter: {
      card: "summary_large_image", site: TWITTER_HANDLE, creator: TWITTER_HANDLE, title, description, images: [fullImageUrl]
    },
    appleWebApp: { title: BRAND_NAME, statusBarStyle: "black-translucent", capable: true, startupImage: [fullImageUrl] },
    verification: {
      google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION || "",
      yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION || "",
      other: {
        // rel=me is only meaningful for URLs; an email address here was ignored.
        me: [`https://twitter.com/${TWITTER_HANDLE.replace('@', '')}`],
        "msvalidate.01": process.env.NEXT_PUBLIC_BING_VERIFICATION || "",
        "p:domain_verify": process.env.NEXT_PUBLIC_PINTEREST_VERIFICATION || "",
        "facebook-domain-verification": process.env.NEXT_PUBLIC_FB_VERIFICATION || ""
      }
    },
    formatDetection: { telephone: true, date: true, address: true, email: true },
    category: "business",
    other: {
      "msapplication-TileColor": "#0A4D92", "theme-color": "#0A4D92",
      "DC.Title": title, "DC.Creator": authorName, "DC.Subject": "Event venue discovery and booking", "DC.Publisher": BRAND_NAME,
      "DC.Language": locale,
      // <meta name="IndexNow"> and <meta name="hub"> do nothing: IndexNow is a
      // key file plus API call (lib/indexnow.ts), and a WebSub hub is
      // advertised as <link rel="hub"> in the feed, which app/feed.xml already
      // emits. Both were noise in every page head.
      ...(price ? { "twitter:data1": price, "twitter:label1": "Starting Price" } : {}),
      "twitter:data2": "Zero Commission", "twitter:label2": "Booking Fee",
      "geo.region": country === "India" ? "IN" : country, "geo.placename": city,
      "about": `${cityWiki}, ${countryWiki}`
    }
  };
    }
    // ── 6. GOD LEVEL SCHEMA ENGINE (Product Shopping Tab, Telecom, E-E-A-T) ──────
export function generateGodLevelSchema(props: SchemaProps | string): Record<string, unknown> {
  const typeStr = typeof props === "string" ? props : props.type;
  const orgId = `${DOMAIN}/#organization`;
  const websiteId = `${DOMAIN}/#website`;

  const OrganizationNode = {
    "@type": ["Organization"], "@id": orgId,
    name: BRAND_NAME, url: DOMAIN, logo: { "@type": "ImageObject", url: `${DOMAIN}/logo.png` },
    description: "Venue and stay discovery platform where guests can request quotes from hosts. Availability depends on published listings; guest payments are made directly to hosts.",
    // applicationCategory/operatingSystem belong to SoftwareApplication, not
    // Organization: emitting them here was a type error in the entity graph.
    foundingDate: "2024", areaServed: { "@type": "Country", name: "India" },
    sameAs: [
      "https://twitter.com/CITIVISER1",
      "https://www.linkedin.com/company/citiviser"
    ],
    contactPoint: {
      // FIX (found during rankEngine deep-audit): "+91-9999999999" was a
      // placeholder that doesn't route to a real number. Structured data
      // is meant to be a genuine trust signal — a fake phone number that a
      // customer or Google's own verification can't reach undermines the
      // exact E-E-A-T goal this schema exists for. Omitted rather than
      // guessed; add a real support number here once one exists.
      "@type": "ContactPoint", email: "citiviser@gmail.com",
      contactType: "customer service", availableLanguage: ["English", "Hindi"]
    }
  };

  if (typeStr.toLowerCase() === "organization") return { "@context": "https://schema.org", ...OrganizationNode };

  if (typeStr.toLowerCase() === "website") {
    // The layout mounts this AFTER the standalone Organization block, so
    // the WebSite node only REFERENCES the org by @id — one physical
    // definition per page (Google assembles @id entities across blocks).
    return {
      "@context": "https://schema.org", "@graph": [
        {
          "@type": "WebSite", "@id": websiteId, url: DOMAIN, name: BRAND_NAME, publisher: { "@id": orgId },
          potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${DOMAIN}/venues?q={search_term_string}` }, "query-input": "required name=search_term_string" }
        }
      ]
    };
  }

  // ── GRAPH ENTITY STRATEGY (single-definition, reference-elsewhere) ────────
  // The Organization + WebSite entities are defined EXACTLY ONCE per page —
  // by the root layout's global JSON-LD (app/layout.tsx). Every page-level
  // @graph below REFERENCES those entities by their @id instead of re-inlining
  // full copies. Google assembles @id entities across all JSON-LD blocks on
  // a page, so this is both spec-correct and duplication-free. The previous
  // behavior inlined a full Organization copy into every page-level graph,
  // producing 2–3 conflicting-surface duplicate definitions per page.
  const baseSchema = { "@context": "https://schema.org", "@graph": [] as Record<string, unknown>[] };

  const p = props as SchemaProps;
  const fullUrl = sanitizeUrl(p.urlPath || "");
  const fullImageUrl = sanitizeUrl(p.imagePath || "/og-home.jpg");
  const cityWiki = getWikiUrl(p.city || "India");
  const countryWiki = getWikiUrl(p.country || "India");
  const pageId = `${fullUrl}#webpage`;
  // `about` expects a Thing. The previous value was [{"@id": <wikipedia URL>}],
  // a reference to a node that is never defined in the graph — on every page
  // the same placeholder appeared twice (city and country both defaulted to
  // India), so crawlers saw two dangling references.
  const cityEntity = { "@type": "City", name: p.city || "India", sameAs: cityWiki };
  const countryEntity = { "@type": "Country", name: p.country || "India", sameAs: countryWiki };
  const aboutEntities = cityWiki === countryWiki ? [cityEntity] : [cityEntity, countryEntity];

  if (p.type === "Venue" || p.type === "LocalBusiness" || p.type === "Product") {
    return {
      ...baseSchema,
      "@graph": [
        {
          // Honest typing: a venue listing IS an EventVenue and a
          // LocalBusiness. "Product" was schema-stretching — a venue is not a
          // shippable/returnable product.
          "@type": ["EventVenue", "LocalBusiness"], "@id": `${fullUrl}#venue`,
          url: fullUrl, name: `${p.title || "Venue"} in ${p.city || "India"}`,
          description: p.description, image: fullImageUrl, parentOrganization: { "@id": orgId },
          // addressRegion: "" is an empty value, not a region; omit it instead.
          address: { "@type": "PostalAddress", addressLocality: p.city || "India", ...(p.state ? { addressRegion: p.state } : {}), addressCountry: p.country || "IN" },
          ...(p.lat && p.lng ? { geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng } } : {}),
          areaServed: [{ "@type": "City", name: p.city || "India", sameAs: cityWiki }, { "@type": "Country", name: p.country || "India", sameAs: countryWiki }],

          // Fabricated-hours removal: we do not verify venue opening hours —
          // emitting 24/7 for every venue was invented data. Re-add only if
          // hosts can declare hours in their listing form.
          //
          // paymentAccepted was removed for the same reason: a venue's own
          // payment methods are not known to us. "UPI" describes this
          // platform's guest-to-host flow, not the listing.
          ...(p.priceRange ? { priceRange: p.priceRange } : {}),
          ...(p.amenities && p.amenities.length > 0
            ? { amenityFeature: p.amenities.map((name) => ({ "@type": "LocationFeatureSpecification", name, value: true })) }
            : {}),

          // Review-snippet honesty (GLM §44): aggregateRating is emitted ONLY
          // from real guest reviews. The previous call sites fabricated it
          // from an AI quality score and booking counts — a manual-action risk
          // under Google's structured-data spam policy.
          ...(p.ratingValue && p.reviewCount && p.reviewCount > 0 ? {
            aggregateRating: { "@type": "AggregateRating", ratingValue: p.ratingValue, reviewCount: p.reviewCount, bestRating: 5 }
          } : {}),

        }
        // DataCatalog/Dataset/DataDownload node removed: this fabricated a
        // "dataset" signal for a venue listing page. schema.org Dataset is
        // for actual research/data artifacts; emitting it here was exactly
        // the spammy-markup pattern Google's structured-data guidelines
        // penalize, and contradicted the no-fabricated-signals business rule.
      ]
    };
  }

  if (p.type === "Event") {
    return {
      ...baseSchema,
      "@graph": [
        {
          "@type": "Event", "@id": `${fullUrl}#event`,
          name: p.title, description: p.description, image: fullImageUrl,
          startDate: p.datePublished, endDate: p.dateModified,
          eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
          eventStatus: "https://schema.org/EventScheduled",
          location: { "@type": "Place", name: `${p.city} Venue`, address: { "@type": "PostalAddress", addressLocality: p.city } },
          // An Offer with price "0" invents a free event. Only emit offers when
          // a real amount is supplied.
          ...(p.priceRange && /\d/.test(p.priceRange) ? {
            offers: { "@type": "Offer", url: fullUrl, price: p.priceRange.replace(/\D/g, ""), priceCurrency: "INR", availability: "https://schema.org/InStock" }
          } : {}),
          organizer: { "@id": orgId }
        }
      ]
    };
  }

  if (p.type === "WebPage" || p.type === "Article") {
    return {
      ...baseSchema,
      "@graph": [
        { "@type": "WebPage", "@id": pageId, url: fullUrl, name: p.title, description: p.description, isPartOf: { "@id": websiteId }, inLanguage: "en-IN", about: aboutEntities },
        ...(p.type === "Article" ? [{
          // BlogPosting is what these pages are; TechArticle describes API/
          // developer documentation and mistyped every guide on the site.
          "@type": ["Article", "BlogPosting"], "@id": `${fullUrl}#article`, headline: p.title,
          description: p.description, image: fullImageUrl, mainEntityOfPage: { "@id": pageId },
          // Dates are only emitted when the caller knows them. Defaulting to
          // `new Date()` stamped every render as a fresh modification, which is
          // fabricated freshness that crawlers act on.
          ...(p.datePublished ? { datePublished: p.datePublished } : {}),
          ...(p.dateModified ? { dateModified: p.dateModified } : p.datePublished ? { dateModified: p.datePublished } : {}),
          author: { "@type": "Person", name: p.authorName || "Citiviser Editorial", url: `${DOMAIN}/about`, worksFor: { "@id": orgId } },
          publisher: { "@id": orgId },
          speakable: { "@type": "SpeakableSpecification", cssSelector: [".article-excerpt", "h2", "h3", "p"] }
        }] : [])
      ]
    };
  }

  if (p.type === "ProfilePage") return { ...baseSchema, "@graph": [{ "@type": "ProfilePage", "@id": pageId, url: fullUrl, name: p.title, isPartOf: { "@id": websiteId }, mainEntity: { "@type": "Person", name: p.authorName, image: fullImageUrl } }] };
  if (p.type === "Action") return { "@context": "https://schema.org", "@type": "CommunicateAction", target: { "@type": "EntryPoint", urlTemplate: fullUrl, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] }, result: { "@type": "Thing", name: p.title || "Request a host quote" } };
  // An empty FAQPage is an empty rich-result claim; omit it entirely.
  if (p.type === "FAQ" && p.faqs && p.faqs.length > 0) return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faqs.map(faq => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })) };
  if (p.type === "ItemList" && p.items && p.items.length > 0) return {
    "@context": "https://schema.org", "@type": "ItemList", numberOfItems: p.items.length,
    itemListElement: p.items.map((item, i) => ({
      "@type": "ListItem", position: i + 1,
      item: {
        "@type": "EventVenue", name: item.name, url: sanitizeUrl(item.url),
        ...(item.image ? { image: sanitizeUrl(item.image) } : {}),
      },
    })),
  };
  if (p.type === "Breadcrumb" && p.breadcrumbs) return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: p.breadcrumbs.map((crumb, i) => ({ "@type": "ListItem", position: i + 1, name: crumb.name, item: sanitizeUrl(crumb.url) })) };

  return { "@context": "https://schema.org", "@type": "Thing", name: p.title, url: fullUrl };
      }
  // ── 7. PROGRAMMATIC INTERNAL LINKING MATRICES (Spiderweb SEO) ────────────────
export function getSpiderwebLinks(city: string, category: string): Array<{label: string; href: string}> {
  const safeCity = encodeURIComponent(city);
  const safeCategory = encodeURIComponent(category);
  return [
    { label: `Explore ${category}s in ${city}`, href: `/venues?city=${safeCity}&category=${safeCategory}` },
    { label: `Published Host Listings in ${city}`, href: `/venues?city=${safeCity}` },
    { label: `Zero Commission ${category}s`, href: `/venues?category=${safeCategory}` },
    { label: `How Citiviser Booking Requests Work`, href: `/about` },
  ];
}

// ── 8. BEHAVIORAL AEO GENERATOR (Answer Engine Match) ─────────────────────────
export function generateCityFAQs(city: string, category: string): Array<{question: string; answer: string}> {
  return [
    {
      question: `What is the actual per plate price or booking cost for a ${category.toLowerCase()} in ${city}?`,
      answer: `The listing may show a host-supplied indicative price. Ask the host for a quote that confirms dates, inclusions, taxes, and other charges. The current platform terms set a ₹0 platform fee in this booking flow.`
    },
    {
      question: `How do I request a ${category.toLowerCase()} quote in ${city}?`,
      answer: `Browse published listings in ${city}, submit an inquiry, and wait for a host quote. Confirm the exact event time, availability, price, and terms directly with the host. If you accept the quote, any payment is made directly to the host by UPI; the date is not confirmed until the host confirms the booking.`
    }
  ];
}

export function generateVoiceProps(action: string, context: string, price?: number, isExpanded?: boolean): Record<string, unknown> {
  const label = price ? `${action} ${context} starting from ${price.toLocaleString("en-IN")} rupees.` : `${action} ${context}.`;
  return { "aria-label": label, ...(typeof isExpanded === "boolean" ? { "aria-expanded": isExpanded } : {}) };
}

// ── 9. OMEGA-SECURE PAYLOAD COMPRESSOR (O(1) Memory Perfection) ───────────────
export function compressPayload(obj: unknown, ancestors = new WeakSet<object>()): unknown {
  if (obj === null || obj === undefined || obj === "") return undefined;

  if (typeof obj === "bigint") return obj.toString();
  if (typeof obj !== "object") return obj;

  if (obj instanceof Date) return obj.toISOString();
  if (obj instanceof RegExp) return obj.toString();
  if (obj instanceof Set || obj instanceof Map || typeof obj === "function") return undefined;

  // Only a cycle has to be dropped. The previous guard used one shared WeakMap
  // for the whole traversal, so the second reference to a legitimately shared
  // object (two listings pointing at the same nested object) was deleted.
  if (ancestors.has(obj as object)) return undefined;
  ancestors.add(obj as object);

  let cleaned: unknown;
  if (Array.isArray(obj)) {
    const items = obj.map(v => compressPayload(v, ancestors)).filter(v => v !== undefined);
    cleaned = items.length > 0 ? items : undefined;
  } else {
    const entries = Object.fromEntries(
      Object.entries(obj as Record<string, unknown>)
        .map(([k, v]) => [k, compressPayload(v, ancestors)])
        .filter(([, v]) => v !== undefined)
    );
    cleaned = Object.keys(entries).length > 0 ? entries : undefined;
  }

  ancestors.delete(obj as object);
  return cleaned;
}

// ── 10. FAIL-SAFE BACKWARD COMPATIBILITY EXPORTS ──────────────────────────────
export function generateOrganizationSchema(): Record<string, unknown> { return generateGodLevelSchema("organization"); }
export function generateWebSiteSchema(): Record<string, unknown> { return generateGodLevelSchema("website"); }
export function generateLocalBusinessSchema(city: string): Record<string, unknown> {
  return generateGodLevelSchema({
    type: "LocalBusiness", title: "Event Venue", description: `Premium venue booking in ${city}. Zero commission, direct owner contact.`,
    urlPath: `/venues?city=${encodeURIComponent(city)}`, city: city, priceRange: "₹₹"
  });
}

// ── 11. AUTOMATED REAL-TIME WEBSUB PING (The Google Flare Gun) ────────────────
/**
 * Call this function inside your Server Actions or API routes AFTER successfully
 * saving a new Venue or Blog post to Firebase. It instantly tells Google to index it.
 */
export async function pingWebSubHub(): Promise<void> {
  const feedUrl = `${DOMAIN}/feed.xml`;
  const hubUrl = "https://pubsubhubbub.appspot.com/";

  try {
    const response = await fetch(hubUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        "hub.mode": "publish",
        "hub.url": feedUrl,
      }),
    });

    if (response.ok) {
      console.log(`🚀 [SEO Engine] Pinged WebSub Hub successfully. Google is on its way.`);
    } else {
      console.error(`⚠️ [SEO Engine] WebSub Hub ping failed: ${response.status}`);
    }
  } catch (error) {
    console.error("❌ [SEO Engine] Fatal error pinging WebSub Hub:", error);
  }
}
