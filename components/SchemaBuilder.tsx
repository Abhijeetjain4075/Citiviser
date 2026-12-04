import { 
  generateGodLevelSchema, 
  compressPayload,
  serializeJsonLd,
  SchemaProps
} from '@/lib/rankEngine';

// ── 1. EXPANDED PAGE TAXONOMY (Covers 100% of the site) ───────────────────
type SchemaType = 
  | 'home' 
  | 'venues_directory' 
  | 'venue_single' 
  | 'blog_directory' 
  | 'blog_single' 
  | 'about' 
  | 'contact'
  | 'host'
  | 'legal'       // For Privacy Policy, Terms & Conditions
  | 'profile'     // For Host or Guest public profile pages
  | 'pseo_hub';   // For targeted pages e.g., "Banquet Halls in Vasant Kunj"

interface BuilderProps {
  type: SchemaType;
  data?: Record<string, any>;
  items?: { name: string; url: string; image?: string; price?: string }[]; // For directories
}

export default function SchemaBuilder({ type, data, items }: BuilderProps) {
  const schemaPayloads: Record<string, unknown>[] = [];

  switch (type) {
    // ── DIRECTORIES & PSEO HUBS (ItemList & FAQ Integration) ──────────────
    case 'venues_directory':
    case 'pseo_hub':
      // 1. The ItemList Schema (Helps Google understand listicles)
      if (items && items.length > 0) {
        schemaPayloads.push(generateGodLevelSchema({
          type: "ItemList",
          items: items
        } as SchemaProps));
      }
      
      // 2. FAQPage schema is deliberately NOT emitted here. Google only grants
      //    FAQ rich results when the questions and answers are visible on the
      //    page; this directory filtered client-side and rendered none of them,
      //    so the markup was a rich-result claim with no matching content —
      //    exactly the pattern the structured-data spam policy targets. The
      //    homepage does render its FAQs, and emits its own FAQPage there.

      // 3. The WebPage Identity
      schemaPayloads.push(generateGodLevelSchema({
        type: "WebPage",
        title: data?.title || "Citiviser Event Venues",
        urlPath: data?.urlPath || "/venues",
        description: data?.description || "Browse India's event venues."
      } as SchemaProps));
      break;

    // ── SINGLE VENUE PAGE (The Transactional Engine) ──────────────────────
    case 'venue_single':
      if (data) {
        // Anti-Crash Adapter: Strips symbols safely for the original rankEngine regex
        const safePrice = (data.priceRange && /\d/.test(data.priceRange)) ? data.priceRange : undefined;

        schemaPayloads.push(generateGodLevelSchema({
          type: "Venue",
          title: data.name || data.propertyName || "Citiviser Venue",
          description: data.description || "A published venue listing. Confirm details and availability with the host.",
          urlPath: `/venues/${data.slug}`,
          imagePath: data.image || data.images?.[0] || "/og-home.jpg",
          city: data.city || "India",
          state: data.state,
          lat: data.lat,
          lng: data.lng,
          amenities: data.amenities,
          priceRange: safePrice,
          // No aggregateRating: venue_reviews has no write path yet, so real
          // reviews cannot exist. Mapping aiScore/bookings to ratingValue
          // would fabricate structured data (spam policy risk). Re-add only
          // from genuine review aggregates.
        } as SchemaProps));
      }
      break;

    // ── CONTENT & BLOGGING ────────────────────────────────────────────────
    case 'blog_single':
      if (data) {
        schemaPayloads.push(generateGodLevelSchema({
          type: "Article",
          title: data.title || data.seoTitle || "Citiviser Guide",
          description: data.description || data.excerpt || "Event planning insights.",
          urlPath: `/blog/${data.slug}`,
          imagePath: data.image || data.coverImage || "/og-home.jpg",
          datePublished: data.publishedAt || data.createdAt || new Date().toISOString(),
          dateModified: data.updatedAt || data.publishedAt || new Date().toISOString(),
          authorName: data.authorName || "Citiviser Editorial"
        } as SchemaProps));
      }
      break;

    // ── LEGAL & SYSTEM PAGES ──────────────────────────────────────────────
    case 'legal':
    case 'about':
    case 'contact':
    case 'host':
      schemaPayloads.push(generateGodLevelSchema({
        type: "WebPage",
        title: data?.title || "Citiviser Platform Info",
        urlPath: data?.urlPath || `/${type}`,
        description: data?.description || "Citiviser platform infrastructure and guidelines."
      } as SchemaProps));
      break;

    // ── USER PROFILES ─────────────────────────────────────────────────────
    case 'profile':
      if (data) {
        schemaPayloads.push(generateGodLevelSchema({
          type: "ProfilePage",
          title: `${data.name}'s Profile`,
          authorName: data.name,
          urlPath: `/u/${data.slug || data.id}`,
          imagePath: data.avatar || "/logo.png"
        } as SchemaProps));
      }
      break;
  }

  if (schemaPayloads.length === 0) return null;

  return (
    <>
      {schemaPayloads.map((payload, index) => {
        // Compress payload to strip undefined values via rankEngine
        const cleanPayload = compressPayload(payload);
        if (!cleanPayload) return null;

        return (
          <script
            key={index}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializeJsonLd(cleanPayload) }}
          />
        );
      })}
    </>
  );
  }
