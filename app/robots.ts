import type { MetadataRoute } from 'next';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://skirentfanatic.ge';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/admin', '/en/admin', '/ka/admin', '/ru/admin'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
