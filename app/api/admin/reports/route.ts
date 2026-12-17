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
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { resolveRentalGuestCount } from '@/lib/direct-visitors'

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
      websiteBookingsForSources,
      websiteLessonsForSources,
      directVisitorsForSources,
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
      prisma.booking.findMany({
        where: {
          ...dateFilter,
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
        },
        select: {
          numberOfPeople: true,
          participants: true,
          status: true,
          totalPrice: true,
        },
      }),
      prisma.lesson.findMany({
        where: {
          ...dateFilter,
          status: { not: LessonStatus.CANCELLED },
        },
        select: {
          numberOfPeople: true,
          status: true,
          totalPrice: true,
        },
      }),
      prisma.directVisitor.findMany({
        where:
          startDateParam || endDateParam
            ? {
                visitDate: {
                  ...(startDateParam ? { gte: utcDayStart(startDateParam)! } : {}),
                  ...(endDateParam ? { lte: utcDayEnd(endDateParam)! } : {}),
                },
              }
            : {},
        select: {
          numberOfPeople: true,
          totalPrice: true,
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

    const rentalsPeople = websiteBookingsForSources.reduce(
      (sum, b) => sum + resolveRentalGuestCount(b.numberOfPeople, b.participants),
      0,
    )
    const lessonsPeople = websiteLessonsForSources.reduce((sum, l) => sum + l.numberOfPeople, 0)
    const websitePeople = rentalsPeople + lessonsPeople
    const websiteOrders = websiteBookingsForSources.length + websiteLessonsForSources.length
    const websiteRevenue =
      Math.round(
        (websiteBookingsForSources.reduce(
          (sum, b) =>
            sum +
            (b.status === BookingStatus.CONFIRMED ||
            b.status === BookingStatus.PICKED_UP ||
            b.status === BookingStatus.RETURNED ||
            b.status === BookingStatus.COMPLETED
              ? b.totalPrice
              : 0),
          0,
        ) +
          websiteLessonsForSources.reduce(
            (sum, l) =>
              sum +
              (l.status === LessonStatus.CONFIRMED || l.status === LessonStatus.COMPLETED
                ? l.totalPrice
                : 0),
            0,
          )) *
          100,
      ) / 100

    const directPeople = directVisitorsForSources.reduce((sum, v) => sum + v.numberOfPeople, 0)
    const directOrders = directVisitorsForSources.length
    const directRevenue =
      Math.round(directVisitorsForSources.reduce((sum, v) => sum + v.totalPrice, 0) * 100) / 100
    const totalPeopleSources = websitePeople + directPeople
    const websitePercent =
      totalPeopleSources > 0 ? Math.round((websitePeople / totalPeopleSources) * 1000) / 10 : 0
    const directPercent =
      totalPeopleSources > 0 ? Math.round((100 - websitePercent) * 10) / 10 : 0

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
      visitorSources: {
        website: {
          people: websitePeople,
          orders: websiteOrders,
          rentalsPeople,
          lessonsPeople,
          revenue: websiteRevenue,
          percent: websitePercent,
        },
        direct: {
          people: directPeople,
          orders: directOrders,
          revenue: directRevenue,
          percent: directPercent,
        },
        total: {
          people: totalPeopleSources,
          orders: websiteOrders + directOrders,
          revenue: Math.round((websiteRevenue + directRevenue) * 100) / 100,
        },
      },
    })
  } catch (error) {
    console.error('Failed to load reports', error)
    return NextResponse.json({ message: 'Failed to load reports' }, { status: 500 })
  }
}

