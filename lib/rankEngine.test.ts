import { describe, expect, it } from "vitest";
import {
  compressPayload,
  generateGodLevelSchema,
  generateRankMetadata,
  serializeJsonLd,
} from "@/lib/rankEngine";
import { getBaseUrl } from "@/lib/site";

const ORIGIN = getBaseUrl();

type JsonLd = Record<string, unknown> & { "@graph"?: Record<string, unknown>[] };

function graphOf(payload: JsonLd): Record<string, unknown>[] {
  return payload["@graph"] ?? [payload];
}

describe("serializeJsonLd", () => {
  it("keeps host-supplied text from closing the script element", () => {
    const payload = { description: "</script><script>alert(1)</script>" };
    const serialized = serializeJsonLd(payload);

    expect(serialized).not.toContain("</script>");
    expect(serialized).not.toContain("<script>");
    expect(serialized).toContain("\\u003c/script\\u003e");
    // Still valid JSON for crawlers.
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it("escapes ampersands and closing angle brackets", () => {
    const serialized = serializeJsonLd({ name: "Terms & <Conditions>" });
    expect(serialized).toBe('{"name":"Terms \\u0026 \\u003cConditions\\u003e"}');
  });
});

describe("generateGodLevelSchema — url handling", () => {
  it("keeps absolute image URLs untouched", () => {
    const schema = generateGodLevelSchema({
      type: "Venue",
      title: "Test",
      urlPath: "/venues/test",
      imagePath: "https://images.example.com/venue.jpg",
    });
    expect(graphOf(schema)[0].image).toBe("https://images.example.com/venue.jpg");
  });

  it("turns a protocol-relative image into https instead of prefixing the domain", () => {
    const schema = generateGodLevelSchema({
      type: "Venue",
      title: "Test",
      urlPath: "/venues/test",
      imagePath: "//cdn.example.com/venue.jpg",
    });
    expect(graphOf(schema)[0].image).toBe("https://cdn.example.com/venue.jpg");
  });

  it("refuses non-http schemes instead of concatenating them onto the origin", () => {
    const schema = generateGodLevelSchema({
      type: "Venue",
      title: "Test",
      urlPath: "/venues/test",
      imagePath: "javascript:alert(1)",
    });
    expect(graphOf(schema)[0].image).toBe(ORIGIN);
  });

  it("resolves a relative path against the canonical origin", () => {
    const schema = generateGodLevelSchema({ type: "Venue", title: "Test", urlPath: "/venues/test" });
    expect(graphOf(schema)[0].url).toBe(`${ORIGIN}/venues/test`);
  });
});

describe("generateGodLevelSchema — WebPage", () => {
  it("describes what the page is about with real entities, not dangling @id references", () => {
    const schema = generateGodLevelSchema({
      type: "WebPage",
      title: "Venues in Jaipur",
      urlPath: "/venues?city=Jaipur",
      city: "Jaipur",
    });
    const page = graphOf(schema)[0];

    expect(page.about).toEqual([
      { "@type": "City", name: "Jaipur", sameAs: "https://en.wikipedia.org/wiki/Jaipur" },
      { "@type": "Country", name: "India", sameAs: "https://en.wikipedia.org/wiki/India" },
    ]);
  });

  it("does not repeat the same entity when city and country are both the default", () => {
    const schema = generateGodLevelSchema({ type: "WebPage", title: "About", urlPath: "/about" });
    expect(graphOf(schema)[0].about).toHaveLength(1);
  });
});

describe("generateGodLevelSchema — Article", () => {
  it("types a blog post as Article + BlogPosting, not TechArticle", () => {
    const schema = generateGodLevelSchema({
      type: "Article",
      title: "Monsoon venue guide",
      urlPath: "/blog/monsoon",
      datePublished: "2026-01-02T03:04:05.000Z",
    });
    const article = graphOf(schema).find((node) => node["@id"] === `${ORIGIN}/blog/monsoon#article`);

    expect(article?.["@type"]).toEqual(["Article", "BlogPosting"]);
    expect(article?.datePublished).toBe("2026-01-02T03:04:05.000Z");
  });

  it("never invents a publication or modification date", () => {
    const schema = generateGodLevelSchema({ type: "Article", title: "Undated", urlPath: "/blog/undated" });
    const article = graphOf(schema).find((node) => String(node["@id"]).endsWith("#article"));

    expect(article).not.toHaveProperty("datePublished");
    expect(article).not.toHaveProperty("dateModified");
  });

  it("derives dateModified from datePublished when the caller has no modification date", () => {
    const schema = generateGodLevelSchema({
      type: "Article",
      title: "Dated",
      urlPath: "/blog/dated",
      datePublished: "2025-05-05T00:00:00.000Z",
    });
    const article = graphOf(schema).find((node) => String(node["@id"]).endsWith("#article"));

    expect(article?.dateModified).toBe("2025-05-05T00:00:00.000Z");
  });
});

describe("generateGodLevelSchema — Venue", () => {
  const base = { type: "Venue" as const, title: "Hall", urlPath: "/venues/hall", city: "Delhi" };

  it("emits a supplied price range", () => {
    const venue = graphOf(generateGodLevelSchema({ ...base, priceRange: "₹2500" }))[0];
    expect(venue.priceRange).toBe("₹2500");
  });

  it("emits amenities as feature specifications", () => {
    const venue = graphOf(generateGodLevelSchema({ ...base, amenities: ["Parking", "AC"] }))[0];
    expect(venue.amenityFeature).toEqual([
      { "@type": "LocationFeatureSpecification", name: "Parking", value: true },
      { "@type": "LocationFeatureSpecification", name: "AC", value: true },
    ]);
  });

  it("omits an empty region and never claims a payment method for the venue", () => {
    const venue = graphOf(generateGodLevelSchema(base))[0];
    const address = venue.address as Record<string, unknown>;

    expect(address).not.toHaveProperty("addressRegion");
    expect(venue).not.toHaveProperty("paymentAccepted");
    expect(venue).not.toHaveProperty("priceRange");
    expect(venue).not.toHaveProperty("amenityFeature");
  });

  it("keeps a real region", () => {
    const venue = graphOf(generateGodLevelSchema({ ...base, state: "Delhi" }))[0];
    expect((venue.address as Record<string, unknown>).addressRegion).toBe("Delhi");
  });

  it("only emits aggregateRating from real reviews", () => {
    expect(graphOf(generateGodLevelSchema(base))[0]).not.toHaveProperty("aggregateRating");
    expect(graphOf(generateGodLevelSchema({ ...base, reviewCount: 0, ratingValue: 4 }))[0]).not.toHaveProperty(
      "aggregateRating",
    );
    expect(graphOf(generateGodLevelSchema({ ...base, reviewCount: 3, ratingValue: 4 }))[0].aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4,
      reviewCount: 3,
      bestRating: 5,
    });
  });
});

describe("generateGodLevelSchema — Event", () => {
  const event = { type: "Event" as const, title: "Wedding", urlPath: "/events/wedding", city: "Delhi" };

  it("does not invent a free offer when no price is known", () => {
    expect(graphOf(generateGodLevelSchema(event))[0]).not.toHaveProperty("offers");
  });

  it("emits offers with the numeric amount when a price is known", () => {
    const offers = graphOf(generateGodLevelSchema({ ...event, priceRange: "₹25,000" }))[0].offers as Record<
      string,
      unknown
    >;

    expect(offers.price).toBe("25000");
    expect(offers.priceCurrency).toBe("INR");
  });
});

describe("generateGodLevelSchema — lists and FAQs", () => {
  it("counts the items it lists and drops undefined images", () => {
    const schema = generateGodLevelSchema({
      type: "ItemList",
      items: [
        { name: "Hall A", url: "/venues/a" },
        { name: "Hall B", url: "/venues/b", image: "https://cdn.example.com/b.jpg" },
      ],
    });

    expect(schema.numberOfItems).toBe(2);
    const elements = schema.itemListElement as Array<{ position: number; item: Record<string, unknown> }>;
    expect(elements[0].item).not.toHaveProperty("image");
    expect(elements[1].item.image).toBe("https://cdn.example.com/b.jpg");
    expect(elements.map((element) => element.position)).toEqual([1, 2]);
  });

  it("omits an empty FAQPage instead of claiming an empty one", () => {
    const schema = generateGodLevelSchema({ type: "FAQ", faqs: [] });
    expect(schema["@type"]).not.toBe("FAQPage");
  });

  it("emits questions and answers for a real FAQ", () => {
    const schema = generateGodLevelSchema({
      type: "FAQ",
      faqs: [{ question: "Is it free?", answer: "Yes." }],
    });

    expect(schema["@type"]).toBe("FAQPage");
    expect(schema.mainEntity).toEqual([
      { "@type": "Question", name: "Is it free?", acceptedAnswer: { "@type": "Answer", text: "Yes." } },
    ]);
  });
});

describe("generateGodLevelSchema — Organization", () => {
  it("does not put software fields on the organization", () => {
    const organization = generateGodLevelSchema("organization");
    expect(organization).not.toHaveProperty("applicationCategory");
    expect(organization).not.toHaveProperty("operatingSystem");
    expect(organization["@id"]).toBe(`${ORIGIN}/#organization`);
  });
});

describe("generateRankMetadata", () => {
  it("points article:author at a profile URL", () => {
    const metadata = generateRankMetadata({
      title: "Post",
      description: "Description",
      urlPath: "/blog/post",
      type: "article",
      authorName: "Someone",
    });

    expect((metadata.openGraph as Record<string, unknown>).authors).toEqual([`${ORIGIN}/about`]);
  });

  it("emits the twitter handle with exactly one leading @", () => {
    const metadata = generateRankMetadata({ title: "T", description: "D", urlPath: "/" });
    expect(metadata.twitter?.site).toMatch(/^@[^@]+$/);
    expect(metadata.twitter?.creator).toMatch(/^@[^@]+$/);
  });

  it("emits no meaningless IndexNow or hub meta tags", () => {
    const metadata = generateRankMetadata({ title: "T", description: "D", urlPath: "/" });
    expect(metadata.other).not.toHaveProperty("IndexNow");
    expect(metadata.other).not.toHaveProperty("hub");
  });

  it("keeps rel=me entries as URLs", () => {
    const metadata = generateRankMetadata({ title: "T", description: "D", urlPath: "/" });
    const me = (metadata.verification?.other as Record<string, unknown> | undefined)?.me as string[];
    expect(me.every((entry) => /^https?:\/\//.test(entry))).toBe(true);
  });

  it("makes the canonical absolute", () => {
    const metadata = generateRankMetadata({ title: "T", description: "D", urlPath: "/venues/x" });
    expect(metadata.alternates?.canonical).toBe(`${ORIGIN}/venues/x`);
  });

  it("respects noIndex", () => {
    const metadata = generateRankMetadata({ title: "T", description: "D", urlPath: "/private", noIndex: true });
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });
});

describe("compressPayload", () => {
  it("keeps both references to a legitimately shared object", () => {
    const shared = { label: "same" };
    expect(compressPayload({ first: shared, second: shared })).toEqual({
      first: { label: "same" },
      second: { label: "same" },
    });
  });

  it("terminates on a cycle instead of recursing forever", () => {
    const node: Record<string, unknown> = { name: "root" };
    node.self = node;

    expect(compressPayload(node)).toEqual({ name: "root" });
  });

  it("normalizes dates and drops empty values", () => {
    expect(
      compressPayload({ when: new Date("2026-01-01T00:00:00.000Z"), blank: "", nothing: null, zero: 0 }),
    ).toEqual({ when: "2026-01-01T00:00:00.000Z", zero: 0 });
  });

  it("drops a nested object that becomes empty", () => {
    expect(compressPayload({ kept: "x", nested: { blank: "" } })).toEqual({ kept: "x" });
  });
});
