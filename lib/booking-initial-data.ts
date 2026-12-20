import prisma from '@/lib/prisma'
import { ProductType } from '@/app/generated/prisma/enums'
import type { CurrencyRate, ExchangeRatesResponse } from '@/components/Prices'

export const SPECIAL_EQUIPMENT_SEEDS: Array<{
  type: ProductType
  price: number
  description: string
}> = [
  { type: ProductType.STEP_ON, price: 150, description: 'Full day' },
  { type: ProductType.SKI_TOUR, price: 180, description: 'Full day' },
  { type: ProductType.SHORT_CARVING_SKIS, price: 120, description: 'Full day' },
  { type: ProductType.SPLITBOARD_SETUP, price: 180, description: 'Full day' },
]

const globalForSpecialSeed = globalThis as unknown as {
  specialProductsPromise?: Promise<void> | null
}

export async function ensureSpecialProducts(): Promise<void> {
  if (!globalForSpecialSeed.specialProductsPromise) {
    globalForSpecialSeed.specialProductsPromise = (async () => {
      try {
        const specialTypes = SPECIAL_EQUIPMENT_SEEDS.map((s) => s.type)
        const trackedTypes = [
          ...specialTypes,
          ProductType.REPAIR_SERVICE,
          ProductType.PROFESSIONAL_SNOWBOARD_SET,
        ]
        const existing = await prisma.product.findMany({
          where: { type: { in: trackedTypes } },
          select: { type: true },
        })
        const existingSet = new Set(existing.map((row) => row.type))
        const hasRepair = existingSet.has(ProductType.REPAIR_SERVICE)
        const hasProSnowboardSet = existingSet.has(ProductType.PROFESSIONAL_SNOWBOARD_SET)
        if (
          SPECIAL_EQUIPMENT_SEEDS.every((seed) => existingSet.has(seed.type)) &&
          hasRepair &&
          hasProSnowboardSet
        ) {
          return
        }

        await prisma.$transaction(
          async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281903)`
            const current = await tx.product.findMany({
              where: { type: { in: trackedTypes } },
              select: { type: true },
            })
            const currentSet = new Set(current.map((row) => row.type))
            const missing = SPECIAL_EQUIPMENT_SEEDS.filter((seed) => !currentSet.has(seed.type))
            const toCreate: Array<{
              type: ProductType
              price: number
              description: string | null
              standard: boolean
              professional: boolean
            }> = missing.map((seed) => ({
              type: seed.type,
              price: seed.price,
              description: seed.description,
              standard: false,
              professional: false,
            }))

            if (!currentSet.has(ProductType.REPAIR_SERVICE)) {
              toCreate.push({
                type: ProductType.REPAIR_SERVICE,
                price: 120,
                description: null,
                standard: false,
                professional: false,
              })
            }

            if (!currentSet.has(ProductType.PROFESSIONAL_SNOWBOARD_SET)) {
              toCreate.push({
                type: ProductType.PROFESSIONAL_SNOWBOARD_SET,
                price: 90,
                description: 'Board, Boots',
                standard: false,
                professional: true,
              })
            }

            if (toCreate.length > 0) {
              await tx.product.createMany({ data: toCreate })
            }
          },
          { maxWait: 10000, timeout: 15000 },
        )
      } catch (error) {
        globalForSpecialSeed.specialProductsPromise = null
        console.error('Failed to ensure special products', error)
      }
    })()
  }
  return globalForSpecialSeed.specialProductsPromise
}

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
    await ensureSpecialProducts()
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
  const matrix: Record<number, Record<number, number>> = {
    1: { ...DEFAULT_LESSON_PRICING[1] },
    2: { ...DEFAULT_LESSON_PRICING[2] },
    3: { ...DEFAULT_LESSON_PRICING[3] },
    4: { ...DEFAULT_LESSON_PRICING[4] },
  }
  try {
    const pricing = await prisma.lessonPricing.findMany({
      orderBy: [{ numberOfPeople: 'asc' }, { duration: 'asc' }],
    })
    for (const p of pricing) {
      if (!matrix[p.numberOfPeople]) matrix[p.numberOfPeople] = {}
      matrix[p.numberOfPeople][p.duration] = p.price
    }
    return matrix
  } catch (error) {
    console.error('Failed to preload initial lesson pricing', error)
    return matrix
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
