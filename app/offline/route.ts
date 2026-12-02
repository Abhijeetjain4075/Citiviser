// app/offline/route.ts — service-worker offline fallback.
//
// It used to live at public/offline.html, which next.config.mjs's legacy
// `/:file.html → /:file` redirect rewrote to /offline — a path that had no
// route, so the offline fallback was a 404 (the service worker cached a
// redirect target that 404s). Serving it here fixes the PWA's offline path.
//
// Deliberately dependency-free HTML: it must render with no CSS/JS bundle,
// no network, and no cookies. The retry control is a plain link (not a
// `location.reload()` onclick) because `script-src-attr 'none'` in the CSP
// blocks inline event handlers — the button must work without any script.

export const dynamic = "force-static";

const HTML = `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0A4D92">
  <meta name="robots" content="noindex, nofollow">
  <title>You’re offline | Citiviser</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9; color: #0f172a; }
    main { max-width: 34rem; margin: 1rem; padding: 2rem; border: 1px solid #dbe4ef; border-radius: 1.25rem; background: #fff; box-shadow: 0 12px 40px #0a4d921a; }
    h1 { margin: 0 0 .75rem; color: #0A4D92; }
    p { line-height: 1.6; }
    a.retry { display: inline-block; margin-top: .5rem; padding: .8rem 1.1rem; border-radius: .75rem; background: #0A4D92; color: #fff; font-weight: 700; text-decoration: none; }
    a { color: #0A4D92; }
  </style>
</head>
<body>
  <main>
    <h1>You’re offline</h1>
    <p>Citiviser needs an internet connection to browse listings, request a quote, contact a host, or submit payment information.</p>
    <p>No booking or payment details are stored for offline use. Reconnect and try again.</p>
    <a class="retry" href="/">Try again</a>
  </main>
</body>
</html>
`;

export function GET() {
  return new Response(HTML, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=31536000",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
