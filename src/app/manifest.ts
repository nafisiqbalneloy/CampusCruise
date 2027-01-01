import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CampusCruise', short_name: 'CampusCruise', description: 'Bike rides to and from campus with verified UIU students',
    start_url: '/', display: 'standalone', background_color: '#c4e1ea', theme_color: '#c4e1ea',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
