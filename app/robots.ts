import { MetadataRoute } from 'next'
import { getBaseUrl } from "@/lib/site";

/**
 * 🌐 CITIVISER OMNISCIENT TITAN ROBOTS.TS
 * The world's most comprehensive AI, Social, and Search configuration.
 */
export default function robots(): MetadataRoute.Robots {
  // ⚡ Scalable: Updates automatically when you move to a custom domain
  const baseUrl = getBaseUrl();

  // ── CRAWL-BUDGET DISCIPLINE (the Airbnb pattern) ──────────────────────────
  // Every crawlable URL must earn its place. Transactional, dashboard, and
  // capability-URL surfaces are sealed from ALL bots:
  //   • /guest, /preferences, /notification — personalized dashboards (no
  //     SEO value, private data risk if cached)
  //   • /host/bookings, /host/listings, /host/quote/* — host CRM (auth-walled;
  //     the /host ACQUISITION landing stays indexable like Airbnb's host pages)
  //   • /booking/* — checkout flow (auth-walled, dynamic per lead)
  //   • /track/* — capability URLs (the leadId IS a secret; indexing it
  //     partially defeats its unguessability)
  //   • /auth/*, /blog/write — flow scaffolding and the editor (zero index value)
  const APP_SURFACE_DISALLOW = [
    '/guest', '/guest/*',
    '/user', '/user/*',
    '/host/bookings', '/host/bookings/*',
    '/host/listings', '/host/listings/*',
    '/host/quote', '/host/quote/*',
    '/booking', '/booking/*',
    '/track', '/track/*',
    '/preferences',
    '/notification',
    '/auth', '/auth/*',
    '/blog/write',
  ]

  return {
    rules: [
      {
        // 1. THE AI SEARCH & CONVERSATIONAL ELITE
        // Priority bots that put Citiviser links directly into AI chat answers.
        userAgent: [
          'OAI-SearchBot', 'Google-InspectionTool', 'Bingbot', 'PerplexityBot',
          'YouBot', 'xAI-Bot', 'xAI-Grok', 'GrokBot', 'Grok-DeepSearch',
          'PhindBot', 'AndiBot', 'Bravebot', 'ChatGPT-User', 'SearchGPT'
        ],
        allow: [
          '/', '/venues', '/venues/*', '/blog', '/blog/*',
          '/about', '/contact', '/privacy', '/terms', '/host', '/help-center', '/announcements', '/sitemap.xml', '/feed.xml', '/atom.xml'
        ],
        disallow: APP_SURFACE_DISALLOW,
      },
      {
        // 2. THE FOUNDATIONAL LLM & SLM TRAINERS
        // These feed the "Brains" of the next-gen AI models.
        userAgent: [
          'GPTBot', 'ClaudeBot', 'Claude-SearchBot', 'CCBot', 'Meta-ExternalAgent',
          'Anthropic-ai', 'Cohere-ai', 'ImagesiftBot', 'Amazonbot', 'bedrockbot',
          'Omgili', 'Applebot-Extended', 'iask-bot', 'TencentBot', 'ByteSpider'
        ],
        allow: [
          '/', '/venues', '/venues/*', '/blog', '/blog/*',
          '/about', '/contact', '/privacy', '/terms', '/host', '/help-center', '/announcements', '/sitemap.xml', '/feed.xml', '/atom.xml'
        ],
        disallow: APP_SURFACE_DISALLOW,
      },
      {
        // 3. THE GLOBAL SOCIAL & MESSAGING PREVIEWERS
        // Every major social network on Earth to ensure your links look premium.
        userAgent: [
          // Meta / WhatsApp / Instagram
          'facebookexternalhit', 'Facebot', 'WhatsApp', 'Instagram',
          // X / LinkedIn / Discord / Slack
          'Twitterbot', 'LinkedInBot', 'Discordbot', 'Slackbot',
          // Messaging & Apps
          'TelegramBot', 'LineBot', 'ViberBot', 'SnapchatAds',
          // Visual & Curation
          'Pinterestbot', 'FlipboardProxy', 'Tumblr', 'Mastodon'
        ],
        allow: [
          '/', '/venues', '/venues/*', '/blog', '/blog/*',
          '/about', '/contact', '/privacy', '/terms', '/host', '/help-center', '/announcements', '/sitemap.xml', '/feed.xml', '/atom.xml'
        ],
        disallow: APP_SURFACE_DISALLOW,
      },
      {
        // 4. THE GLOBAL SEARCH & SYSTEM CRAWLERS
        // Traditional SEO and platform integration.
        userAgent: [
          'Googlebot', 'Googlebot-Image', 'Googlebot-Video', 'Applebot',
          'DuckDuckBot', 'YandexBot', 'Baiduspider', 'NaverBot', 'SeznamBot',
          'Ecosia Bot', 'Qwantify', 'MojeekBot'
        ],
        allow: [
          '/', '/venues', '/venues/*', '/blog', '/blog/*',
          '/about', '/contact', '/privacy', '/terms', '/host', '/help-center', '/announcements', '/sitemap.xml', '/feed.xml', '/atom.xml'
        ],
        disallow: APP_SURFACE_DISALLOW,
      },
      {
        // 5. THE ULTIMATE SECURITY & ADMIN FORTRESS
        // Global safety lock to block all bots from your private logic.
        userAgent: '*',
        // Keep discovery endpoints explicitly crawlable for generic user agents too.
        allow: ['/', '/sitemap.xml', '/feed.xml', '/atom.xml'],
        disallow: [
          '/admin', '/admin/*',          // Host and Admin Portals
          '/api', '/api/*',              // Backend and Private routes
          '/studio', '/studio/*',        // Internal CMS/Development tools
          '/dashboard', '/dashboard/*',  // User Private accounts
          '/config/', '/build-logs/',    // System and Vercel data
          '/_next/', '/*.json$',         // Framework and Config files
          '/tmp/', '/private/',          // Temporary and Hidden folders
          ...APP_SURFACE_DISALLOW        // Same app-surface sealing for unknown bots
        ],
      },
    ],
    // 🗺️ Advertise the XML sitemap; RSS remains a crawlable feed, not a Sitemap directive.
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}