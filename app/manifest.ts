import type { MetadataRoute } from 'next';

// Lets the farm PC, tablets and phones install the system as an app with its own icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Terravi Farms',
    short_name: 'Terravi',
    description: 'Terravi Farms Management System',
    start_url: '/',
    display: 'standalone',
    orientation: 'any', // tablets are used both ways, the PC is landscape
    background_color: '#eef2f4',
    theme_color: '#0b6b45',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
