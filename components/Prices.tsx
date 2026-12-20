'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

export type CurrencyCode = 'GEL' | 'EUR' | 'USD' | 'RUB';

export interface CurrencyRate {
  code: CurrencyCode;
  symbol: string;
  quantity: number;
  rate: number;
  gelPerUnit: number;
}

export interface ExchangeRatesResponse {
  source: string;
  date: string;
  rates: Record<CurrencyCode, CurrencyRate>;
}

export const CURRENCY_BUTTONS: { code: CurrencyCode; label: string }[] = [
  { code: 'GEL', label: 'GEL ₾' },
  { code: 'EUR', label: 'EUR €' },
  { code: 'USD', label: 'USD $' },
  { code: 'RUB', label: 'RUB ₽' },
];

export function formatNbgDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}.${month}.${year}`;
}

export function formatConvertedAmount(
  gelAmount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, CurrencyRate> | null
): string {
  if (currency === 'GEL' || !rates?.[currency]) {
    return `${gelAmount} ₾`;
  }
  const converted = gelAmount / rates[currency].gelPerUnit;
  if (currency === 'USD') return `$${converted.toFixed(2)}`;
  if (currency === 'EUR') return `€${converted.toFixed(2)}`;
  return `${Math.round(converted).toLocaleString('en-US')} ₽`;
}

export function convertPriceString(
  rawPrice: string,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, CurrencyRate> | null
): string {
  if (currency === 'GEL' || !rates?.[currency]) {
    return rawPrice;
  }

  const matches = rawPrice.match(/\d+(?:[.,]\d+)?/g);
  if (!matches || matches.length === 0) {
    return rawPrice;
  }

  const values = matches
    .map((s) => parseFloat(s.replace(',', '.')) / rates[currency].gelPerUnit)
    .filter((n) => Number.isFinite(n));

  if (values.length === 0) return rawPrice;

  if (currency === 'USD') {
    return values.length >= 2
      ? `$${values[0].toFixed(2)}–${values[1].toFixed(2)}`
      : `$${values[0].toFixed(2)}`;
  }

  if (currency === 'EUR') {
    return values.length >= 2
      ? `€${values[0].toFixed(2)}–${values[1].toFixed(2)}`
      : `€${values[0].toFixed(2)}`;
  }

  return values.length >= 2
    ? `${Math.round(values[0]).toLocaleString('en-US')}–${Math.round(values[1]).toLocaleString('en-US')} ₽`
    : `${Math.round(values[0]).toLocaleString('en-US')} ₽`;
}

type CategoryId =
  | 'all'
  | 'ski'
  | 'snowboard'
  | 'clothing'
  | 'accessories'
  | 'repair'
  | 'lessons';

interface PriceListRecord {
  id: string;
  itemKey: string;
  type: string;
  includes: string;
  price: string;
}

interface CatalogItemDef {
  itemKey: string;
  defaultPrice: string;
  defaultIncludes: string;
  isSet?: boolean;
  tier?: 'standard' | 'professional';
}

interface CategoryGroupDef {
  id: Exclude<CategoryId, 'all'>;
  titleKey: string;
  descKey: string;
  bookingHref: string;
  unitKey: 'perDay' | 'perHour' | 'perService';
  showIncludes: boolean;
  items: CatalogItemDef[];
}

const KNOWN_INCLUDE_KEYS = new Set([
  'includesSkiBootsPoles',
  'includesSkiOnly',
  'includesBootsOnly',
  'includesBoardBoots',
  'includesBoardOnly',
  'accessory',
  'clothes',
  'forSnow',
  'forOnePerson',
  'repairIncludes',
]);

const CATEGORY_GROUPS: CategoryGroupDef[] = [
  {
    id: 'ski',
    titleKey: 'categorySki',
    descKey: 'categorySkiDesc',
    bookingHref: '/booking?type=SKI',
    unitKey: 'perDay',
    showIncludes: true,
    items: [
      {
        itemKey: 'skiSetStandard',
        defaultPrice: '50 ₾',
        defaultIncludes: 'includesSkiBootsPoles',
        isSet: true,
        tier: 'standard',
      },
      {
        itemKey: 'skiSetProfessional',
        defaultPrice: '60-150 ₾',
        defaultIncludes: 'includesSkiBootsPoles',
        isSet: true,
        tier: 'professional',
      },
      {
        itemKey: 'skiSetKidsStandard',
        defaultPrice: '40 ₾',
        defaultIncludes: 'includesSkiBootsPoles',
        isSet: true,
        tier: 'standard',
      },
      {
        itemKey: 'skiStandard',
        defaultPrice: '40 ₾',
        defaultIncludes: 'includesSkiOnly',
        tier: 'standard',
      },
      {
        itemKey: 'skiProfessional',
        defaultPrice: '70 ₾',
        defaultIncludes: 'includesSkiOnly',
        tier: 'professional',
      },
      {
        itemKey: 'skiBootsStandard',
        defaultPrice: '30 ₾',
        defaultIncludes: 'includesBootsOnly',
        tier: 'standard',
      },
    ],
  },
  {
    id: 'snowboard',
    titleKey: 'categorySnowboard',
    descKey: 'categorySnowboardDesc',
    bookingHref: '/booking?type=SKI',
    unitKey: 'perDay',
    showIncludes: true,
    items: [
      {
        itemKey: 'snowboardSetStandard',
        defaultPrice: '70 ₾',
        defaultIncludes: 'includesBoardBoots',
        isSet: true,
        tier: 'standard',
      },
      {
        itemKey: 'snowboardSetProfessional',
        defaultPrice: '90-150 ₾',
        defaultIncludes: 'includesBoardBoots',
        isSet: true,
        tier: 'professional',
      },
      {
        itemKey: 'snowboardSetKidsStandard',
        defaultPrice: '60 ₾',
        defaultIncludes: 'includesBoardBoots',
        isSet: true,
        tier: 'standard',
      },
      {
        itemKey: 'boardStandard',
        defaultPrice: '50 ₾',
        defaultIncludes: 'includesBoardOnly',
        tier: 'standard',
      },
      {
        itemKey: 'boardProfessional',
        defaultPrice: '70 ₾',
        defaultIncludes: 'includesBoardOnly',
        tier: 'professional',
      },
      {
        itemKey: 'snowboardBootsStandard',
        defaultPrice: '40 ₾',
        defaultIncludes: 'includesBootsOnly',
        tier: 'standard',
      },
    ],
  },
  {
    id: 'clothing',
    titleKey: 'categoryClothing',
    descKey: 'categoryClothingDesc',
    bookingHref: '/booking?type=ACCESSORY',
    unitKey: 'perDay',
    showIncludes: false,
    items: [
      {
        itemKey: 'jacket',
        defaultPrice: '20 ₾',
        defaultIncludes: 'clothes',
      },
      {
        itemKey: 'pants',
        defaultPrice: '20 ₾',
        defaultIncludes: 'clothes',
      },
    ],
  },
  {
    id: 'accessories',
    titleKey: 'categoryAccessories',
    descKey: 'categoryAccessoriesDesc',
    bookingHref: '/booking?type=ACCESSORY',
    unitKey: 'perDay',
    showIncludes: false,
    items: [
      {
        itemKey: 'helmetStandard',
        defaultPrice: '10 ₾',
        defaultIncludes: 'accessory',
      },
      {
        itemKey: 'gogglesStandard',
        defaultPrice: '10 ₾',
        defaultIncludes: 'accessory',
      },
      {
        itemKey: 'glovesStandard',
        defaultPrice: '10 ₾',
        defaultIncludes: 'accessory',
      },
      {
        itemKey: 'sledge',
        defaultPrice: '30 ₾',
        defaultIncludes: 'forSnow',
      },
    ],
  },
  {
    id: 'repair',
    titleKey: 'categoryRepair',
    descKey: 'categoryRepairDesc',
    bookingHref: '/booking?type=REPAIR_SERVICE',
    unitKey: 'perService',
    showIncludes: true,
    items: [
      {
        itemKey: 'repairService',
        defaultPrice: '120 ₾',
        defaultIncludes: 'repairIncludes',
      },
    ],
  },
  {
    id: 'lessons',
    titleKey: 'categoryLessons',
    descKey: 'categoryLessonsDesc',
    bookingHref: '/lessons',
    unitKey: 'perHour',
    showIncludes: false,
    items: [
      {
        itemKey: 'instructor',
        defaultPrice: '120 ₾',
        defaultIncludes: 'forOnePerson',
      },
    ],
  },
];

const TIER_SUFFIX_REGEX =
  /\s*\((Standard|Professional|სტანდარტული|პროფესიონალური|Стандартный|Стандартные|Стандартная|Профессиональный|Профессиональные|Профессиональная)\)\s*$/;

function stripTierParenthesis(label: string): string {
  return label.replace(TIER_SUFFIX_REGEX, '').trim();
}

function CategoryIcon({ id }: { id: Exclude<CategoryId, 'all'> }) {
  if (id === 'ski') {
    return (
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
        <path d="M4 20 19 5" />
        <path d="M5 4 20 19" />
        <path d="M16 4h3v3" />
        <path d="M8 20H5v-3" />
      </svg>
    );
  }

  if (id === 'snowboard') {
    return (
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
        <rect
          x="3"
          y="9"
          width="18"
          height="6"
          rx="3"
          transform="rotate(-35 12 12)"
        />
        <circle cx="9.5" cy="13.5" r="0.8" fill="currentColor" />
        <circle cx="14.5" cy="10.5" r="0.8" fill="currentColor" />
      </svg>
    );
  }

  if (id === 'clothing') {
    return (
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
        <path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" />
      </svg>
    );
  }

  if (id === 'accessories') {
    return (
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
        <path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a4 4 0 0 1-4 4h-1.2a2 2 0 0 1-1.7-.95l-.8-1.3a1.5 1.5 0 0 0-2.6 0l-.8 1.3A2 2 0 0 1 8.2 18H7a4 4 0 0 1-4-4V9Z" />
      </svg>
    );
  }

  if (id === 'repair') {
    return (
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
    );
  }

  return (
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
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c3 3 9 3 12 0v-5" />
    </svg>
  );
}

export function NbgCurrencyBar({
  currency,
  onChange,
  exchangeData,
  className = 'mt-6 flex flex-col items-center',
}: {
  currency: CurrencyCode;
  onChange: (code: CurrencyCode) => void;
  exchangeData: ExchangeRatesResponse | null;
  className?: string;
}) {
  const t = useTranslations('prices');
  const formattedDate = formatNbgDate(exchangeData?.date);

  return (
    <div className={className}>
      <div
        role="group"
        aria-label={t('currencyLabel')}
        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs"
      >
        {CURRENCY_BUTTONS.map((btn) => {
          const isActive = currency === btn.code;
          const isDisabled = btn.code !== 'GEL' && !exchangeData;
          return (
            <button
              key={btn.code}
              type="button"
              disabled={isDisabled}
              onClick={() => onChange(btn.code)}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
                isActive
                  ? 'bg-[#08964c] text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {exchangeData && (
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[14px] md:text-[16px] text-slate-500">
          <span className="md:text-[16px] text-[14px] text-slate-600">
            {t('nbgRateLabel')}:
           
          </span>
          <span className="tabular-nums">
            1 USD = {exchangeData.rates.USD.rate.toFixed(4)} ₾
          </span>
          <span aria-hidden="true" className="text-slate-300">
            •
          </span>
          <span className="tabular-nums">
            1 EUR = {exchangeData.rates.EUR.rate.toFixed(4)} ₾
          </span>
          <span aria-hidden="true" className="text-slate-300">
            •
          </span>
          <span className="tabular-nums">
            {exchangeData.rates.RUB.quantity} RUB ={' '}
            {exchangeData.rates.RUB.rate.toFixed(4)} ₾
          </span>
        </div>
      )}
    </div>
  );
}

export default function Prices() {
  const t = useTranslations('prices');
  const [dbPricesByKey, setDbPricesByKey] = useState<
    Record<string, PriceListRecord>
  >({});
  const [exchangeData, setExchangeData] =
    useState<ExchangeRatesResponse | null>(null);
  const [currency, setCurrency] = useState<CurrencyCode>('GEL');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('all');
  const [lessonsEnabled, setLessonsEnabled] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadData() {
      const [pricesRes, ratesRes] = await Promise.allSettled([
        fetch('/api/prices', { cache: 'no-store' }),
        fetch('/api/exchange-rates'),
      ]);

      if (!active) return;

      if (pricesRes.status === 'fulfilled' && pricesRes.value.ok) {
        try {
          const data = await pricesRes.value.json();
          const priceList: PriceListRecord[] = Array.isArray(data?.prices)
            ? data.prices
            : [];
          const map: Record<string, PriceListRecord> = {};
          for (const item of priceList) {
            if (item?.itemKey) {
              map[item.itemKey] = item;
            }
          }
          setDbPricesByKey(map);
          if (typeof data?.lessonsEnabled === 'boolean') {
            setLessonsEnabled(data.lessonsEnabled);
          }
        } catch (error) {
          console.error('Failed to parse prices:', error);
        }
      }

      if (ratesRes.status === 'fulfilled' && ratesRes.value.ok) {
        try {
          const ratesJson = (await ratesRes.value.json()) as ExchangeRatesResponse;
          if (ratesJson?.rates?.USD && ratesJson?.rates?.EUR && ratesJson?.rates?.RUB) {
            setExchangeData(ratesJson);
          }
        } catch (error) {
          console.error('Failed to parse exchange rates:', error);
        }
      }

      setLoading(false);
    }

    loadData();
    return () => {
      active = false;
    };
  }, []);

  const totalCount = CATEGORY_GROUPS.reduce(
    (sum, group) => sum + group.items.length,
    0
  );

  const visibleGroups =
    selectedCategory === 'all'
      ? CATEGORY_GROUPS
      : CATEGORY_GROUPS.filter((g) => g.id === selectedCategory);

  const resolveIncludes = (raw: string | undefined, fallbackKey: string) => {
    const candidate = raw?.trim() || fallbackKey;
    if (KNOWN_INCLUDE_KEYS.has(candidate)) {
      return t(candidate);
    }
    return candidate;
  };

  if (loading) {
    return (
      <div className="bg-slate-50 py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto max-w-md space-y-3 text-center">
            <div className="mx-auto h-9 w-48 animate-pulse rounded-lg bg-slate-200" />
            <div className="mx-auto h-4 w-72 animate-pulse rounded bg-slate-200" />
          </div>

          <div className="mt-7 flex flex-wrap justify-center gap-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-8 w-28 animate-pulse rounded-full bg-slate-200"
              />
            ))}
          </div>

          <div className="mt-8 space-y-6">
            {Array.from({ length: 2 }).map((_, cardIdx) => (
              <div
                key={cardIdx}
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs"
              >
                <div className="h-16 animate-pulse border-b border-slate-100 bg-slate-50/50 px-6 py-4" />
                <div className="divide-y divide-slate-100">
                  {Array.from({ length: 4 }).map((__, rowIdx) => (
                    <div
                      key={rowIdx}
                      className="flex items-center justify-between px-6 py-4"
                    >
                      <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
                      <div className="h-7 w-28 animate-pulse rounded-lg bg-slate-100" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Centered Header */}
        <h1 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          {t('title')}
        </h1>
        <p className="mt-2.5 text-center text-sm text-slate-500 sm:text-base">
          {t('subtitle')}
        </p>

        {/* Currency Selector & Official NBG Exchange Rates */}
        <NbgCurrencyBar
          currency={currency}
          onChange={setCurrency}
          exchangeData={exchangeData}
        />

        {/* Category Filter Pills */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-xs md:text-[16px] transition-colors sm:text-sm ${
              selectedCategory === 'all'
                ? 'border-slate-900 bg-[#08964c] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <span>{t('all')}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                selectedCategory === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {totalCount}
            </span>
          </button>

          {CATEGORY_GROUPS.map((group) => {
            const active = selectedCategory === group.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setSelectedCategory(group.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? 'border-slate-900 bg-[#08964c] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span>{t(group.titleKey)}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {group.items.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Grouped Price Cards */}
        <div className="mt-8 space-y-6">
          {visibleGroups.map((group) => (
            <section
              key={group.id}
              className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs"
            >
              {/* Card Header */}
              <div className="flex items-center gap-3.5 border-b border-slate-100 bg-slate-50/50 px-5 py-4 sm:px-6">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#08964c]">
                  <CategoryIcon id={group.id} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                    {t(group.titleKey)}
                  </h2>
                  <p className="text-xs text-slate-500">{t(group.descKey)}</p>
                </div>
              </div>

              {/* Item Rows */}
              <div className="divide-y divide-slate-100">
                {group.items.map((itemDef) => {
                  const override = dbPricesByKey[itemDef.itemKey];
                  const rawLabel = t(itemDef.itemKey);
                  const displayName = stripTierParenthesis(rawLabel);
                  const rawPrice =
                    override?.price?.trim() || itemDef.defaultPrice;
                  const convertedPrice = convertPriceString(
                    rawPrice,
                    currency,
                    exchangeData?.rates ?? null
                  );
                  const unitLabel = t(group.unitKey);
                  const includesText = group.showIncludes
                    ? resolveIncludes(
                        override?.includes,
                        itemDef.defaultIncludes
                      )
                    : '';

                  return (
                    <div
                      key={itemDef.itemKey}
                      className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-50/50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 sm:text-base">
                            {displayName}
                          </span>

                          {itemDef.isSet && (
                            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                              {t('setBadge')}
                            </span>
                          )}

                          {itemDef.tier === 'standard' && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {t('standard')}
                            </span>
                          )}

                          {itemDef.tier === 'professional' && (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#08964c]">
                              {t('professional')}
                            </span>
                          )}
                        </div>

                        {includesText && (
                          <p className="mt-1 text-xs text-slate-500">
                            {includesText}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <div className="flex flex-col sm:items-end">
                          <div className="flex items-baseline gap-1">
                            <span className="text-[14px] md:text-[16px] font-bold text-slate-900 tabular-nums">
                              {convertedPrice}
                            </span>
                            <span className="text-xs text-slate-400">
                              / {unitLabel}
                            </span>
                          </div>
                          {currency !== 'GEL' && (
                            <span className="text-[14px] md:text-[16px] text-slate-400 tabular-nums">
                              {rawPrice}
                            </span>
                          )}
                        </div>

                        {group.id === 'lessons' && !lessonsEnabled ? (
                          <span className="cursor-not-allowed rounded-lg bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-400">
                            {t('unavailable')}
                          </span>
                        ) : (
                          <Link
                            href={group.bookingHref}
                            className="rounded-lg bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-[#08964c] transition-colors hover:bg-[#08964c] hover:text-white"
                          >
                            {t('bookNow')}
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
