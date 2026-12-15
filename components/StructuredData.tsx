import { routing } from '@/i18n/routing';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://skirentfanatic.ge';

const FACEBOOK_URL = 'https://www.facebook.com/skirentgudauriinstructor';
const INSTAGRAM_URL = 'https://www.instagram.com/gudauri_ski_rental_fanatic';
const GOOGLE_MAPS_URL = 'https://maps.google.com/?cid=17433352051075563090';

export interface FaqSchemaItem {
  question: string;
  answer: string;
}

interface StructuredDataProps {
  locale: string;
  type?: 'home' | 'booking' | 'items' | 'about' | 'lessons' | 'questions' | 'live';
  scope?: 'global' | 'page';
  faqItems?: FaqSchemaItem[];
}

function getPageName(loc: string, pageType: string): string {
  const names: Record<string, Record<string, string>> = {
    booking: {
      en: 'Booking',
      ka: 'დაჯავშნა',
      ru: 'Бронирование',
    },
    items: {
      en: 'Prices',
      ka: 'ფასების სია',
      ru: 'Цены',
    },
    about: {
      en: 'About Us',
      ka: 'ჩვენს შესახებ',
      ru: 'О нас',
    },
    lessons: {
      en: 'Lessons',
      ka: 'გაკვეთილები',
      ru: 'Уроки',
    },
    questions: {
      en: 'FAQ',
      ka: 'ხშირად დასმული კითხვები',
      ru: 'Частые вопросы',
    },
    live: {
      en: 'Live Camera',
      ka: 'ლაივ კამერა',
      ru: 'Онлайн камера',
    },
  };
  return names[pageType]?.[loc] || pageType;
}

export default function StructuredData({
  locale,
  type = 'home',
  scope = 'page',
  faqItems,
}: StructuredDataProps) {
  if (scope === 'global') {
    const globalDescription =
      locale === 'ka'
        ? 'თხილამურების, სნოუბორდების, ტანსაცმლის გაქირავება და ინსტრუქტორების გაკვეთილები ახალ გუდაურში, რედკო IV ბლოკში'
        : locale === 'ru'
        ? 'Прокат лыж, сноубордов, экипировки и уроки с инструкторами в Новом Гудаури, Redco IV Блок'
        : 'Ski and snowboard rental, winter clothing, accessories, and certified lessons in New Gudauri, Redco IV Block';

    const globalGraph = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${baseUrl}/#organization`,
          name: 'Ski Rent Fanatic',
          url: baseUrl,
          logo: `${baseUrl}/logo2.png`,
          description: globalDescription,
          sameAs: [FACEBOOK_URL, INSTAGRAM_URL, GOOGLE_MAPS_URL],
          contactPoint: {
            '@type': 'ContactPoint',
            telephone: '+995577614151',
            email: 'Fanatic.ski@yahoo.com',
            contactType: 'Customer Service',
            availableLanguage: ['Georgian', 'English', 'Russian'],
          },
        },
        {
          '@type': 'SportingGoodsStore',
          '@id': `${baseUrl}/#business`,
          name: 'Ski Rent Fanatic Gudauri',
          url: baseUrl,
          image: [`${baseUrl}/images/hero.jpg`, `${baseUrl}/logo2.png`],
          telephone: '+995577614151',
          email: 'Fanatic.ski@yahoo.com',
          priceRange: '₾₾',
          address: {
            '@type': 'PostalAddress',
            streetAddress: 'Redco IV Block, New Gudauri',
            addressLocality: 'Gudauri',
            addressRegion: 'Mtskheta-Mtianeti',
            postalCode: '4702',
            addressCountry: 'GE',
          },
          geo: {
            '@type': 'GeoCoordinates',
            latitude: 42.468958,
            longitude: 44.470957,
          },
          hasMap: GOOGLE_MAPS_URL,
          openingHoursSpecification: [
            {
              '@type': 'OpeningHoursSpecification',
              dayOfWeek: [
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday',
              ],
              opens: '09:00',
              closes: '18:00',
            },
          ],
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: 4.9,
            reviewCount: 571,
            bestRating: 5,
            worstRating: 1,
          },
          sameAs: [FACEBOOK_URL, INSTAGRAM_URL, GOOGLE_MAPS_URL],
          areaServed: {
            '@type': 'City',
            name: 'Gudauri',
          },
        },
        {
          '@type': 'WebSite',
          '@id': `${baseUrl}/#website`,
          name: 'Ski Rent Fanatic Gudauri',
          url: baseUrl,
          inLanguage: routing.locales,
          publisher: {
            '@id': `${baseUrl}/#organization`,
          },
        },
      ],
    };

    return (
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(globalGraph) }}
      />
    );
  }

  const currentUrl = `${baseUrl}/${locale}${type === 'home' ? '' : `/${type}`}`;
  const pageSchemas: Record<string, unknown>[] = [];

  if (type !== 'home') {
    pageSchemas.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name:
            locale === 'ka' ? 'მთავარი' : locale === 'ru' ? 'Главная' : 'Home',
          item: `${baseUrl}/${locale}`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: getPageName(locale, type),
          item: currentUrl,
        },
      ],
    });
  }

  if (type === 'questions' && faqItems && faqItems.length > 0) {
    pageSchemas.push({
      '@type': 'FAQPage',
      mainEntity: faqItems.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  if (type === 'items') {
    pageSchemas.push({
      '@type': 'OfferCatalog',
      name: 'Ski Rent Fanatic Gudauri Rental Price List',
      url: currentUrl,
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Ski Set Rental (Standard)',
          },
          price: '50',
          priceCurrency: 'GEL',
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Snowboard Set Rental (Standard)',
          },
          price: '70',
          priceCurrency: 'GEL',
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Kids Ski Set Rental',
          },
          price: '40',
          priceCurrency: 'GEL',
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Ski Clothing Rental (Jacket or Pants)',
          },
          price: '20',
          priceCurrency: 'GEL',
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Ski Accessories Rental (Helmet, Goggles, Gloves, Poles)',
          },
          price: '10',
          priceCurrency: 'GEL',
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Private Ski or Snowboard Lesson (1 Hour)',
          },
          price: '120',
          priceCurrency: 'GEL',
        },
      ],
    });
  }

  if (type === 'lessons') {
    pageSchemas.push({
      '@type': 'Service',
      serviceType: 'Ski and Snowboard Lessons in Gudauri',
      provider: {
        '@id': `${baseUrl}/#business`,
      },
      areaServed: {
        '@type': 'City',
        name: 'Gudauri',
      },
      offers: {
        '@type': 'Offer',
        price: '120',
        priceCurrency: 'GEL',
      },
    });
  }

  if (type === 'booking') {
    pageSchemas.push({
      '@type': 'Service',
      serviceType: 'Online Ski and Snowboard Equipment Rental Booking in Gudauri',
      provider: {
        '@id': `${baseUrl}/#business`,
      },
      areaServed: {
        '@type': 'City',
        name: 'Gudauri',
      },
    });
  }

  if (pageSchemas.length === 0) {
    return null;
  }

  const pageGraph = {
    '@context': 'https://schema.org',
    '@graph': pageSchemas,
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(pageGraph) }}
    />
  );
}
