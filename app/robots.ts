import type { MetadataRoute } from 'next';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://skirentfanatic.ge';

const DISALLOWED_PATHS = [
  '/api/',
  '/admin',
  '/en/admin',
  '/ka/admin',
  '/ru/admin',
  '/booking/status',
  '/en/booking/status',
  '/ka/booking/status',
  '/ru/booking/status',
  '/en/agreement',
  '/ka/agreement',
  '/ru/agreement',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'],
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: DISALLOWED_PATHS,
      },
      {
        userAgent: '*',
        allow: '/',
        disallow: DISALLOWED_PATHS,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
