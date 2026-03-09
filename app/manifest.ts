import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Citiviser Marketplace',
    short_name: 'Citiviser',
    description: 'Book Banquets, Farmhouses, and Stays with Zero Fees.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF', // Clean white background
    theme_color: '#0A4D92', // The deep blue from your logo
    icons: [
      {
        src: '/logo.png', // Assuming you saved your logo as public/logo.png
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}

