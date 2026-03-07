import { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: '/admin/', // Optional: Keep your admin dashboard private
    },
    sitemap: 'https://citiviser.vercel.app/sitemap.xml',
  }
}
