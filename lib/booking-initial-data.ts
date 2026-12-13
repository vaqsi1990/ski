import prisma from '@/lib/prisma'
import type { CurrencyRate, ExchangeRatesResponse } from '@/components/Prices'

export type InitialProduct = {
  id: string
  type: string
  price: number
  size?: string | null
  standard?: boolean | null
  professional?: boolean | null
  stock?: number | null
  description?: string | null
}

export const DEFAULT_LESSON_PRICING: Record<number, Record<number, number>> = {
  1: { 1: 120, 2: 200, 3: 270 },
  2: { 1: 200, 2: 360, 3: 480 },
  3: { 1: 270, 2: 480, 3: 720 },
  4: { 1: 400, 2: 640, 3: 960 },
}

export async function getInitialProducts(): Promise<InitialProduct[]> {
  try {
    const products = await prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        type: true,
        price: true,
        size: true,
        standard: true,
        professional: true,
        stock: true,
        description: true,
      },
    })
    return products
  } catch (error) {
    console.error('Failed to preload initial products', error)
    return []
  }
}

export async function getInitialLessonPricing(): Promise<Record<number, Record<number, number>>> {
  try {
    const pricing = await prisma.lessonPricing.findMany({
      orderBy: [{ numberOfPeople: 'asc' }, { duration: 'asc' }],
    })
    const matrix: Record<number, Record<number, number>> = {}
    for (const p of pricing) {
      if (!matrix[p.numberOfPeople]) matrix[p.numberOfPeople] = {}
      matrix[p.numberOfPeople][p.duration] = p.price
    }
    return Object.keys(matrix).length > 0 ? matrix : DEFAULT_LESSON_PRICING
  } catch (error) {
    console.error('Failed to preload initial lesson pricing', error)
    return DEFAULT_LESSON_PRICING
  }
}

const NBG_API_URL = 'https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/'

interface NbgCurrencyEntry {
  code?: string
  quantity?: number
  rate?: number
  validFromDate?: string
}

interface NbgPayload {
  date?: string
  currencies?: NbgCurrencyEntry[]
}

export async function fetchNbgExchangeRates(
  timeoutMs = 2500,
): Promise<ExchangeRatesResponse | null> {
  try {
    const res = await fetch(NBG_API_URL, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return null

    const raw = await res.json()
    const entry: NbgPayload | undefined = Array.isArray(raw) ? raw[0] : raw
    const list = Array.isArray(entry?.currencies) ? entry.currencies : []

    const usd = list.find((item) => item.code === 'USD')
    const eur = list.find((item) => item.code === 'EUR')
    const rub = list.find((item) => item.code === 'RUB')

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
      return null
    }

    const rates: Record<'GEL' | 'USD' | 'EUR' | 'RUB', CurrencyRate> = {
      GEL: { code: 'GEL', symbol: '₾', quantity: 1, rate: 1, gelPerUnit: 1 },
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
    }

    return {
      source: 'NBG',
      date: entry?.date || usd.validFromDate || new Date().toISOString(),
      rates,
    }
  } catch (error) {
    console.warn('NBG exchange rate fetch skipped/failed:', error)
    return null
  }
}
