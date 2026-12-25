import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import {
  addDaysYmd,
  businessDayEnd,
  businessDayStart,
  formatUtcYmd,
  getTodayTbilisiYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { formatItemSpecsSummary } from '@/lib/item-specs'
import { summarizePhotoCounts } from '@/lib/booking-photos'
import { summarizeAgreement } from '@/lib/rental-agreement'
import { getWhatsAppReminderSentMap } from '@/lib/app-settings'
import {
  computeLessonClashesAndBusyTeachers,
  formatEndTime,
  type LessonTimeCandidate,
} from '@/lib/lesson-clashes'
import {
  extractLessonTeachers,
  formatTeacherNames,
  LESSON_TEACHERS_INCLUDE,
} from '@/lib/lesson-teachers'

export const dynamic = 'force-dynamic'

function resolveRentalGuestCount(numberOfPeople: string | null, participants: unknown): number {
  const parsed = numberOfPeople ? parseInt(numberOfPeople, 10) : NaN
  if (Number.isInteger(parsed) && parsed > 0) return parsed
  if (Array.isArray(participants) && participants.length > 0) return participants.length
  return 1
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const todayYmd = getTodayTbilisiYmd()
    const tomorrowYmd = addDaysYmd(todayYmd, 1)
    const weekStartYmd = addDaysYmd(todayYmd, -6)

    const todayStart = businessDayStart(todayYmd)!
    const todayEnd = businessDayEnd(todayYmd)!
    const tomorrowStart = businessDayStart(tomorrowYmd)!
    const tomorrowEnd = businessDayEnd(tomorrowYmd)!
    const weekStart = businessDayStart(weekStartYmd)!

    const todayLessonStart = utcDayStart(todayYmd)!
    const todayLessonEnd = utcDayEnd(todayYmd)!
    const tomorrowLessonStart = utcDayStart(tomorrowYmd)!
    const tomorrowLessonEnd = utcDayEnd(tomorrowYmd)!
    const weekLessonStart = utcDayStart(weekStartYmd)!

    const [
      totalBookings,
      activeRentals,
      revenue,
      totalProducts,
      recentBookings,
      totalLessons,
      activeLessons,
      lessonsRevenue,
      recentLessons,
      todayBookingGuests,
      tomorrowBookingGuests,
      todayLessonGuests,
      tomorrowLessonGuests,
      todayPickupsRaw,
      tomorrowPickupsRaw,
      todayReturnsRaw,
      todayLessonsRaw,
      tomorrowLessonsRaw,
      pendingBookings,
      pendingLessons,
      overdueReturns,
      unassignedLessons,
      todayBookingRevenue,
      todayLessonRevenue,
      weekBookingRevenue,
      weekLessonRevenue,
    ] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({
        where: {
          status: {
            in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.PICKED_UP],
          },
        },
      }),
      prisma.booking.aggregate({
        _sum: { totalPrice: true },
        where: {
          status: {
            in: [
              BookingStatus.CONFIRMED,
              BookingStatus.PICKED_UP,
              BookingStatus.RETURNED,
              BookingStatus.COMPLETED,
            ],
          },
        },
      }),
      prisma.product.count(),
      prisma.booking.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          products: {
            include: {
              product: true,
            },
          },
        },
      }),
      prisma.lesson.count(),
      prisma.lesson.count({
        where: {
          status: {
            in: [LessonStatus.PENDING, LessonStatus.CONFIRMED],
          },
        },
      }),
      prisma.lesson.aggregate({
        _sum: { totalPrice: true },
        where: {
          status: {
            in: [LessonStatus.CONFIRMED, LessonStatus.COMPLETED],
          },
        },
      }),
      prisma.lesson.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: LESSON_TEACHERS_INCLUDE,
      }),
      // Guests on today: bookings spanning today (exclude cancelled & no_show)
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          startDate: { lte: todayEnd },
          endDate: { gte: todayStart },
        },
        select: { numberOfPeople: true, participants: true },
      }),
      // Guests tomorrow: bookings spanning tomorrow
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          startDate: { lte: tomorrowEnd },
          endDate: { gte: tomorrowStart },
        },
        select: { numberOfPeople: true, participants: true },
      }),
      // Lesson guests today
      prisma.lesson.aggregate({
        _sum: { numberOfPeople: true },
        where: {
          status: { not: LessonStatus.CANCELLED },
          date: { gte: todayLessonStart, lte: todayLessonEnd },
        },
      }),
      // Lesson guests tomorrow
      prisma.lesson.aggregate({
        _sum: { numberOfPeople: true },
        where: {
          status: { not: LessonStatus.CANCELLED },
          date: { gte: tomorrowLessonStart, lte: tomorrowLessonEnd },
        },
      }),
      // Today's pickups
      prisma.booking.findMany({
        where: {
          startDate: { gte: todayStart, lte: todayEnd },
          status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.PICKED_UP] },
        },
        orderBy: { createdAt: 'asc' },
        include: {
          products: { include: { product: true } },
          photos: { select: { phase: true } },
          agreement: {
            select: {
              id: true,
              status: true,
              token: true,
              signedAt: true,
              signerName: true,
            },
          },
        },
      }),
      // Tomorrow's pickups
      prisma.booking.findMany({
        where: {
          startDate: { gte: tomorrowStart, lte: tomorrowEnd },
          status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.PICKED_UP] },
        },
        orderBy: { createdAt: 'asc' },
        include: {
          products: { include: { product: true } },
          photos: { select: { phase: true } },
          agreement: {
            select: {
              id: true,
              status: true,
              token: true,
              signedAt: true,
              signerName: true,
            },
          },
        },
      }),
      // Today's returns + overdue pickups
      prisma.booking.findMany({
        where: {
          OR: [
            {
              endDate: { gte: todayStart, lte: todayEnd },
              status: {
                in: [BookingStatus.CONFIRMED, BookingStatus.PICKED_UP, BookingStatus.RETURNED],
              },
            },
            {
              endDate: { lt: todayStart },
              status: BookingStatus.PICKED_UP,
            },
          ],
        },
        orderBy: { endDate: 'asc' },
        include: {
          products: { include: { product: true } },
          photos: { select: { phase: true } },
          agreement: {
            select: {
              id: true,
              status: true,
              token: true,
              signedAt: true,
              signerName: true,
            },
          },
        },
      }),
      // Today's lessons
      prisma.lesson.findMany({
        where: {
          date: { gte: todayLessonStart, lte: todayLessonEnd },
          status: { not: LessonStatus.CANCELLED },
        },
        orderBy: [{ startTime: 'asc' }, { createdAt: 'asc' }],
        include: LESSON_TEACHERS_INCLUDE,
      }),
      // Tomorrow's lessons
      prisma.lesson.findMany({
        where: {
          date: { gte: tomorrowLessonStart, lte: tomorrowLessonEnd },
          status: { not: LessonStatus.CANCELLED },
        },
        orderBy: [{ startTime: 'asc' }, { createdAt: 'asc' }],
        include: LESSON_TEACHERS_INCLUDE,
      }),
      // Attention counts
      prisma.booking.count({ where: { status: BookingStatus.PENDING } }),
      prisma.lesson.count({ where: { status: LessonStatus.PENDING } }),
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
      // Today & week revenue
      prisma.booking.aggregate({
        _sum: { totalPrice: true },
        where: {
          startDate: { gte: todayStart, lte: todayEnd },
          status: {
            in: [
              BookingStatus.CONFIRMED,
              BookingStatus.PICKED_UP,
              BookingStatus.RETURNED,
              BookingStatus.COMPLETED,
            ],
          },
        },
      }),
      prisma.lesson.aggregate({
        _sum: { totalPrice: true },
        where: {
          date: { gte: todayLessonStart, lte: todayLessonEnd },
          status: { in: [LessonStatus.CONFIRMED, LessonStatus.COMPLETED] },
        },
      }),
      prisma.booking.aggregate({
        _sum: { totalPrice: true },
        where: {
          startDate: { gte: weekStart, lte: todayEnd },
          status: {
            in: [
              BookingStatus.CONFIRMED,
              BookingStatus.PICKED_UP,
              BookingStatus.RETURNED,
              BookingStatus.COMPLETED,
            ],
          },
        },
      }),
      prisma.lesson.aggregate({
        _sum: { totalPrice: true },
        where: {
          date: { gte: weekLessonStart, lte: todayLessonEnd },
          status: { in: [LessonStatus.CONFIRMED, LessonStatus.COMPLETED] },
        },
      }),
    ])

    const [pickupReminderMap, lessonReminderMap] = await Promise.all([
      getWhatsAppReminderSentMap('booking', [
        ...todayPickupsRaw.map((b) => b.id),
        ...tomorrowPickupsRaw.map((b) => b.id),
      ]),
      getWhatsAppReminderSentMap('lesson', [
        ...todayLessonsRaw.map((l) => l.id),
        ...tomorrowLessonsRaw.map((l) => l.id),
      ]),
    ])

    const formatProductsList = (
      products: Array<{
        quantity: number
        unitPrice?: number | null
        details: unknown
        product: { type: string; size: string | null }
      }>,
    ) =>
      products
        .map((bp) => {
          const specs = formatItemSpecsSummary(bp.details)
          const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
          return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
        })
        .join(', ') || '—'

    const bookings = recentBookings.map((booking) => ({
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      type: 'booking',
      customer: `${booking.firstName} ${booking.lastName}`,
      email: booking.email,
      phoneNumber: booking.phoneNumber,
      equipment: formatProductsList(booking.products),
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
      totalPrice: booking.totalPrice,
      createdAt: booking.createdAt,
    }))

    const lessons = recentLessons.map((lesson) => {
      const lessonTypeLabel = lesson.lessonType === 'SKI' ? 'Ski' : 'Snowboard'
      const levelLabel =
        lesson.level === 'BEGINNER'
          ? 'Beginner'
          : lesson.level === 'INTERMEDIATE'
            ? 'Intermediate'
            : 'Expert'
      const assignedTeachers = extractLessonTeachers(lesson)
      const assignedTeacherIds = assignedTeachers.map((t) => t.id)
      const teacherName = formatTeacherNames(assignedTeachers)
      const lessonYmd = formatUtcYmd(lesson.date)
      return {
        id: lesson.id,
        bookingNumber: lesson.bookingNumber,
        type: 'lesson',
        customer: `${lesson.firstName} ${lesson.lastName}`,
        teacherIds: assignedTeacherIds,
        teachers: assignedTeachers,
        teacher: assignedTeachers[0] ?? null,
        teacherName,
        email: lesson.email,
        phoneNumber: lesson.phoneNumber,
        equipment: `${lessonTypeLabel} Lesson (${levelLabel}, ${lesson.numberOfPeople} ${
          lesson.numberOfPeople === 1 ? 'person' : 'people'
        })`,
        startDate: lessonYmd,
        endDate: lessonYmd,
        status: lesson.status,
        totalPrice: lesson.totalPrice,
        createdAt: lesson.createdAt,
      }
    })

    const allBookings = [...bookings, ...lessons]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8)

    const mapPickupItem = (b: (typeof todayPickupsRaw)[number]) => ({
      id: b.id,
      bookingNumber: b.bookingNumber,
      customer: `${b.firstName} ${b.lastName}`.trim(),
      phoneNumber: b.phoneNumber,
      equipment: formatProductsList(b.products),
      startDate: b.startDate,
      endDate: b.endDate,
      startTime: b.startTime,
      status: b.status,
      paymentStatus: b.paymentStatus,
      totalPrice: b.totalPrice,
      locale: b.locale,
      whatsappReminderSentAt: pickupReminderMap[b.id] ?? null,
      photoCounts: summarizePhotoCounts(b.photos),
      agreement: summarizeAgreement(b.agreement),
    })

    const buildGearPrepSummary = (bookingsRaw: typeof todayPickupsRaw) => {
      const grouped = new Map<string, { productType: string; totalQuantity: number; specs: string[] }>()
      for (const b of bookingsRaw) {
        for (const bp of b.products) {
          const typeKey = bp.product.type
          const entry = grouped.get(typeKey) ?? {
            productType: typeKey,
            totalQuantity: 0,
            specs: [],
          }
          entry.totalQuantity += bp.quantity
          const spec = formatItemSpecsSummary(bp.details) || bp.product.size || ''
          if (spec) {
            entry.specs.push(`${spec}${bp.quantity > 1 ? ` ×${bp.quantity}` : ''} (${b.bookingNumber})`)
          }
          grouped.set(typeKey, entry)
        }
      }
      return Array.from(grouped.values()).sort(
        (a, b) => b.totalQuantity - a.totalQuantity || a.productType.localeCompare(b.productType),
      )
    }

    const pickups = todayPickupsRaw.map(mapPickupItem)
    const tomorrowPickups = tomorrowPickupsRaw.map(mapPickupItem)
    const todayPrepSummary = buildGearPrepSummary(todayPickupsRaw)
    const tomorrowPrepSummary = buildGearPrepSummary(tomorrowPickupsRaw)

    const returnsPriority = (item: { isOverdue: boolean; status: BookingStatus }) => {
      if (item.isOverdue) return 0
      if (item.status === BookingStatus.PICKED_UP) return 1
      if (item.status === BookingStatus.CONFIRMED) return 2
      return 3
    }

    const returns = todayReturnsRaw
      .map((b) => {
        const isOverdue = b.endDate < todayStart && b.status === BookingStatus.PICKED_UP
        return {
          id: b.id,
          bookingNumber: b.bookingNumber,
          customer: `${b.firstName} ${b.lastName}`.trim(),
          phoneNumber: b.phoneNumber,
          equipment: formatProductsList(b.products),
          startDate: b.startDate,
          endDate: b.endDate,
          status: b.status,
          paymentStatus: b.paymentStatus,
          totalPrice: b.totalPrice,
          locale: b.locale,
          isOverdue,
          photoCounts: summarizePhotoCounts(b.photos),
          agreement: summarizeAgreement(b.agreement),
        }
      })
      .sort((a, b) => returnsPriority(a) - returnsPriority(b))

    const mapDashboardLessons = (lessonsRaw: typeof todayLessonsRaw) => {
      const lessonCandidates: LessonTimeCandidate[] = lessonsRaw.map((l) => {
        const assignedTeacherIds = extractLessonTeachers(l).map((t) => t.id)
        return {
          id: l.id,
          bookingNumber: l.bookingNumber,
          teacherId: assignedTeacherIds[0] ?? null,
          teacherIds: assignedTeacherIds,
          date: formatUtcYmd(l.date),
          startTime: l.startTime,
          duration: l.duration,
          status: l.status,
          customer: `${l.firstName} ${l.lastName}`.trim(),
        }
      })

      return lessonsRaw.map((l) => {
        const dateYmd = formatUtcYmd(l.date)
        const assignedTeachers = extractLessonTeachers(l)
        const assignedTeacherIds = assignedTeachers.map((t) => t.id)
        const { clashes, busyTeachers } = computeLessonClashesAndBusyTeachers(
          {
            id: l.id,
            teacherId: assignedTeacherIds[0] ?? null,
            teacherIds: assignedTeacherIds,
            date: dateYmd,
            startTime: l.startTime,
            duration: l.duration,
            status: l.status,
          },
          lessonCandidates,
        )

        return {
          id: l.id,
          bookingNumber: l.bookingNumber,
          customer: `${l.firstName} ${l.lastName}`.trim(),
          phoneNumber: l.phoneNumber,
          lessonType: l.lessonType,
          level: l.level,
          language: l.language,
          numberOfPeople: l.numberOfPeople,
          duration: l.duration,
          startTime: l.startTime,
          endTime: formatEndTime(l.startTime, l.duration),
          teacherIds: assignedTeacherIds,
          teachers: assignedTeachers,
          teacherId: assignedTeacherIds[0] ?? null,
          teacherName: formatTeacherNames(assignedTeachers),
          status: l.status,
          totalPrice: l.totalPrice,
          whatsappReminderSentAt: lessonReminderMap[l.id] ?? null,
          clashes,
          busyTeachers,
        }
      })
    }

    const todayLessons = mapDashboardLessons(todayLessonsRaw)
    const tomorrowLessons = mapDashboardLessons(tomorrowLessonsRaw)

    const todayBookingGuestsCount = todayBookingGuests.reduce(
      (sum, b) => sum + resolveRentalGuestCount(b.numberOfPeople, b.participants),
      0,
    )
    const tomorrowBookingGuestsCount = tomorrowBookingGuests.reduce(
      (sum, b) => sum + resolveRentalGuestCount(b.numberOfPeople, b.participants),
      0,
    )
    const todayGuests = todayBookingGuestsCount + (todayLessonGuests._sum.numberOfPeople ?? 0)
    const tomorrowGuests = tomorrowBookingGuestsCount + (tomorrowLessonGuests._sum.numberOfPeople ?? 0)
    const todayRevenue = (todayBookingRevenue._sum.totalPrice ?? 0) + (todayLessonRevenue._sum.totalPrice ?? 0)
    const weekRevenue = (weekBookingRevenue._sum.totalPrice ?? 0) + (weekLessonRevenue._sum.totalPrice ?? 0)
    const unpaidTodayPickups = todayPickupsRaw.filter((b) => b.paymentStatus !== 'PAID').length

    return NextResponse.json({
      stats: {
        totalBookings: totalBookings + totalLessons,
        activeRentals: activeRentals + activeLessons,
        totalRevenue: (revenue._sum.totalPrice ?? 0) + (lessonsRevenue._sum.totalPrice ?? 0),
        totalProducts,
        todayGuests,
        tomorrowGuests,
        todayPickupsCount: pickups.length,
        tomorrowPickupsCount: tomorrowPickups.length,
        todayReturnsCount: returns.length,
        todayLessonsCount: todayLessons.length,
        tomorrowLessonsCount: tomorrowLessons.length,
        todayRevenue,
        weekRevenue,
      },
      alerts: {
        pendingBookings,
        pendingLessons,
        overdueReturns,
        unassignedLessons,
        unpaidTodayPickups,
      },
      todayWork: {
        date: todayYmd,
        pickups,
        prepSummary: todayPrepSummary,
        returns,
        lessons: todayLessons,
      },
      tomorrowWork: {
        date: tomorrowYmd,
        pickups: tomorrowPickups,
        prepSummary: tomorrowPrepSummary,
        lessons: tomorrowLessons,
      },
      bookings: allBookings,
    })
  } catch (error) {
    console.error('Failed to load admin overview', error)
    return NextResponse.json({ message: 'Failed to load admin overview' }, { status: 500 })
  }
}
