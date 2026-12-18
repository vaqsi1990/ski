import { routing } from '@/i18n/routing';
import type { Metadata } from 'next';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://skirentfanatic.ge';

export function generateHreflangTags(
  locale: string,
  path: string = '/'
): Record<string, string> {
  const pathWithoutLocale = path.startsWith('/') ? path : `/${path}`;

  const alternateLanguages: Record<string, string> = {
    'x-default': `${baseUrl}/en${pathWithoutLocale === '/' ? '' : pathWithoutLocale}`,
  };

  routing.locales.forEach((loc) => {
    alternateLanguages[loc] = `${baseUrl}/${loc}${pathWithoutLocale === '/' ? '' : pathWithoutLocale}`;
  });

  return alternateLanguages;
}

export function generateMetadataForPage(
  locale: string,
  title: string,
  description: string,
  path: string = '/',
  keywords?: string[]
): Metadata {
  const canonical = `${baseUrl}/${locale}${path === '/' ? '' : path}`;
  const ogImageUrl = `${baseUrl}/images/hero.jpg`;
  const iconUrl = '/logo2.png';

  const defaultKeywords: Record<string, string[]> = {
    en: [
      'ski rental Gudauri',
      'New Gudauri ski rental',
      'Redco IV Block ski rental',
      'snowboard rental Gudauri',
      'Salomon ski rental Gudauri',
      'Salomon snowboard Gudauri',
      'Burton snowboard rental Gudauri',
      'Burton Step On rental Gudauri',
      'Bataleon snowboard rental Gudauri',
      'Jones snowboard rental Gudauri',
      'Jones splitboard rental Gudauri',
      'ski rental near gondola Gudauri',
      'Gudauri ski instructor',
      'Gudauri ski rental prices',
      'ski equipment rental Georgia',
      'Ski Rent Fanatic',
    ],
    ka: [
      'თხილამურების გაქირავება გუდაურში',
      'სნოუბორდების გაქირავება გუდაური',
      'ახალი გუდაური თხილამურების გაქირავება',
      'რედკო IV ბლოკი თხილამურები',
      'Salomon თხილამურები გუდაურში',
      'Burton სნოუბორდი გუდაურში',
      'Burton Step On გუდაური',
      'Bataleon სნოუბორდი გუდაურში',
      'Jones სნოუბორდი და სპლიტბორდი გუდაურში',
      'სალომონი ბარტონი ბატალეონი ჯონსი გუდაური',
      'თხილამურების გაქირავება გონდოლასთან',
      'თხილამურების ინსტრუქტორი გუდაურში',
      'თხილამურების ფასები გუდაურში',
      'Ski Rent Fanatic',
    ],
    ru: [
      'прокат лыж Гудаури',
      'прокат сноубордов Гудаури',
      'Новый Гудаури прокат лыж',
      'Redco IV Блок прокат снаряжения',
      'прокат Salomon Гудаури',
      'прокат Burton Гудаури',
      'Burton Step On аренда Гудаури',
      'прокат Bataleon Гудаури',
      'прокат Jones сноуборд и сплитборд Гудаури',
      'Саломон Бертон Баталеон Джонс Гудаури',
      'прокат лыж у гондолы Гудаури',
      'инструктор по лыжам Гудаури',
      'цены на прокат лыж Гудаури',
      'Ski Rent Fanatic',
    ],
  };

  const ogAlt: Record<string, string> = {
    en: 'Ski Rent Fanatic Gudauri — New Gudauri Redco IV Block Ski & Snowboard Rental',
    ka: 'Ski Rent Fanatic გუდაური — თხილამურების და სნოუბორდების გაქირავება რედკო IV ბლოკში',
    ru: 'Ski Rent Fanatic Гудаури — прокат лыж и сноубордов в Новом Гудаури (Redco IV)',
  };

  const pageKeywords = keywords || defaultKeywords[locale] || defaultKeywords.en;

  const verification: Metadata['verification'] = {};
  if (process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION) {
    verification.google = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
  }
  if (process.env.NEXT_PUBLIC_YANDEX_VERIFICATION) {
    verification.yandex = process.env.NEXT_PUBLIC_YANDEX_VERIFICATION;
  }

  return {
    metadataBase: new URL(baseUrl),
    title,
    description,
    keywords: pageKeywords.join(', '),
    alternates: {
      languages: generateHreflangTags(locale, path),
      canonical,
    },
    openGraph: {
      title,
      description,
      locale: locale === 'ka' ? 'ka_GE' : locale === 'en' ? 'en_US' : 'ru_RU',
      alternateLocale: routing.locales
        .filter((l) => l !== locale)
        .map((l) => (l === 'ka' ? 'ka_GE' : l === 'en' ? 'en_US' : 'ru_RU')),
      url: canonical,
      images: [
        {
          url: ogImageUrl,
          width: 1600,
          height: 914,
          alt: ogAlt[locale] || ogAlt.en,
        },
      ],
      type: 'website',
      siteName: 'Ski Rent Fanatic Gudauri',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl],
    },
    icons: {
      icon: iconUrl,
      apple: iconUrl,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    ...(Object.keys(verification).length > 0 ? { verification } : {}),
  };
}
