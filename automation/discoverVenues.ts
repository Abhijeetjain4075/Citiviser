/**
 * Licensed-provider boundary for venue discovery.
 *
 * The previous implementation scraped Yahoo result HTML and historically
 * fell back to public Nominatim area-wide queries. Those are not an approved
 * recurring commercial POI data source. Do not reintroduce HTML scraping or
 * use public Nominatim as a fallback. Add a provider adapter only after its
 * commercial terms, API key, quotas and retention rules are verified.
 */

export interface DiscoveredVenue {
  name: string;
  city: string;
  address: string;
  phone: string;
  website: string;
}

export class DiscoveryProviderNotConfiguredError extends Error {
  readonly code = "DISCOVERY_PROVIDER_NOT_CONFIGURED";

  constructor() {
    super(
      "Venue discovery is paused: no licensed commercial discovery provider is configured. " +
      "Configure an approved provider adapter and API credentials before resuming scheduled discovery.",
    );
    this.name = "DiscoveryProviderNotConfiguredError";
  }
}

/**
 * Deliberately fails closed until an approved provider adapter is implemented.
 * Never silently fall back to scraping a public search engine or public POI API.
 */
export async function discoverVenuesDynamically(
  _preciseLocation: string,
  _venueType: string,
): Promise<DiscoveredVenue[]> {
  throw new DiscoveryProviderNotConfiguredError();
}
