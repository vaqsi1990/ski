import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://skirentfanatic.ge';

const pages: Array<{
  path: string;
  priority: number;
  changeFrequency: 'daily' | 'weekly' | 'monthly';
}> = [
  { path: '', priority: 1.0, changeFrequency: 'daily' },
  { path: '/items', priority: 0.9, changeFrequency: 'daily' },
  { path: '/live', priority: 0.8, changeFrequency: 'daily' },
  { path: '/lessons', priority: 0.9, changeFrequency: 'weekly' },
  { path: '/booking', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/questions', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/about', priority: 0.7, changeFrequency: 'monthly' },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];
  const lastModified = new Date();

  for (const page of pages) {
    const languages: Record<string, string> = {
      'x-default': `${baseUrl}/en${page.path}`,
    };
    for (const loc of routing.locales) {
      languages[loc] = `${baseUrl}/${loc}${page.path}`;
    }

    for (const locale of routing.locales) {
      entries.push({
        url: `${baseUrl}/${locale}${page.path}`,
        lastModified,
        changeFrequency: page.changeFrequency,
        priority: page.priority,
        alternates: {
          languages,
        },
      });
    }
  }

  return entries;
}
