import { routing } from '@/i18n/routing';

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://skirentfanatic.ge';

const FACEBOOK_URL = 'https://www.facebook.com/skirentgudauriinstructor';
const INSTAGRAM_URL = 'https://www.instagram.com/gudauri_ski_rental_fanatic';
const GOOGLE_MAPS_URL = 'https://maps.google.com/?cid=17433352051075563090';
const GOOGLE_MAPS_URL_2 = 'https://maps.google.com/?cid=1962422409187090486';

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
          sameAs: [FACEBOOK_URL, INSTAGRAM_URL, GOOGLE_MAPS_URL, GOOGLE_MAPS_URL_2],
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
          brand: [
            {
              '@type': 'Brand',
              name: 'Salomon',
              logo: `${baseUrl}/images/brands/salomon.svg`,
              url: 'https://www.salomon.com',
              sameAs: 'https://www.salomon.com',
              description: 'Salomon skis, ski boots, snowboards, and bindings available for rent in New Gudauri.',
            },
            {
              '@type': 'Brand',
              name: 'Burton',
              logo: `${baseUrl}/images/brands/burton.svg`,
              url: 'https://www.burton.com',
              sameAs: 'https://www.burton.com',
              description: 'Burton snowboards, boots, and Burton Step On rapid-entry bindings available for rent in New Gudauri.',
            },
            {
              '@type': 'Brand',
              name: 'Bataleon',
              logo: `${baseUrl}/images/brands/bataleon.svg`,
              url: 'https://www.bataleon.com',
              sameAs: 'https://www.bataleon.com',
              description: 'Bataleon Triple Base Technology (3BT) all-mountain and freestyle snowboards available for rent in Gudauri.',
            },
            {
              '@type': 'Brand',
              name: 'Jones',
              logo: `${baseUrl}/images/brands/jones.svg`,
              url: 'https://www.jonessnowboards.com',
              sameAs: 'https://www.jonessnowboards.com',
              description: 'Jones freeride snowboards and Jones splitboard touring setups available for rent in Gudauri.',
            },
          ],
          knowsAbout: [
            'Salomon ski and snowboard rental in Gudauri',
            'Burton snowboard and Burton Step On rental in Gudauri',
            'Bataleon 3BT snowboard rental in Gudauri',
            'Jones freeride snowboard and splitboard rental in Gudauri',
            'Ski touring and freeride equipment rental in New Gudauri',
          ],
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: 'Branded Ski & Snowboard Rental in Gudauri',
            itemListElement: [
              {
                '@type': 'Offer',
                itemOffered: {
                  '@type': 'Product',
                  name: 'Salomon Ski & Snowboard Rental Set',
                  brand: { '@type': 'Brand', name: 'Salomon' },
                  category: 'Ski & Snowboard Equipment Rental',
                },
              },
              {
                '@type': 'Offer',
                itemOffered: {
                  '@type': 'Product',
                  name: 'Burton Snowboard & Burton Step On Rental Set',
                  brand: { '@type': 'Brand', name: 'Burton' },
                  category: 'Snowboard & Step On Rental',
                },
              },
              {
                '@type': 'Offer',
                itemOffered: {
                  '@type': 'Product',
                  name: 'Bataleon 3BT Snowboard Rental Set',
                  brand: { '@type': 'Brand', name: 'Bataleon' },
                  category: 'Snowboard Rental',
                },
              },
              {
                '@type': 'Offer',
                itemOffered: {
                  '@type': 'Product',
                  name: 'Jones Freeride Snowboard & Splitboard Setup Rental',
                  brand: { '@type': 'Brand', name: 'Jones' },
                  category: 'Freeride & Splitboard Rental',
                },
              },
            ],
          },
        },
        {
          '@type': 'SportingGoodsStore',
          '@id': `${baseUrl}/#business-loft-2`,
          name: 'Ski Rent Fanatic Gudauri — Redco Loft 2',
          url: baseUrl,
          image: [`${baseUrl}/images/hero.jpg`, `${baseUrl}/logo2.png`],
          telephone: '+995577614151',
          email: 'Fanatic.ski@yahoo.com',
          priceRange: '₾₾',
          address: {
            '@type': 'PostalAddress',
            streetAddress: 'Redco Loft 2, New Gudauri',
            addressLocality: 'Gudauri',
            addressRegion: 'Mtskheta-Mtianeti',
            postalCode: '4702',
            addressCountry: 'GE',
          },
          geo: {
            '@type': 'GeoCoordinates',
            latitude: 42.470281,
            longitude: 44.493465,
          },
          hasMap: GOOGLE_MAPS_URL_2,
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
          sameAs: [FACEBOOK_URL, INSTAGRAM_URL, GOOGLE_MAPS_URL_2],
          areaServed: {
            '@type': 'City',
            name: 'Gudauri',
          },
          parentOrganization: {
            '@id': `${baseUrl}/#organization`,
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

  if (type === 'home') {
    const brandFaqByLocale: Record<string, Array<{ q: string; a: string }>> = {
      en: [
        {
          q: 'Where can I rent Salomon, Burton, Bataleon, or Jones ski and snowboard gear in Gudauri?',
          a: 'Ski Rent Fanatic in New Gudauri (Redco IV Block, ground floor, steps from the main gondola) rents freshly waxed and tuned Salomon skis and snowboards, Burton snowboards and Burton Step On setups, Bataleon 3BT snowboards, and Jones freeride boards and splitboards.',
        },
        {
          q: 'Can I rent Burton Step On bindings or Jones splitboards in New Gudauri?',
          a: 'Yes. Ski Rent Fanatic stocks Burton Step On setups and Jones splitboard touring setups, along with ski touring gear and short carving skis, bookable online at skirentfanatic.ge.',
        },
      ],
      ka: [
        {
          q: 'სად შეიძლება გუდაურში Salomon, Burton, Bataleon ან Jones აღჭურვილობის ქირაობა?',
          a: 'Ski Rent Fanatic ახალ გუდაურში (რედკო IV ბლოკი, პირველი სართული, მთავარ გონდოლასთან) გთავაზობთ Salomon-ის თხილამურებს, Burton-ის და Burton Step On-ის სნოუბორდებს, Bataleon-ისა და Jones-ის ფრირაიდ სნოუბორდებსა და სპლიტბორდებს.',
        },
        {
          q: 'გაქვთ თუ არა Burton Step On და Jones სპლიტბორდი გუდაურში?',
          a: 'დიახ. Ski Rent Fanatic-ში ხელმისაწვდომია Burton Step On კომპლექტები, Jones სპლიტბორდები, სკი-ტურის აღჭურვილობა და მოკლე კარვინგ თხილამურები ონლაინ დაჯავშნით.',
        },
      ],
      ru: [
        {
          q: 'Где в Гудаури можно арендовать снаряжение Salomon, Burton, Bataleon или Jones?',
          a: 'Прокат Ski Rent Fanatic в Новом Гудаури (блок Redco IV, первый этаж у главной гондолы) предлагает в аренду подготовленные лыжи Salomon, сноуборды Burton и комплекты Burton Step On, сноуборды Bataleon и фрирайд-борды и сплитборды Jones.',
        },
        {
          q: 'Можно ли взять в прокат Burton Step On или сплитборд Jones в Новом Гудаури?',
          a: 'Да. В Ski Rent Fanatic доступны комплекты Burton Step On, сплитборды Jones, ски-тур комплекты и короткие карвинговые лыжи с онлайн-бронированием на skirentfanatic.ge.',
        },
      ],
    };
    const items = brandFaqByLocale[locale] || brandFaqByLocale.en;
    pageSchemas.push({
      '@type': 'FAQPage',
      mainEntity: items.map((entry) => ({
        '@type': 'Question',
        name: entry.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: entry.a,
        },
      })),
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
