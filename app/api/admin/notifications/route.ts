import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus, ProductType } from '@/app/generated/prisma/enums'
import { businessDayStart, getTodayTbilisiYmd, utcDayStart } from '@/lib/date-range'
import { SPECIAL_PRODUCT_TYPES } from '@/lib/item-specs'

export const dynamic = 'force-dynamic'

const SPECIAL_TYPES = Array.from(SPECIAL_PRODUCT_TYPES) as ProductType[]

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const todayYmd = getTodayTbilisiYmd()
    const todayStart = businessDayStart(todayYmd)!
    const todayLessonStart = utcDayStart(todayYmd)!

    const [
      pendingBookings,
      pendingSpecials,
      pendingLessons,
      overdueReturns,
      unassignedLessons,
      latestPendingBooking,
      latestPendingLesson,
    ] = await Promise.all([
      prisma.booking.count({
        where: {
          status: BookingStatus.PENDING,
          products: { none: { product: { type: { in: SPECIAL_TYPES } } } },
        },
      }),
      prisma.booking.count({
        where: {
          status: BookingStatus.PENDING,
          products: { some: { product: { type: { in: SPECIAL_TYPES } } } },
        },
      }),
      prisma.lesson.count({
        where: { status: LessonStatus.PENDING },
      }),
      prisma.booking.count({
        where: {
          status: BookingStatus.PICKED_UP,
          endDate: { lt: todayStart },
        },
      }),
      prisma.lesson.count({
        where: {
          lessonTeachers: { none: {} },
          status: { in: [LessonStatus.PENDING, LessonStatus.CONFIRMED] },
          date: { gte: todayLessonStart },
        },
      }),
      prisma.booking.findFirst({
        where: { status: BookingStatus.PENDING },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          bookingNumber: true,
          firstName: true,
          lastName: true,
          createdAt: true,
          products: { select: { product: { select: { type: true } } } },
        },
      }),
      prisma.lesson.findFirst({
        where: { status: LessonStatus.PENDING },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          bookingNumber: true,
          firstName: true,
          lastName: true,
          createdAt: true,
        },
      }),
    ])

    let latestPending: {
      id: string
      bookingNumber: string
      type: 'booking' | 'lesson'
      isSpecial?: boolean
      customer: string
      createdAt: string
    } | null = null

    if (latestPendingBooking && latestPendingLesson) {
      if (latestPendingBooking.createdAt >= latestPendingLesson.createdAt) {
        latestPending = {
          id: latestPendingBooking.id,
          bookingNumber: latestPendingBooking.bookingNumber,
          type: 'booking',
          isSpecial: latestPendingBooking.products.some((bp) =>
            SPECIAL_PRODUCT_TYPES.has(bp.product.type),
          ),
          customer: `${latestPendingBooking.firstName} ${latestPendingBooking.lastName}`.trim(),
          createdAt: latestPendingBooking.createdAt.toISOString(),
        }
      } else {
        latestPending = {
          id: latestPendingLesson.id,
          bookingNumber: latestPendingLesson.bookingNumber,
          type: 'lesson',
          customer: `${latestPendingLesson.firstName} ${latestPendingLesson.lastName}`.trim(),
          createdAt: latestPendingLesson.createdAt.toISOString(),
        }
      }
    } else if (latestPendingBooking) {
      latestPending = {
        id: latestPendingBooking.id,
        bookingNumber: latestPendingBooking.bookingNumber,
        type: 'booking',
        isSpecial: latestPendingBooking.products.some((bp) =>
          SPECIAL_PRODUCT_TYPES.has(bp.product.type),
        ),
        customer: `${latestPendingBooking.firstName} ${latestPendingBooking.lastName}`.trim(),
        createdAt: latestPendingBooking.createdAt.toISOString(),
      }
    } else if (latestPendingLesson) {
      latestPending = {
        id: latestPendingLesson.id,
        bookingNumber: latestPendingLesson.bookingNumber,
        type: 'lesson',
        customer: `${latestPendingLesson.firstName} ${latestPendingLesson.lastName}`.trim(),
        createdAt: latestPendingLesson.createdAt.toISOString(),
      }
    }

    return NextResponse.json({
      pendingBookings,
      pendingSpecials,
      pendingLessons,
      pendingTotal: pendingBookings + pendingSpecials + pendingLessons,
      overdueReturns,
      unassignedLessons,
      latestPending,
    })
  } catch (error) {
    console.error('Failed to load admin notifications', error)
    return NextResponse.json({ message: 'Failed to load notifications' }, { status: 500 })
  }
}
