'use client';

import React, { useState } from 'react';
import { useTranslations } from 'next-intl';

const LOCATIONS = [
  {
    id: 'redco-iv',
    labelKey: 'location' as const,
    iframeTitle: 'Ski Rent Fanatic Gudauri — Redco IV Block',
    embedUrl:
      'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d23544.500425830145!2d44.47095743661278!3d42.468958269186786!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4045290033ec08f1%3A0xf1efb55318afbe52!2sSki%20Rent%20Fanatic!5e0!3m2!1sen!2sge!4v1766525742701!5m2!1sen!2sge',
    mapsUrl:
      'https://www.google.com/maps?cid=17433352051075563090&g_mp=CiVnb29nbGUubWFwcy5wbGFjZXMudjEuUGxhY2VzLkdldFBsYWNlEAMYASAF',
  },
  {
    id: 'redco-loft-2',
    labelKey: 'location2' as const,
    iframeTitle: 'Ski Rent Fanatic Gudauri — Redco Loft 2',
    embedUrl:
      'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d252.05896397669315!2d44.493465113549!3d42.47028059805101!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x404529c44e55801b%3A0x1b3becc8a6dce036!2sSki%20Rent%20Fanatic!5e0!3m2!1sen!2sge!4v1797965443881!5m2!1sen!2sge',
    mapsUrl: 'https://www.google.com/maps?cid=1962422409187090486',
  },
] as const;

export default function Map() {
  const t = useTranslations('footer');
  const [activeIndex, setActiveIndex] = useState(0);
  const activeLocation = LOCATIONS[activeIndex];

  return (
    <section className="border-t border-neutral-200 bg-white py-14 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          {/* Left Column */}
          <div className="flex flex-col justify-center lg:col-span-5">
            <h2 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
              {t('visitTitle')}
            </h2>
            <div className="mt-2 h-1 w-12 bg-[#08964c]" />
            <p className="mt-3 text-sm text-neutral-600 sm:text-base">
              {t('visitSubtitle')}
            </p>

            <dl className="mt-6 space-y-3 text-sm text-neutral-700">
              {LOCATIONS.map((loc, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <div key={loc.id} className="flex items-center gap-3">
                    <dt className="sr-only">{t('contact')}</dt>
                    <svg
                      className="h-4 w-4 shrink-0 text-[#08964c]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <dd>
                      <button
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        className={`cursor-pointer text-left transition-colors ${
                          isActive
                            ? 'font-semibold text-[#08964c]'
                            : 'text-neutral-700 hover:text-[#08964c]'
                        }`}
                      >
                        {t(loc.labelKey)}
                      </button>
                    </dd>
                  </div>
                );
              })}

              <div className="flex items-center gap-3">
                <dt className="sr-only">Phone</dt>
                <svg
                  className="h-4 w-4 shrink-0 text-[#08964c]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <dd>
                  <a
                    href="tel:+995577614151"
                    className="font-medium text-neutral-900 transition-colors hover:text-[#08964c]"
                  >
                    {t('phone')}
                  </a>
                </dd>
              </div>

              <div className="flex items-center gap-3">
                <dt className="sr-only">Email</dt>
                <svg
                  className="h-4 w-4 shrink-0 text-[#08964c]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <dd>
                  <a
                    href="mailto:Fanatic.ski@yahoo.com"
                    className="break-all transition-colors hover:text-[#08964c]"
                  >
                    {t('email')}
                  </a>
                </dd>
              </div>
            </dl>

            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="https://wa.me/995577614151"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[#08964c] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#067a3e]"
              >
                {t('whatsappCta')}
              </a>
              <a
                href={activeLocation.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-50"
              >
                {t('directionsCta')}
              </a>
            </div>

            <div className="mt-6 flex items-center gap-4 text-sm text-neutral-500">
              <span>{t('followUs')}</span>
              <a
                href="https://www.facebook.com/skirentgudauriinstructor"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-neutral-700 transition-colors hover:text-[#08964c]"
              >
                Facebook
              </a>
              <a
                href="https://www.instagram.com/gudauri_ski_rental_fanatic?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw=="
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-neutral-700 transition-colors hover:text-[#08964c]"
              >
                Instagram
              </a>
            </div>
          </div>

          {/* Right Column: Google Map */}
          <div className="flex flex-col gap-3 lg:col-span-7">
            <div role="tablist" className="flex flex-wrap gap-2">
              {LOCATIONS.map((loc, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveIndex(idx)}
                    className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'border-[#08964c] bg-[#08964c] text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    {t(loc.labelKey)}
                  </button>
                );
              })}
            </div>
            <div className="h-[360px] overflow-hidden rounded-xl border border-neutral-200 sm:h-[420px]">
              <iframe
                key={activeLocation.id}
                title={activeLocation.iframeTitle}
                src={activeLocation.embedUrl}
                className="h-full w-full border-0"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
