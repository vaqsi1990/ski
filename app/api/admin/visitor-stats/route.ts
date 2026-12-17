import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import {
  addDaysYmd,
  businessDayEnd,
  businessDayStart,
  getTodayTbilisiYmd,
  normalizeYmdRange,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import {
  resolveRentalGuestCount,
  type VisitorStatsRange,
  type VisitorStatsResponse,
} from '@/lib/direct-visitors'

export const dynamic = 'force-dynamic'

const REVENUE_BOOKING_STATUSES = new Set<string>([
  BookingStatus.CONFIRMED,
  BookingStatus.PICKED_UP,
  BookingStatus.RETURNED,
  BookingStatus.COMPLETED,
])

const REVENUE_LESSON_STATUSES = new Set<string>([
  LessonStatus.CONFIRMED,
  LessonStatus.COMPLETED,
])

function resolveStatsRange(
  rawRange: string | null,
  rawFrom: string | null,
  rawTo: string | null,
): { range: VisitorStatsRange; fromYmd: string | null; toYmd: string | null } {
  const todayYmd = getTodayTbilisiYmd()
  if (rawRange === 'today') {
    return { range: 'today', fromYmd: todayYmd, toYmd: todayYmd }
  }
  if (rawRange === 'week') {
    return { range: 'week', fromYmd: addDaysYmd(todayYmd, -6), toYmd: todayYmd }
  }
  if (rawRange === 'all') {
    return { range: 'all', fromYmd: null, toYmd: null }
  }
  if (rawRange === 'custom') {
    const { from, to } = normalizeYmdRange(rawFrom, rawTo)
    return { range: 'custom', fromYmd: from, toYmd: to }
  }
  return { range: 'month', fromYmd: `${todayYmd.slice(0, 7)}-01`, toYmd: todayYmd }
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const { range, fromYmd, toYmd } = resolveStatsRange(
      searchParams.get('range'),
      searchParams.get('dateFrom'),
      searchParams.get('dateTo'),
    )

    const [bookings, lessons, directVisitors] = await Promise.all([
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          ...(fromYmd || toYmd
            ? {
                startDate: {
                  ...(fromYmd ? { gte: businessDayStart(fromYmd)! } : {}),
                  ...(toYmd ? { lte: businessDayEnd(toYmd)! } : {}),
                },
              }
            : {}),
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
          status: { not: LessonStatus.CANCELLED },
          ...(fromYmd || toYmd
            ? {
                date: {
                  ...(fromYmd ? { gte: utcDayStart(fromYmd)! } : {}),
                  ...(toYmd ? { lte: utcDayEnd(toYmd)! } : {}),
                },
              }
            : {}),
        },
        select: {
          numberOfPeople: true,
          status: true,
          totalPrice: true,
        },
      }),
      prisma.directVisitor.findMany({
        where: {
          ...(fromYmd || toYmd
            ? {
                visitDate: {
                  ...(fromYmd ? { gte: utcDayStart(fromYmd)! } : {}),
                  ...(toYmd ? { lte: utcDayEnd(toYmd)! } : {}),
                },
              }
            : {}),
        },
        select: {
          numberOfPeople: true,
          totalPrice: true,
        },
      }),
    ])

    const rentalsPeople = bookings.reduce(
      (sum, b) => sum + resolveRentalGuestCount(b.numberOfPeople, b.participants),
      0,
    )
    const lessonsPeople = lessons.reduce((sum, l) => sum + l.numberOfPeople, 0)
    const websitePeople = rentalsPeople + lessonsPeople
    const websiteOrders = bookings.length + lessons.length
    const websiteRevenue =
      Math.round(
        (bookings.reduce(
          (sum, b) => sum + (REVENUE_BOOKING_STATUSES.has(b.status) ? b.totalPrice : 0),
          0,
        ) +
          lessons.reduce(
            (sum, l) => sum + (REVENUE_LESSON_STATUSES.has(l.status) ? l.totalPrice : 0),
            0,
          )) *
          100,
      ) / 100

    const directPeople = directVisitors.reduce((sum, v) => sum + v.numberOfPeople, 0)
    const directOrders = directVisitors.length
    const directRevenue =
      Math.round(directVisitors.reduce((sum, v) => sum + v.totalPrice, 0) * 100) / 100

    const totalPeople = websitePeople + directPeople
    const totalOrders = websiteOrders + directOrders
    const totalRevenue = Math.round((websiteRevenue + directRevenue) * 100) / 100

    const websitePercent =
      totalPeople > 0 ? Math.round((websitePeople / totalPeople) * 1000) / 10 : 0
    const directPercent =
      totalPeople > 0 ? Math.round((100 - websitePercent) * 10) / 10 : 0

    const payload: VisitorStatsResponse = {
      range,
      dateFrom: fromYmd,
      dateTo: toYmd,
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
        people: totalPeople,
        orders: totalOrders,
        revenue: totalRevenue,
      },
    }

    return NextResponse.json(payload)
  } catch (error) {
    console.error('Failed to load visitor statistics', error)
    return NextResponse.json({ message: 'Failed to load visitor statistics' }, { status: 500 })
  }
}
