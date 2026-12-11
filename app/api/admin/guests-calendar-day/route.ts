import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { BookingStatus } from '@/app/generated/prisma/enums'
import { businessDayEnd, businessDayStart, formatUtcYmd, isYmd, utcDayEnd, utcDayStart } from '@/lib/date-range'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const date = searchParams.get('date') // YYYY-MM-DD

    if (!isYmd(date)) {
      return NextResponse.json({ message: 'Invalid or missing date (expected YYYY-MM-DD)' }, { status: 400 })
    }

    const start = businessDayStart(date)!
    const end = businessDayEnd(date)!
    const lessonStart = utcDayStart(date)!
    const lessonEnd = utcDayEnd(date)!

    const [bookings, lessons] = await Promise.all([
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          startDate: { lte: end },
          endDate: { gte: start },
        },
        orderBy: { startDate: 'asc' },
        include: {
          products: {
            include: {
              product: true,
            },
          },
        },
      }),
      prisma.lesson.findMany({
        where: {
          status: { not: 'CANCELLED' },
          date: { gte: lessonStart, lte: lessonEnd },
        },
        orderBy: { startTime: 'asc' },
        include: { teacher: true },
      }),
    ])

    const bookingItems = bookings.map((booking) => {
      const equipmentList = booking.products
        .map((bp) => `${bp.product.type.replace(/_/g, ' ')}${bp.product.size ? ` (${bp.product.size})` : ''}`)
        .join(', ')

      return {
        id: booking.id,
        bookingNumber: booking.bookingNumber,
        type: 'booking' as const,
        customer: `${booking.firstName} ${booking.lastName}`,
        firstName: booking.firstName,
        lastName: booking.lastName,
        email: booking.email,
        phoneNumber: booking.phoneNumber,
        personalId: booking.personalId,
        numberOfPeople: booking.numberOfPeople ? parseInt(booking.numberOfPeople, 10) || null : null,
        equipment: equipmentList || '—',
        startDate: booking.startDate,
        endDate: booking.endDate,
        status: booking.status,
        totalPrice: booking.totalPrice,
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      }
    })

    const lessonItems = lessons.map((lesson) => {
      const lessonTypeLabel = lesson.lessonType === 'SKI' ? 'Ski' : 'Snowboard'
      const levelLabel =
        lesson.level === 'BEGINNER' ? 'Beginner' : lesson.level === 'INTERMEDIATE' ? 'Intermediate' : 'Expert'
      const teacherName = lesson.teacher ? `${lesson.teacher.firstname} ${lesson.teacher.lastname}` : null

      return {
        id: lesson.id,
        bookingNumber: lesson.bookingNumber,
        type: 'lesson' as const,
        customer: `${lesson.firstName} ${lesson.lastName}`,
        firstName: lesson.firstName,
        lastName: lesson.lastName,
        email: lesson.email,
        phoneNumber: lesson.phoneNumber,
        personalId: lesson.personalId,
        numberOfPeople: lesson.numberOfPeople,
        duration: lesson.duration,
        lessonType: lesson.lessonType,
        level: lesson.level,
        language: lesson.language,
        teacherId: lesson.teacherId,
        teacherName,
        description: `${lessonTypeLabel} (${levelLabel}, ${lesson.numberOfPeople} ${
          lesson.numberOfPeople === 1 ? 'person' : 'people'
        }, ${lesson.duration}h)`,
        date: formatUtcYmd(lesson.date),
        startTime: lesson.startTime,
        status: lesson.status,
        totalPrice: lesson.totalPrice,
        createdAt: lesson.createdAt,
        updatedAt: lesson.updatedAt,
      }
    })

    const totalBookingGuests = bookingItems.reduce((sum, b) => sum + (b.numberOfPeople || 0), 0)
    const totalLessonGuests = lessonItems.reduce((sum, l) => sum + (l.numberOfPeople || 0), 0)

    return NextResponse.json({
      date,
      summary: {
        totalGuests: totalBookingGuests + totalLessonGuests,
        bookingGuests: totalBookingGuests,
        lessonGuests: totalLessonGuests,
        bookingsCount: bookingItems.length,
        lessonsCount: lessonItems.length,
      },
      bookings: bookingItems,
      lessons: lessonItems,
    })
  } catch (error) {
    console.error('Failed to load guests calendar day details', error)
    return NextResponse.json({ message: 'Failed to load guests calendar day details' }, { status: 500 })
  }
}

