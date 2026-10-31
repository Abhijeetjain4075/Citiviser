import { VENUE_CATEGORIES } from "@/lib/utils";

/**
 * Historical journal articles use marketing-oriented category labels that do
 * not exactly match the venue_category database enum. Map aliases explicitly;
 * never drop an invalid filter and accidentally return the whole catalogue.
 */
export const VENUE_CATEGORY_ALIASES = {
  "5-Star Hotel": ["Hotel"],
  // A retreat is a destination-oriented search, not a schema property type.
  // This bounded composite deliberately matches common retreat-capable inventory.
  "Corporate Retreat": ["Conference Room", "Resort", "Farmhouse", "Hotel", "Banquet Hall", "Lawn", "Other"],
  "Luxury Homestay": ["Homestay"],
  "Party Lawn": ["Lawn"],
  "Premium Resort": ["Resort"],
  "Rooftop Venue": ["Rooftop"],
} as const satisfies Record<string, readonly string[]>;

function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
}

const canonicalByKey = new Map<string, string>(
  VENUE_CATEGORIES.map((category) => [normalizeKey(category), category] as const),
);

const aliasesByKey = new Map<string, readonly string[]>(
  Object.entries(VENUE_CATEGORY_ALIASES).map(([alias, matches]) => [normalizeKey(alias), matches] as const),
);

/**
 * null = no filter, [] = invalid category, non-empty = exact canonical matches.
 * This three-state contract prevents an unknown category from silently acting
 * as an unfiltered search.
 */
export function getVenueCategoryMatches(value: string | null | undefined): readonly string[] | null {
  if (value == null || value.trim() === "") return null;

  const key = normalizeKey(value);
  const canonical = canonicalByKey.get(key);
  if (canonical) return [canonical];

  const alias = aliasesByKey.get(key);
  return alias ? [...alias] : [];
}

export function getVenueCategoryAliasLabels(): readonly string[] {
  return Object.keys(VENUE_CATEGORY_ALIASES);
}
