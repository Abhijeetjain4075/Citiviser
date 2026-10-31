export const BLOG_PAGE_SIZE = 24;
export const MAX_BLOG_PAGE = 10_000;

/** Parse an untrusted page query without allowing negative, fractional or huge offsets. */
export function parseBlogPage(value: string | undefined): number {
  if (!value || !/^[1-9][0-9]*$/.test(value)) return 1;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return 1;
  return Math.min(parsed, MAX_BLOG_PAGE);
}

/** Build stable archive links while preserving the selected category. */
export function buildBlogPageHref(category: string | undefined, page: number): string {
  const params = new URLSearchParams();
  const normalizedCategory = category?.trim();
  if (normalizedCategory && normalizedCategory !== "All") {
    params.set("category", normalizedCategory);
  }
  const safePage = Number.isSafeInteger(page) && page > 1
    ? Math.min(page, MAX_BLOG_PAGE)
    : 1;
  if (safePage > 1) params.set("page", String(safePage));
  const query = params.toString();
  return query ? "/blog?" + query : "/blog";
}
