import { MetadataRoute } from 'next'

/**
 * 🌐 CITIVISER OMNISCIENT TITAN ROBOTS.TS
 * The world's most comprehensive AI, Social, and Search configuration.
 */
export default function robots(): MetadataRoute.Robots {
  // ⚡ Scalable: Updates automatically when you move to a custom domain
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://citiviser.vercel.app'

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
          '/about', '/contact', '/privacy', '/terms'
        ],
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
          '/about', '/contact', '/privacy', '/terms'
        ],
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
          '/about', '/contact', '/privacy', '/terms'
        ],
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
          '/about', '/contact', '/privacy', '/terms'
        ],
      },
      {
        // 5. THE ULTIMATE SECURITY & ADMIN FORTRESS
        // Global safety lock to block all bots from your private logic.
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin', '/admin/*',          // Host and Admin Portals
          '/api', '/api/*',              // Backend and Private routes
          '/studio', '/studio/*',        // Internal CMS/Development tools
          '/dashboard', '/dashboard/*',  // User Private accounts
          '/config/', '/build-logs/',    // System and Vercel data
          '/_next/', '/*.json$',         // Framework and Config files
          '/tmp/', '/private/'           // Temporary and Hidden folders
        ],
      },
    ],
    // 🗺️ POINT TO THE FULL SITEMAP
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}
