export type CollectionLoadState = "unavailable" | "empty" | "ready";

/** Distinguish a failed data request from a successful query with no rows. */
export function getCollectionLoadState(loadFailed: boolean, itemCount: number): CollectionLoadState {
  if (loadFailed) return "unavailable";
  return itemCount > 0 ? "ready" : "empty";
}
