import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import {
  addDaysYmd,
  businessDayEnd,
  businessDayStart,
  formatTbilisiYmd,
  getTodayTbilisiYmd,
  isYmd,
} from '@/lib/date-range'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')

    if (startDateParam && !isYmd(startDateParam)) {
      return NextResponse.json({ message: 'Invalid startDate (expected YYYY-MM-DD)' }, { status: 400 })
    }
    if (endDateParam && !isYmd(endDateParam)) {
      return NextResponse.json({ message: 'Invalid endDate (expected YYYY-MM-DD)' }, { status: 400 })
    }

    const createdAtFilter: { gte?: Date; lte?: Date } = {}
    if (startDateParam) createdAtFilter.gte = businessDayStart(startDateParam)!
    if (endDateParam) createdAtFilter.lte = businessDayEnd(endDateParam)!

    const dateFilter = Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}

    const twelveMonthsStartYmd = addDaysYmd(getTodayTbilisiYmd(), -365)
    const monthlyCreatedAtFilter = {
      gte: startDateParam ? businessDayStart(startDateParam)! : businessDayStart(twelveMonthsStartYmd)!,
      ...(endDateParam ? { lte: businessDayEnd(endDateParam)! } : {}),
    }

    const [
      bookingTotalRevenue,
      bookingConfirmedRevenue,
      totalBookingsCount,
      bookingsByStatus,
      lessonTotalRevenue,
      lessonConfirmedRevenue,
      totalLessonsCount,
      lessonsByStatus,
      recentBookingsDates,
      recentLessonsDates,
      bookingProductLines,
    ] = await Promise.all([
      prisma.booking.aggregate({
        _sum: { totalPrice: true },
        where: {
          ...dateFilter,
          status: {
            in: [BookingStatus.CONFIRMED, BookingStatus.PICKED_UP, BookingStatus.RETURNED, BookingStatus.COMPLETED],
          },
        },
      }),
      prisma.booking.aggregate({
        _sum: { totalPrice: true },
        where: {
          ...dateFilter,
          status: BookingStatus.CONFIRMED,
        },
      }),
      prisma.booking.count({ where: dateFilter }),
      prisma.booking.groupBy({
        by: ['status'],
        _count: { status: true },
        where: dateFilter,
      }),
      prisma.lesson.aggregate({
        _sum: { totalPrice: true },
        where: {
          ...dateFilter,
          status: { in: [LessonStatus.CONFIRMED, LessonStatus.COMPLETED] },
        },
      }),
      prisma.lesson.aggregate({
        _sum: { totalPrice: true },
        where: {
          ...dateFilter,
          status: LessonStatus.CONFIRMED,
        },
      }),
      prisma.lesson.count({ where: dateFilter }),
      prisma.lesson.groupBy({
        by: ['status'],
        _count: { status: true },
        where: dateFilter,
      }),
      prisma.booking.findMany({
        where: { createdAt: monthlyCreatedAtFilter },
        select: { createdAt: true },
      }),
      prisma.lesson.findMany({
        where: { createdAt: monthlyCreatedAtFilter },
        select: { createdAt: true },
      }),
      prisma.bookingProduct.findMany({
        where: {
          booking: {
            ...dateFilter,
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
        },
        select: {
          quantity: true,
          product: {
            select: {
              id: true,
              type: true,
              price: true,
              size: true,
            },
          },
        },
      }),
    ])

    const statusCountMap = new Map<string, number>()
    for (const item of bookingsByStatus) {
      statusCountMap.set(item.status, (statusCountMap.get(item.status) || 0) + item._count.status)
    }
    for (const item of lessonsByStatus) {
      statusCountMap.set(item.status, (statusCountMap.get(item.status) || 0) + item._count.status)
    }

    const monthMap = new Map<string, number>()
    for (const b of recentBookingsDates) {
      const month = formatTbilisiYmd(b.createdAt).substring(0, 7)
      monthMap.set(month, (monthMap.get(month) || 0) + 1)
    }
    for (const l of recentLessonsDates) {
      const month = formatTbilisiYmd(l.createdAt).substring(0, 7)
      monthMap.set(month, (monthMap.get(month) || 0) + 1)
    }

    const productQtyMap = new Map<
      string,
      { id: string; type: string; price: number; size: string | null; count: number }
    >()
    for (const line of bookingProductLines) {
      const existing = productQtyMap.get(line.product.id)
      const qty = line.quantity || 1
      if (existing) {
        existing.count += qty
      } else {
        productQtyMap.set(line.product.id, {
          id: line.product.id,
          type: line.product.type,
          price: line.product.price,
          size: line.product.size,
          count: qty,
        })
      }
    }

    const topProducts = Array.from(productQtyMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)

    return NextResponse.json({
      revenue: {
        total: (bookingTotalRevenue._sum.totalPrice ?? 0) + (lessonTotalRevenue._sum.totalPrice ?? 0),
        confirmed:
          (bookingConfirmedRevenue._sum.totalPrice ?? 0) +
          (lessonConfirmedRevenue._sum.totalPrice ?? 0),
      },
      bookings: {
        total: totalBookingsCount + totalLessonsCount,
        byStatus: Array.from(statusCountMap.entries()).map(([status, count]) => ({
          status,
          count,
        })),
        byMonth: Array.from(monthMap.entries())
          .map(([month, count]) => ({ month, count }))
          .sort((a, b) => b.month.localeCompare(a.month))
          .slice(0, 12),
      },
      topProducts: topProducts.map((product) => ({
        id: product.id,
        type: product.type,
        price: product.price,
        size: product.size,
        bookingsCount: product.count,
      })),
    })
  } catch (error) {
    console.error('Failed to load reports', error)
    return NextResponse.json({ message: 'Failed to load reports' }, { status: 500 })
  }
}

