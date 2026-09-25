// lib/sanitizePure.ts — dependency-free allowlist HTML sanitizer.
//
// WHY THIS EXISTS (verified live 2026-09-25): isomorphic-dompurify's jsdom
// chain throws ERR_REQUIRE_ESM (@exodus/bytes) inside the Vercel production
// runtime, 500ing every page that sanitizes at render. A sanitizer must NEVER
// be able to crash a page, so this module has zero dependencies (pure regex
// + string ops) and can never throw — any internal failure degrades to
// tag-stripped text.
//
// RULES mirror the old DOMPurify config: allowlisted tags/attrs only,
// https/http/mailto URIs only, active elements (script/style/iframe/...)
// removed WITH their content, everything else unwrapped (content kept).

const ALLOWED_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "ul", "ol", "li",
  "strong", "em", "b", "i", "u", "s", "mark", "small", "sub", "sup",
  "blockquote", "q", "cite",
  "code", "pre", "kbd", "samp", "var",
  "a", "img", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
  "div", "span",
]);

const ALLOWED_ATTR = new Set([
  "href", "title", "alt", "src", "width", "height",
  "class", "id", "name", "target", "rel",
  "datetime", "lang",
]);

// Active content: drop tag AND everything inside it.
const DROP_CONTENT_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "form",
  "input", "button", "textarea", "select", "option",
  "link", "meta", "base", "title", "noscript", "template",
]);

const SAFE_URI = /^(?:https?:|mailto:)/i;

function cleanAttrs(tagName: string, rawAttrs: string): string {
  const out: string[] = [];
  const re = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawAttrs)) !== null) {
    const name = m[1].toLowerCase();
    if (!ALLOWED_ATTR.has(name)) continue;
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    if ((name === "href" || name === "src") && !SAFE_URI.test(value.trim())) {
      continue;
    }
    const escaped = value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    out.push(`${name}="${escaped}"`);
  }
  // External links always get opener protection.
  if (tagName === "a" && !out.some((a) => a.startsWith("rel="))) {
    out.push('rel="noopener noreferrer"');
  }
  return out.length > 0 ? " " + out.join(" ") : "";
}

export function sanitizePure(dirty: string | null | undefined): string {
  try {
    if (!dirty || typeof dirty !== "string") return "";
    let html = dirty;
    // Strip comments, doctypes, processing instructions, CDATA wrappers.
    html = html.replace(/<!--[\s\S]*?-->/g, "");
    html = html.replace(/<![^>]*>/g, "");
    html = html.replace(/<\?[\s\S]*?\?>/g, "");
    // Drop active elements with their content (non-greedy, case-insensitive).
    for (const tag of DROP_CONTENT_TAGS) {
      const re = new RegExp(
        `<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>|<${tag}\\b[^>]*\\/?>`,
        "gi"
      );
      html = html.replace(re, "");
    }
    // Unwrap or rebuild every remaining tag.
    html = html.replace(/<\/?([a-zA-Z0-9]+)([^<>]*)>/g, (full, name, attrs) => {
      const tag = String(name).toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";
      if (full.startsWith("</")) return `</${tag}>`;
      const selfClose =
        tag === "br" || tag === "hr" || tag === "img" ? " /" : "";
      return `<${tag}${cleanAttrs(tag, attrs || "")}${selfClose}>`;
    });
    return html;
  } catch {
    try {
      return String(dirty).replace(/<[^>]*>/g, " ");
    } catch {
      return "";
    }
  }
}
