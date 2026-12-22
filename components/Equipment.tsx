'use client';

import React from 'react';
import Image from 'next/image';
import { Link, usePathname } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';

function formatCardTitle(title: string) {
  const parts = title.split('/');
  if (parts.length <= 1) return title;
  return parts.map((part, idx) => (
    <React.Fragment key={idx}>
      {idx > 0 && (
        <>
          /<wbr />
        </>
      )}
      {part}
    </React.Fragment>
  ));
}

export default function Equipment() {
  const t = useTranslations('equipment');
  const pathname = usePathname();
  const isItemsPage = pathname === '/items';

  const cards = [
    {
      key: 'skis',
      title: t('items.skis.name'),
      image: '/images/skii2.png',
      href: '/booking?type=SKI',
    },
    {
      key: 'accessories',
      title: t('items.accessories.name'),
      image: '/images/servacces.png',
      href: '/booking?type=ACCESSORY',
    },
    {
      key: 'lessons',
      title: t('items.lessons.name'),
      image: '/images/servless.png',
      href: '/lessons',
    },
    {
      key: 'vehicles',
      title: t('items.snowboards.name'),
      image: '/images/servcars.png',
      href: '/booking?type=VEHICLES',
    },
  ];

  return (
    <section className="py-14 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
              {isItemsPage ? t('booking') : t('title')}
            </h2>
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />
          </div>

          {!isItemsPage && (
            <p className="max-w-md text-sm text-neutral-600 sm:text-base">
              {t('subtitle')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <Link
              key={card.key}
              href={card.href}
              style={{ position: 'relative', overflow: 'hidden' }}
              className="group relative block aspect-[5/7] overflow-hidden rounded-2xl bg-neutral-200 shadow-sm transition-shadow duration-300 hover:shadow-md"
            >
              <Image
                src={card.image}
                alt={card.title}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                className="object-cover object-center transition-transform duration-500 group-hover:scale-105"
              />

              <div className="absolute inset-0 bg-neutral-900/20" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />

              <div className="absolute inset-x-0 bottom-0 flex flex-col items-start p-5 sm:p-6">
                <h3 className="text-xl font-bold leading-snug text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
                  {formatCardTitle(card.title)}
                </h3>

                <span className="mt-3.5 inline-flex items-center gap-2 rounded-xl bg-[#43b97f] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors duration-200 group-hover:bg-[#36a26c]">
                  <span>{t('viewMore')}</span>
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
