'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface WeatherData {
  current: {
    temp_c: number;
    feelslike_c: number;
    humidity: number;
    wind_kph: number;
    condition: {
      text: string;
      icon: string;
      category?: string;
    };
  };
  location?: {
    name?: string;
  };
}

function WeatherCategoryIcon({ category }: { category?: string }) {
  if (category === 'snow') {
    return (
      <svg
        className="h-7 w-7 text-[#08964c]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="2" x2="22" y1="12" y2="12" />
        <line x1="12" x2="12" y1="2" y2="22" />
        <path d="m20 16-4-4 4-4" />
        <path d="m4 8 4 4-4 4" />
        <path d="m16 4-4 4-4-4" />
        <path d="m8 20 4-4 4 4" />
      </svg>
    );
  }

  if (category === 'clear') {
    return (
      <svg
        className="h-7 w-7 text-[#08964c]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="m4.93 4.93 1.41 1.41" />
        <path d="m17.66 17.66 1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
        <path d="m6.34 17.66-1.41 1.41" />
        <path d="m19.07 4.93-1.41 1.41" />
      </svg>
    );
  }

  if (category === 'rain') {
    return (
      <svg
        className="h-7 w-7 text-[#08964c]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
        <path d="M16 14v6" />
        <path d="M8 14v6" />
        <path d="M12 16v6" />
      </svg>
    );
  }

  if (category === 'storm') {
    return (
      <svg
        className="h-7 w-7 text-[#08964c]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973" />
        <path d="m13 12-3 5h4l-3 5" />
      </svg>
    );
  }

  return (
    <svg
      className="h-7 w-7 text-[#08964c]"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
    </svg>
  );
}

export default function Weather() {
  const t = useTranslations('weather');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadWeather() {
      try {
        const res = await fetch('/api/weather');
        if (!res.ok) {
          throw new Error('Failed to load weather');
        }
        const data: WeatherData = await res.json();
        if (!data?.current) {
          throw new Error('Invalid weather payload');
        }
        if (active) {
          setWeather(data);
        }
      } catch {
        if (active) {
          setFailed(true);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadWeather();
    return () => {
      active = false;
    };
  }, []);

  if (failed) {
    return null;
  }

  const iconUrl = weather?.current?.condition?.icon
    ? weather.current.condition.icon.startsWith('//')
      ? `https:${weather.current.condition.icon}`
      : weather.current.condition.icon
    : '';

  return (
    <section className="border-b border-neutral-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        {loading ? (
          <div className="flex h-8 items-center justify-between gap-4">
            <div className="h-4 w-56 animate-pulse rounded bg-neutral-100" />
            <div className="hidden h-4 w-64 animate-pulse rounded bg-neutral-100 sm:block" />
          </div>
        ) : weather ? (
          <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-neutral-700">
            <div className="flex flex-wrap items-center gap-2.5">
              {iconUrl ? (
                <img
                  src={iconUrl}
                  alt={weather.current.condition.text}
                  className="h-8 w-8 object-contain"
                />
              ) : (
                <WeatherCategoryIcon category={weather.current.condition.category} />
              )}
              <span className="font-medium text-neutral-500">
                {t('title')}:
              </span>
              <span className="text-base font-bold text-neutral-900">
                {Math.round(weather.current.temp_c)}°{t('celsius')}
              </span>
              <span className="text-neutral-600">
                {weather.current.condition.text}
              </span>
            </div>

            <div className="flex flex-wrap items-center divide-x divide-neutral-200 text-xs sm:text-sm">
              <span className="pr-3 sm:pr-4">
                <span className="text-neutral-500">{t('feelsLike')}:</span>{' '}
                <strong className="font-semibold text-neutral-900">
                  {Math.round(weather.current.feelslike_c)}°{t('celsius')}
                </strong>
              </span>
              <span className="px-3 sm:px-4">
                <span className="text-neutral-500">{t('wind')}:</span>{' '}
                <strong className="font-semibold text-neutral-900">
                  {Math.round(weather.current.wind_kph)} {t('windUnit')}
                </strong>
              </span>
              <span className="pl-3 sm:pl-4">
                <span className="text-neutral-500">{t('humidity')}:</span>{' '}
                <strong className="font-semibold text-neutral-900">
                  {weather.current.humidity}%
                </strong>
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
