import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { BookingStatus } from '@/app/generated/prisma/enums'
import {
  addDaysYmd,
  businessDayEnd,
  businessDayStart,
  formatUtcYmd,
  getTodayTbilisiYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const todayYmd = getTodayTbilisiYmd()
    const tomorrowYmd = addDaysYmd(todayYmd, 1)

    const todayStart = businessDayStart(todayYmd)!
    const todayEnd = businessDayEnd(todayYmd)!
    const tomorrowStart = businessDayStart(tomorrowYmd)!
    const tomorrowEnd = businessDayEnd(tomorrowYmd)!

    const todayLessonStart = utcDayStart(todayYmd)!
    const todayLessonEnd = utcDayEnd(todayYmd)!
    const tomorrowLessonStart = utcDayStart(tomorrowYmd)!
    const tomorrowLessonEnd = utcDayEnd(tomorrowYmd)!

    const [totalBookings, activeRentals, revenue, totalProducts, recentBookings, totalLessons, activeLessons, lessonsRevenue, recentLessons, todayBookingGuests, tomorrowBookingGuests, todayLessonGuests, tomorrowLessonGuests] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({
        where: {
          status: {
            in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
          },
        },
      }),
      prisma.booking.aggregate({
        _sum: { totalPrice: true },
        where: {
          status: {
            in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED],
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
            in: ['PENDING', 'CONFIRMED'],
          },
        },
      }),
      prisma.lesson.aggregate({
        _sum: { totalPrice: true },
        where: {
          status: {
            in: ['CONFIRMED', 'COMPLETED'],
          },
        },
      }),
      prisma.lesson.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { teacher: true },
      }),
      // Guests on today: bookings spanning today (1 per booking), exclude cancelled
      prisma.booking.count({
        where: {
          status: { not: BookingStatus.CANCELLED },
          startDate: { lte: todayEnd },
          endDate: { gte: todayStart },
        },
      }),
      // Guests tomorrow: bookings spanning tomorrow
      prisma.booking.count({
        where: {
          status: { not: BookingStatus.CANCELLED },
          startDate: { lte: tomorrowEnd },
          endDate: { gte: tomorrowStart },
        },
      }),
      // Lesson guests today: sum of numberOfPeople for lessons on today
      prisma.lesson.aggregate({
        _sum: { numberOfPeople: true },
        where: {
          status: { not: 'CANCELLED' },
          date: { gte: todayLessonStart, lte: todayLessonEnd },
        },
      }),
      // Lesson guests tomorrow
      prisma.lesson.aggregate({
        _sum: { numberOfPeople: true },
        where: {
          status: { not: 'CANCELLED' },
          date: { gte: tomorrowLessonStart, lte: tomorrowLessonEnd },
        },
      }),
    ])

    const bookings = recentBookings.map((booking) => {
      const equipmentList = booking.products
        .map((bp) => `${bp.product.type.replace(/_/g, ' ')}${bp.product.size ? ` (${bp.product.size})` : ''}`)
        .join(', ')
      return {
        id: booking.id,
        type: 'booking',
        customer: `${booking.firstName} ${booking.lastName}`,
        email: booking.email,
        phoneNumber: booking.phoneNumber,
        equipment: equipmentList || '—',
        startDate: booking.startDate,
        endDate: booking.endDate,
        status: booking.status,
        totalPrice: booking.totalPrice,
        createdAt: booking.createdAt,
      }
    })

    const lessons = recentLessons.map((lesson) => {
      const lessonTypeLabel = lesson.lessonType === 'SKI' ? 'Ski' : 'Snowboard'
      const levelLabel = lesson.level === 'BEGINNER' ? 'Beginner' : lesson.level === 'INTERMEDIATE' ? 'Intermediate' : 'Expert'
      const teacherName = lesson.teacher ? `${lesson.teacher.firstname} ${lesson.teacher.lastname}` : null
      const lessonYmd = formatUtcYmd(lesson.date)
      return {
        id: lesson.id,
        type: 'lesson',
        customer: `${lesson.firstName} ${lesson.lastName}`,
        teacher: lesson.teacher ? { id: lesson.teacher.id, firstname: lesson.teacher.firstname, lastname: lesson.teacher.lastname } : null,
        teacherName,
        email: lesson.email,
        phoneNumber: lesson.phoneNumber,
        equipment: `${lessonTypeLabel} Lesson (${levelLabel}, ${lesson.numberOfPeople} ${lesson.numberOfPeople === 1 ? 'person' : 'people'})`,
        startDate: lessonYmd,
        endDate: lessonYmd,
        status: lesson.status,
        totalPrice: lesson.totalPrice,
        createdAt: lesson.createdAt,
      }
    })

    // Combine and sort by submission time (most recently created first)
    const allBookings = [...bookings, ...lessons]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8)

    const todayGuests = todayBookingGuests + (todayLessonGuests._sum.numberOfPeople ?? 0)
    const tomorrowGuests = tomorrowBookingGuests + (tomorrowLessonGuests._sum.numberOfPeople ?? 0)

    return NextResponse.json({
      stats: {
        totalBookings: totalBookings + totalLessons,
        activeRentals: activeRentals + activeLessons,
        totalRevenue: (revenue._sum.totalPrice ?? 0) + (lessonsRevenue._sum.totalPrice ?? 0),
        totalProducts,
        todayGuests,
        tomorrowGuests,
      },
      bookings: allBookings,
    })
  } catch (error) {
    console.error('Failed to load admin overview', error)
    return NextResponse.json({ message: 'Failed to load admin overview' }, { status: 500 })
  }
}

