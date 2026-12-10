'use client';

import React, { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

const FAQ_KEYS = ['1', '2', '3', '4', '5'] as const;

export default function Faq() {
  const t = useTranslations('faq');
  const tHeader = useTranslations('header');
  const [openKey, setOpenKey] = useState<string | null>('1');

  return (
    <section className="border-t border-neutral-200/80 bg-[#fcfcfb] py-14 sm:py-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
              {t('title')}
            </h2>
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />
            <p className="mt-3 max-w-2xl text-sm text-neutral-600 sm:text-base">
              {t('subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
            <Link
              href="/items"
              className="text-[#08964c] hover:underline"
            >
              {tHeader('equipment')} →
            </Link>
            <Link
              href="/booking"
              className="rounded-lg bg-[#08964c] px-4 py-2 text-white transition-colors hover:bg-[#067a3e]"
            >
              {tHeader('bookNow')}
            </Link>
          </div>
        </div>

        <div className="space-y-3">
          {FAQ_KEYS.map((key) => {
            const isOpen = openKey === key;
            return (
              <div
                key={key}
                className="overflow-hidden rounded-xl border border-neutral-200 bg-white"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenKey(isOpen ? null : key)}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 sm:px-6 sm:text-base"
                >
                  <span>{t(`q${key}`)}</span>
                  <svg
                    className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#08964c]' : ''
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {isOpen && (
                  <div className="border-t border-neutral-100 px-5 py-4 text-sm leading-relaxed text-neutral-600 sm:px-6">
                    {t(`a${key}`)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
