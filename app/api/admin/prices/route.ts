import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const prices = await prisma.priceList.findMany({
      orderBy: { createdAt: 'asc' },
    })

    return NextResponse.json({ prices })
  } catch (error) {
    console.error('Failed to load prices', error)
    return NextResponse.json({ message: 'Failed to load prices' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    const { prices } = body

    if (!Array.isArray(prices)) {
      return NextResponse.json({ message: 'Prices must be an array' }, { status: 400 })
    }

    const sanitizedPrices: Array<{
      itemKey: string
      type: string
      includes: string
      price: string
    }> = []

    for (const raw of prices) {
      if (!raw || typeof raw !== 'object') {
        return NextResponse.json({ message: 'Invalid price entry' }, { status: 400 })
      }
      const entry = raw as Record<string, unknown>
      const itemKey = typeof entry.itemKey === 'string' ? entry.itemKey.trim() : ''
      const type = typeof entry.type === 'string' ? entry.type.trim() : ''
      const includes = typeof entry.includes === 'string' ? entry.includes.trim() : ''
      const price = typeof entry.price === 'string' || typeof entry.price === 'number'
        ? String(entry.price).trim()
        : ''
      if (!itemKey || !type || !price) {
        return NextResponse.json({ message: 'Each price entry must have itemKey, type, and price' }, { status: 400 })
      }
      sanitizedPrices.push({ itemKey, type, includes, price })
    }

    // Update or create each price
    const results = await Promise.all(
      sanitizedPrices.map((price) =>
        prisma.priceList.upsert({
          where: { itemKey: price.itemKey },
          update: {
            type: price.type,
            includes: price.includes,
            price: price.price,
          },
          create: {
            itemKey: price.itemKey,
            type: price.type,
            includes: price.includes,
            price: price.price,
          },
        }),
      ),
    )

    return NextResponse.json({ prices: results })
  } catch (error) {
    console.error('Failed to update prices', error)
    return NextResponse.json({ message: 'Failed to update prices' }, { status: 500 })
  }
}

