import { NextResponse } from 'next/server'
import { normalizeLocale, sendRentalBookingEmail } from '@/lib/booking-email'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import { businessDayEnd, businessDayStart, normalizeYmdRange, utcDayEnd, utcDayStart } from '@/lib/date-range'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const { from: dateFrom, to: dateTo } = normalizeYmdRange(
      searchParams.get('dateFrom'), // YYYY-MM-DD
      searchParams.get('dateTo'), // YYYY-MM-DD
    )

    // Pagination is opt-in. The admin page shows bookings and lessons as one merged
    // list sorted by startDate/date, so we fetch up to `safePage * limit` from each
    // table, merge+sort deterministically, and slice to the exact page.
    const limitParam = searchParams.get('limit')
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)

    const where: Prisma.BookingWhereInput = {}
    if (status && Object.values(BookingStatus).includes(status as BookingStatus)) {
      where.status = status as BookingStatus
    }
    // A rental is shown for a date range when its rental period overlaps that range
    // (e.g. picking 10 Dec shows a 9–12 Dec rental). Days are interpreted in the
    // business timezone because booking dates are stored from the customer's local time.
    if (dateFrom) {
      where.endDate = { gte: businessDayStart(dateFrom)! }
    }
    if (dateTo) {
      where.startDate = { lte: businessDayEnd(dateTo)! }
    }

    // Lesson.date is a pure calendar date (@db.Date stored at UTC midnight).
    const lessonWhere: Prisma.LessonWhereInput = {}
    if (status && Object.values(LessonStatus).includes(status as LessonStatus)) {
      lessonWhere.status = status as LessonStatus
    }
    if (dateFrom || dateTo) {
      lessonWhere.date = {
        ...(dateFrom ? { gte: utcDayStart(dateFrom)! } : {}),
        ...(dateTo ? { lte: utcDayEnd(dateTo)! } : {}),
      }
    }

    const [totalBookings, totalLessons] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.lesson.count({ where: lessonWhere }),
    ])

    const total = totalBookings + totalLessons
    const totalPages = limit ? Math.max(1, Math.ceil(total / limit)) : 1
    const safePage = limit ? Math.min(page, totalPages) : 1
    const skip = limit ? (safePage - 1) * limit : 0
    const takeCount = limit ? safePage * limit : undefined

    if (total === 0) {
      return NextResponse.json({
        bookings: [],
        pagination: {
          total: 0,
          page: 1,
          limit: limit ?? 0,
          totalPages: 1,
        },
      })
    }

    const [bookings, lessons] = await Promise.all([
      prisma.booking.findMany({
        where,
        take: takeCount,
        // Order by booking start date (latest first) with deterministic tie-breakers
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        include: {
          products: {
            include: {
              product: true,
            },
          },
        },
      }),
      prisma.lesson.findMany({
        where: lessonWhere,
        take: takeCount,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        include: { teacher: true },
      }),
    ])

    const formattedBookings = bookings.map((booking) => {
      const equipmentList = booking.products
        .map((bp) => `${bp.product.type.replace(/_/g, ' ')}${bp.product.size ? ` (${bp.product.size})` : ''}`)
        .join(', ')
      return {
        id: booking.id,
        type: 'booking',
        customer: `${booking.firstName} ${booking.lastName}`,
        firstName: booking.firstName,
        lastName: booking.lastName,
        email: booking.email,
        phoneNumber: booking.phoneNumber,
        personalId: booking.personalId,
        equipment: equipmentList || '—',
        productIds: booking.products.map((bp) => bp.productId),
        startDate: booking.startDate,
        endDate: booking.endDate,
        status: booking.status,
        totalPrice: booking.totalPrice,
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      }
    })

    const formattedLessons = lessons.map((lesson) => {
      const lessonTypeLabel = lesson.lessonType === 'SKI' ? 'Ski' : 'Snowboard'
      const levelLabel = lesson.level === 'BEGINNER' ? 'Beginner' : lesson.level === 'INTERMEDIATE' ? 'Intermediate' : 'Expert'
      const teacherName = lesson.teacher ? `${lesson.teacher.firstname} ${lesson.teacher.lastname}` : null
      return {
        id: lesson.id,
        type: 'lesson',
        customer: `${lesson.firstName} ${lesson.lastName}`,
        teacherId: lesson.teacherId,
        teacher: lesson.teacher ? { id: lesson.teacher.id, firstname: lesson.teacher.firstname, lastname: lesson.teacher.lastname } : null,
        teacherName,
        firstName: lesson.firstName,
        lastName: lesson.lastName,
        email: lesson.email,
        phoneNumber: lesson.phoneNumber,
        personalId: lesson.personalId,
        equipment: `${lessonTypeLabel} Lesson (${levelLabel}, ${lesson.numberOfPeople} ${lesson.numberOfPeople === 1 ? 'person' : 'people'}, ${lesson.duration}h)`,
        productIds: [],
        startDate: lesson.date,
        endDate: lesson.date,
        status: lesson.status,
        totalPrice: lesson.totalPrice,
        createdAt: lesson.createdAt,
        updatedAt: lesson.updatedAt,
      }
    })

    // Combine and sort by booking/lesson date (latest first) with deterministic tie-breakers
    const allBookings = [...formattedBookings, ...formattedLessons].sort((a, b) => {
      const dateA = new Date(a.startDate).getTime()
      const dateB = new Date(b.startDate).getTime()
      if (dateB !== dateA) return dateB - dateA
      const createdA = new Date(a.createdAt).getTime()
      const createdB = new Date(b.createdAt).getTime()
      if (createdB !== createdA) return createdB - createdA
      return b.id.localeCompare(a.id)
    })

    const paginatedBookings = limit ? allBookings.slice(skip, skip + limit) : allBookings

    return NextResponse.json({
      bookings: paginatedBookings,
      pagination: {
        total,
        page: safePage,
        limit: limit ?? total,
        totalPages,
      },
    })
  } catch (error) {
    console.error('Failed to load bookings', error)
    return NextResponse.json({ message: 'Failed to load bookings' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      productIds, // Changed from productId to productIds (array)
      firstName,
      lastName,
      phoneNumber,
      email,
      personalId,
      startDate,
      endDate,
      totalPrice,
      status = BookingStatus.PENDING,
      locale,
    } = body

    // Support both old format (single productId) and new format (productIds array)
    const productIdArray = productIds || (body.productId ? [body.productId] : [])

    if (!productIdArray || productIdArray.length === 0 || !firstName || !lastName || !phoneNumber || !email || !personalId || !startDate || !endDate || !totalPrice) {
      return NextResponse.json({ message: 'Missing required fields' }, { status: 400 })
    }

    const booking = await prisma.booking.create({
      data: {
        firstName,
        lastName,
        phoneNumber,
        email,
        personalId,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        totalPrice: parseFloat(totalPrice),
        status: status as BookingStatus,
        locale: normalizeLocale(locale),
        products: {
          create: productIdArray.map((productId: string) => ({
            productId,
          })),
        },
      },
      include: {
        products: {
          include: {
            product: true,
          },
        },
      },
    })

    const equipmentList = booking.products
      .map((bp) => `${bp.product.type.replace(/_/g, ' ')}${bp.product.size ? ` (${bp.product.size})` : ''}`)
      .join(', ')

    const emailSent = booking.status === BookingStatus.CONFIRMED
      ? await sendRentalBookingEmail({
          locale: booking.locale,
          to: booking.email,
          firstName: booking.firstName,
          lastName: booking.lastName,
          phoneNumber: booking.phoneNumber,
          bookingId: booking.id,
          status: booking.status,
          startDate: booking.startDate,
          endDate: booking.endDate,
          startTime: booking.startTime,
          duration: booking.duration,
          numberOfPeople: booking.numberOfPeople,
          totalPrice: booking.totalPrice,
          products: booking.products.map((bp) => bp.product),
        })
      : false

    return NextResponse.json({
      emailSent,
      id: booking.id,
      customer: `${booking.firstName} ${booking.lastName}`,
      firstName: booking.firstName,
      lastName: booking.lastName,
      email: booking.email,
      phoneNumber: booking.phoneNumber,
      personalId: booking.personalId,
      equipment: equipmentList || '—',
      productIds: booking.products.map((bp) => bp.productId),
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
      totalPrice: booking.totalPrice,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    })
  } catch (error) {
    console.error('Failed to create booking', error)
    return NextResponse.json({ message: 'Failed to create booking' }, { status: 500 })
  }
}

