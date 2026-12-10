import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Ski Rent Fanatic Gudauri',
    short_name: 'Ski Rent Fanatic',
    description:
      'Ski and snowboard rental, clothing, accessories, and certified lessons in New Gudauri, Redco IV Block.',
    start_url: '/en',
    display: 'standalone',
    background_color: '#fcfcfb',
    theme_color: '#08964c',
    icons: [
      {
        src: '/logo2.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
