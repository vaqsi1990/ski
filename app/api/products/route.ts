import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { ensureSpecialProducts } from '@/lib/booking-initial-data'
import { ProductType } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    await ensureSpecialProducts()
    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type')
    const rawPage = Number(searchParams.get('page') || '1')
    const rawLimit = Number(searchParams.get('limit') || '50')
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(200, Math.floor(rawLimit)) : 50
    const skip = (page - 1) * limit

    const where: Prisma.ProductWhereInput = {}
    if (type && Object.values(ProductType).includes(type as ProductType)) {
      where.type = type as ProductType
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.product.count({ where }),
    ])

    const formattedProducts = products.map((product) => ({
      id: product.id,
      type: product.type,
      price: product.price,
      size: product.size,
      standard: product.standard,
      professional: product.professional,
      stock: product.stock,
      description: product.description,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    }))

    return NextResponse.json({
      products: formattedProducts,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('Failed to load products', error)
    return NextResponse.json({ message: 'Failed to load products' }, { status: 500 })
  }
}

