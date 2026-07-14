// lib/content.ts — content-format detection helpers, extracted from the
// blog detail page so they're testable without needing a JSX-aware
// transform pipeline in Vitest (this file has zero JSX, plain TS only).

// FIX (found via a reported blog-rendering bug): the old detection was
// /<[a-z][\s\S]*>/i -- matches ANY "<" followed by a lowercase letter
// ANYWHERE in the string, with anything at all in between. This is
// catastrophically broad: a stray comparison like "revenue is <10% higher"
// appearing anywhere in a 2000-word AI-generated article would false-
// positive-match, routing the ENTIRE body through dangerouslySetInnerHTML
// as raw text with zero markdown processing -- every #, ##, and **bold**
// in the whole article shows as literal, unparsed characters instead of
// headings and bold text. Confirmed via extractTOC's own regex (which
// looks for literal "#"/"##" lines) that stored blog content genuinely IS
// well-formed markdown -- this was purely a detection-gate bug, not a data
// problem. Replaced with a check for actual, specific common HTML block
// tags -- auto-blog's generator (app/api/cron/auto-blog/route.ts) always
// produces markdown, so this should essentially only ever match content
// that's genuinely, deliberately HTML.
export const isLikelyHtml = (text: string): boolean =>
  /<(p|div|h[1-6]|ul|ol|li|table|tr|td|th|img|br|span|section|article|figure)[\s/>]/i.test(text || "");
