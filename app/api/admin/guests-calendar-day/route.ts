import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus } from '@/app/generated/prisma/enums'
import { businessDayEnd, businessDayStart, formatUtcYmd, isYmd, utcDayEnd, utcDayStart } from '@/lib/date-range'
import { formatItemSpecsSummary } from '@/lib/item-specs'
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
        include: LESSON_TEACHERS_INCLUDE,
      }),
    ])

    const bookingItems = bookings.map((booking) => {
      const equipmentList = booking.products
        .map((bp) => {
          const specs = formatItemSpecsSummary(bp.details)
          return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
        })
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
        numberOfPeople: resolveRentalGuestCount(booking.numberOfPeople, booking.participants),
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
      const assignedTeachers = extractLessonTeachers(lesson)
      const assignedTeacherIds = assignedTeachers.map((t) => t.id)
      const teacherName = formatTeacherNames(assignedTeachers)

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
        teacherIds: assignedTeacherIds,
        teachers: assignedTeachers,
        teacherId: assignedTeacherIds[0] ?? null,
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

