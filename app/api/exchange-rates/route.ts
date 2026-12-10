import { NextResponse } from 'next/server';

const NBG_API_URL =
  'https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/';

interface NbgCurrencyEntry {
  code?: string;
  quantity?: number;
  rate?: number;
  rateFormated?: string;
  validFromDate?: string;
}

interface NbgPayload {
  date?: string;
  currencies?: NbgCurrencyEntry[];
}

export interface CurrencyRate {
  code: 'GEL' | 'USD' | 'EUR' | 'RUB';
  symbol: string;
  quantity: number;
  rate: number;
  gelPerUnit: number;
}

export interface ExchangeRatesPayload {
  source: 'NBG';
  date: string;
  rates: Record<'GEL' | 'USD' | 'EUR' | 'RUB', CurrencyRate>;
}

export async function GET() {
  try {
    const res = await fetch(NBG_API_URL, { next: { revalidate: 3600 } });
    if (!res.ok) {
      throw new Error(`NBG HTTP ${res.status}`);
    }

    const raw = await res.json();
    const entry: NbgPayload | undefined = Array.isArray(raw) ? raw[0] : raw;
    const list = Array.isArray(entry?.currencies) ? entry.currencies : [];

    const usd = list.find((item) => item.code === 'USD');
    const eur = list.find((item) => item.code === 'EUR');
    const rub = list.find((item) => item.code === 'RUB');

    if (
      !usd ||
      !eur ||
      !rub ||
      typeof usd.rate !== 'number' ||
      typeof usd.quantity !== 'number' ||
      usd.rate <= 0 ||
      usd.quantity <= 0 ||
      typeof eur.rate !== 'number' ||
      typeof eur.quantity !== 'number' ||
      eur.rate <= 0 ||
      eur.quantity <= 0 ||
      typeof rub.rate !== 'number' ||
      typeof rub.quantity !== 'number' ||
      rub.rate <= 0 ||
      rub.quantity <= 0
    ) {
      return NextResponse.json(
        { error: 'Required NBG currencies missing from payload' },
        { status: 502 }
      );
    }

    const payload: ExchangeRatesPayload = {
      source: 'NBG',
      date: entry?.date || usd.validFromDate || new Date().toISOString(),
      rates: {
        GEL: {
          code: 'GEL',
          symbol: '₾',
          quantity: 1,
          rate: 1,
          gelPerUnit: 1,
        },
        USD: {
          code: 'USD',
          symbol: '$',
          quantity: usd.quantity,
          rate: usd.rate,
          gelPerUnit: usd.rate / usd.quantity,
        },
        EUR: {
          code: 'EUR',
          symbol: '€',
          quantity: eur.quantity,
          rate: eur.rate,
          gelPerUnit: eur.rate / eur.quantity,
        },
        RUB: {
          code: 'RUB',
          symbol: '₽',
          quantity: rub.quantity,
          rate: rub.rate,
          gelPerUnit: rub.rate / rub.quantity,
        },
      },
    };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    console.error('Failed to fetch NBG exchange rates:', error);
    return NextResponse.json(
      { error: 'Failed to load NBG exchange rates' },
      { status: 502 }
    );
  }
}
