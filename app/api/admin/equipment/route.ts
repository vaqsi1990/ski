import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { ProductSize, ProductType } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type')
    const rawPage = Number(searchParams.get('page') || '1')
    const rawLimit = Number(searchParams.get('limit') || '20')
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(200, Math.floor(rawLimit)) : 20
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
        include: {
          _count: {
            select: { bookingProducts: true },
          },
        },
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
      bookingsCount: product._count.bookingProducts,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    }))

    return NextResponse.json({
      products: formattedProducts,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    })
  } catch (error) {
    console.error('Failed to load equipment', error)
    return NextResponse.json({ message: 'Failed to load equipment' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    const { type, price, size, standard, professional, stock, description } = body

    if (!type || price === undefined || price === '') {
      return NextResponse.json({ message: 'Missing required fields' }, { status: 400 })
    }

    if (!Object.values(ProductType).includes(type)) {
      return NextResponse.json({ message: 'Invalid product type' }, { status: 400 })
    }

    const parsedPrice = Number(price)
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      return NextResponse.json({ message: 'Price must be a positive number' }, { status: 400 })
    }

    const sizeSupportingTypes: ProductType[] = [ProductType.ADULT_CLOTH, ProductType.CLOTHES]
    const shouldHaveSize = (sizeSupportingTypes as readonly ProductType[]).includes(type)
    const validSize =
      shouldHaveSize && size && Object.values(ProductSize).includes(size as ProductSize)
        ? (size as ProductSize)
        : null
    const parsedStock =
      stock === null || stock === undefined || stock === ''
        ? null
        : Math.max(0, parseInt(String(stock), 10))

    const product = await prisma.product.create({
      data: {
        type: type as ProductType,
        price: parsedPrice,
        size: validSize,
        standard: standard === true,
        professional: professional === true,
        stock: Number.isFinite(parsedStock) ? parsedStock : null,
        description: description || null,
      },
      include: {
        _count: {
          select: { bookingProducts: true },
        },
      },
    })

    return NextResponse.json({
      id: product.id,
      type: product.type,
      price: product.price,
      size: product.size,
      standard: product.standard,
      professional: product.professional,
      stock: product.stock,
      description: product.description,
      bookingsCount: product._count.bookingProducts,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    })
  } catch (error) {
    console.error('Failed to create equipment', error)
    return NextResponse.json({ message: 'Failed to create equipment' }, { status: 500 })
  }
}

