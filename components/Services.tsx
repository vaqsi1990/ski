'use client';

import React from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

const SERVICE_ICONS: Record<string, React.ReactNode> = {
  service1: (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
    </svg>
  ),
  service2: (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="8" width="20" height="8" rx="4" />
      <path d="M10 16a2 2 0 0 1 4 0" />
    </svg>
  ),
  service3: (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
  service4: (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="6" />
      <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
    </svg>
  ),
  service5: (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  ),
  service6: (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  ),
};

export default function Services() {
  const t = useTranslations('services');

  const services = [
    'service1',
    'service2',
    'service3',
    'service4',
    'service5',
    'service6',
  ] as const;

  return (
    <section className="border-t border-neutral-200/80 bg-white py-14 sm:py-18">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Column */}
          <div className="lg:col-span-4">
            <h2 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
              {t('title')}
            </h2>
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />
            <p className="mt-3 text-sm leading-relaxed text-neutral-600 sm:text-base">
              {t('subtitle')}
            </p>

            <div className="relative mt-6 aspect-[16/10] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100">
              <Image
                src="/images/hero.jpg"
                alt="Ski Rent Fanatic Gudauri Shop"
                width={1600}
                height={914}
                sizes="(max-width: 1024px) 100vw, 33vw"
                className="h-full w-full object-cover object-center"
              />
            </div>
          </div>

          {/* Right Column */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
            {services.map((key) => (
              <div
                key={key}
                className="flex items-start gap-4 rounded-xl border border-neutral-200 bg-[#fcfcfb] p-5 transition-colors hover:border-[#08964c]/50 hover:bg-white"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#08964c]/10 text-[#08964c]">
                  {SERVICE_ICONS[key]}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-neutral-900">
                    {t(`${key}.title`)}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-neutral-600">
                    {t(`${key}.description`)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
