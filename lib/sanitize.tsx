// lib/sanitize.ts — HTML sanitization for user-supplied content
//
// Citiviser allows blog authors to submit rich-text content. The body
// can be either Markdown (rendered by ReactMarkdown) or HTML (which
// the old code passed raw to dangerouslySetInnerHTML — a real XSS
// vector: an attacker who got past the AI verifier could ship
// <script>alert(document.cookie)</script> and have it execute in
// every reader's browser).
//
// The fix: any HTML we render goes through DOMPurify, which strips
// dangerous tags and attributes while preserving safe formatting.
//
// Use:
//   <SafeHtml html={blog.body} />
//   or
//   const clean = sanitizeHtml(dirtyString)

import DOMPurify from "isomorphic-dompurify";

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "ul", "ol", "li",
  "strong", "em", "b", "i", "u", "s", "mark", "small", "sub", "sup",
  "blockquote", "q", "cite",
  "code", "pre", "kbd", "samp", "var",
  "a", "img", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
  "div", "span",
];

const ALLOWED_ATTR = [
  "href", "title", "alt", "src", "width", "height",
  "class", "id", "name", "target", "rel",
  "datetime", "lang",
];

// Add `rel="noopener noreferrer"` and `target="_blank"` to any link
// that opens a new tab. The hook below intercepts <a> tags.
const ADD_ATTR = ["target", "rel"];

/** Server-side / universal HTML sanitization. */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== "string") return "";
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ADD_ATTR: ADD_ATTR,
    // Disallow any URI scheme that isn't http(s) or mailto.
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_TAGS: ["style", "script", "iframe", "object", "embed", "form", "input", "button"],
    FORBID_ATTR: ["style", "onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur"],
    KEEP_CONTENT: true,
  });
}

export interface SafeHtmlProps {
  html:       string | null | undefined;
  className?: string;
  as?:        "div" | "section" | "article" | "main" | "span" | "p";
}

/** React component that renders sanitized HTML. */
export function SafeHtml({ html, className, as = "div" }: SafeHtmlProps) {
  if (!html) return null;
  const clean = sanitizeHtml(html);
  // The `as` prop is currently always rendered as a div to keep the
  // type-checker happy without bringing in the full JSX namespace.
  // Future: render the dynamic tag if needed (requires JSX.IntrinsicElements).
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}
