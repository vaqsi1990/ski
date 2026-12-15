import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { ProductType, ProductSize } from '@/app/generated/prisma/enums'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        _count: {
          select: { bookingProducts: true },
        },
      },
    })

    if (!product) {
      return NextResponse.json({ message: 'Product not found' }, { status: 404 })
    }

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
    console.error('Failed to load product', error)
    return NextResponse.json({ message: 'Failed to load product' }, { status: 500 })
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const body = await request.json()

    const existing = await prisma.product.findUnique({
      where: { id },
      select: { id: true, type: true, size: true },
    })
    if (!existing) {
      return NextResponse.json({ message: 'Product not found' }, { status: 404 })
    }

    const updateData: {
      type?: ProductType
      price?: number
      size?: ProductSize | null
      standard?: boolean
      professional?: boolean
      stock?: number | null
      description?: string | null
    } = {}

    if (body.type && Object.values(ProductType).includes(body.type)) {
      updateData.type = body.type as ProductType
    }
    if (body.price !== undefined) {
      const parsedPrice = Number(body.price)
      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        return NextResponse.json({ message: 'Price must be a positive number' }, { status: 400 })
      }
      updateData.price = parsedPrice
    }

    const effectiveType = updateData.type ?? existing.type
    const sizeSupportingTypes: ProductType[] = [ProductType.ADULT_CLOTH, ProductType.CLOTHES]
    const shouldHaveSize = sizeSupportingTypes.includes(effectiveType)

    if (!shouldHaveSize) {
      updateData.size = null
    } else if (body.size !== undefined) {
      if (body.size && Object.values(ProductSize).includes(body.size)) {
        updateData.size = body.size as ProductSize
      } else {
        updateData.size = null
      }
    }
    
    if (body.standard !== undefined) updateData.standard = body.standard === true
    if (body.professional !== undefined) updateData.professional = body.professional === true
    if (body.stock !== undefined) {
      if (body.stock === null || body.stock === '') {
        updateData.stock = null
      } else {
        const parsedStock = parseInt(String(body.stock), 10)
        updateData.stock = Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : null
      }
    }
    if (body.description !== undefined) updateData.description = body.description || null

    const product = await prisma.product.update({
      where: { id },
      data: updateData,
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
    console.error('Failed to update product', error)
    return NextResponse.json({ message: 'Failed to update product' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    await prisma.product.delete({
      where: { id },
    })

    return NextResponse.json({ message: 'Product deleted successfully' })
  } catch (error) {
    console.error('Failed to delete product', error)
    return NextResponse.json({ message: 'Failed to delete product' }, { status: 500 })
  }
}

