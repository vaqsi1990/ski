'use client';

import React from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

export default function BookingSteps() {
  const t = useTranslations('bookingSteps');

  const steps = [
    {
      key: 'step1',
      title: t('step1'),
      description: t('step1Desc'),
      image: '/images/cal.png',
    },
    {
      key: 'step2',
      title: t('step2'),
      description: t('step2Desc'),
      image: '/images/ski.png',
    },
    {
      key: 'step3',
      title: t('step3'),
      description: t('step3Desc'),
      image: '/images/return.png',
    },
  ];

  return (
    <section className="border-y border-neutral-200/80 bg-[#f6f6f4] py-12 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h2 className="text-xl font-bold text-neutral-900 sm:text-2xl">
            {t('title')}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-0 md:divide-x md:divide-neutral-200">
          {steps.map((step) => (
            <div
              key={step.key}
              className="flex items-start gap-4 md:px-8 md:first:pl-0 md:last:pr-0"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white">
                <Image
                  src={step.image}
                  alt=""
                  width={24}
                  height={24}
                  className="h-6 w-6 object-contain opacity-80"
                />
              </div>
              <div>
                <h3 className="text-base font-semibold text-neutral-900">
                  {step.title}
                </h3>
                <p className="mt-1 text-sm text-neutral-600">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
