// components/SkipLink.tsx — Keyboard accessibility helper.
// A hidden "Skip to main content" link that becomes visible on focus.
// Without this, keyboard users have to Tab through the entire nav
// before reaching the page content. WCAG 2.1 SC 2.4.1.

export function SkipLink() {
  return (
    <a
      href="#main"
      className="
        sr-only focus:not-sr-only
        focus:absolute focus:top-2 focus:left-2 focus:z-[1000]
        focus:px-4 focus:py-2 focus:bg-blue focus:text-white
        focus:rounded-lg focus:font-bold focus:shadow-lg
        focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-blue
      "
    >
      Skip to main content
    </a>
  );
}
