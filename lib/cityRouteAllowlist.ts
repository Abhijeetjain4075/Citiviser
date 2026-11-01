import citiesJson from "@/public/cities.json";

// Keep all supported city sources in one small, dependency-free module so the
// city page and Next.js Proxy cannot drift into different route allowlists.
export const TARGET_CITIES = [
  "Delhi", "Noida", "Gurugram", "Ghaziabad", "Faridabad", "Greater Noida",
];

export const INDIAN_CITIES = [
  "Delhi", "Delhi NCR", "Noida", "Gurugram", "Ghaziabad", "Faridabad", "Greater Noida",
  "Jaipur", "Lucknow", "Indore", "Chandigarh", "Varanasi",
  "Agra", "Surat", "Patna", "Jodhpur", "Bhopal",
  "Nashik", "Vadodara", "Coimbatore", "Visakhapatnam", "Ludhiana",
  "Amritsar", "Dehradun", "Ranchi", "Raipur", "Guwahati",
  "Mysuru", "Tiruchirappalli", "Kochi", "Bhubaneswar", "Thiruvananthapuram",
];

export function slugifyCityRoute(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const KNOWN_CITY_SLUGS = new Set<string>([
  ...(citiesJson as { slug: string }[]).map((city) => city.slug),
  ...TARGET_CITIES.map(slugifyCityRoute),
  ...INDIAN_CITIES.map(slugifyCityRoute),
]);

export function isKnownCityRouteSlug(value: string): boolean {
  try {
    return KNOWN_CITY_SLUGS.has(slugifyCityRoute(decodeURIComponent(value)));
  } catch {
    return false;
  }
}
