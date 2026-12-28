import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import * as XLSX from 'xlsx'
import type { Prisma } from '@/app/generated/prisma/client'
import { BookingStatus, LessonStatus, PaymentStatus, ProductType } from '@/app/generated/prisma/enums'
import {
  businessDayEnd,
  businessDayStart,
  extractPhoneSearchDigits,
  formatTbilisiYmd,
  formatUtcYmd,
  getTodayTbilisiYmd,
  normalizeYmdRange,
  tokenizeSearch,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { formatItemSpecsSummary, SPECIAL_PRODUCT_TYPES } from '@/lib/item-specs'
import {
  extractLessonTeachers,
  formatTeacherNames,
  LESSON_TEACHERS_INCLUDE,
} from '@/lib/lesson-teachers'

const SPECIAL_TYPES = Array.from(SPECIAL_PRODUCT_TYPES) as ProductType[]

export const dynamic = 'force-dynamic'

function sanitizeCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return value
  const str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`
  }
  return str
}

function formatAllGuestsForExport(participants: unknown): string {
  if (!Array.isArray(participants) || participants.length <= 1) return ''
  return participants
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((person) => {
      const name = `${typeof person.firstName === 'string' ? person.firstName.trim() : ''} ${
        typeof person.lastName === 'string' ? person.lastName.trim() : ''
      }`.trim()
      const details = [
        typeof person.email === 'string' ? person.email.trim() : '',
        typeof person.phoneNumber === 'string' ? person.phoneNumber.trim() : '',
        typeof person.personalId === 'string' ? person.personalId.trim() : '',
      ]
        .filter(Boolean)
        .join(', ')
      return details ? `${name || 'Guest'} (${details})` : name
    })
    .filter(Boolean)
    .join('; ')
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const specialParam = searchParams.get('special')
    const productTypeParam = searchParams.get('productType')
    const paymentStatusParam = searchParams.get('paymentStatus')
    const searchTokens = tokenizeSearch(searchParams.get('search'))
    const { from: dateFrom, to: dateTo } = normalizeYmdRange(
      searchParams.get('dateFrom'),
      searchParams.get('dateTo'),
    )

    const validProductType =
      productTypeParam && Object.values(ProductType).includes(productTypeParam as ProductType)
        ? (productTypeParam as ProductType)
        : null
    const validPaymentStatus =
      paymentStatusParam && Object.values(PaymentStatus).includes(paymentStatusParam as PaymentStatus)
        ? (paymentStatusParam as PaymentStatus)
        : null

    const isStatusParam = Boolean(status && status !== 'all')
    const isRentalOnlyStatus =
      (isStatusParam &&
        Object.values(BookingStatus).includes(status as BookingStatus) &&
        !Object.values(LessonStatus).includes(status as LessonStatus)) ||
      specialParam === 'only' ||
      Boolean(validProductType) ||
      Boolean(validPaymentStatus)

    const bookingWhere: Prisma.BookingWhereInput = {}
    const bookingAnd: Prisma.BookingWhereInput[] = []
    if (status && Object.values(BookingStatus).includes(status as BookingStatus)) {
      bookingWhere.status = status as BookingStatus
    }
    if (validPaymentStatus) {
      bookingWhere.paymentStatus = validPaymentStatus
    }
    if (specialParam === 'only') {
      bookingAnd.push({ products: { some: { product: { type: { in: SPECIAL_TYPES } } } } })
    } else if (specialParam === 'exclude') {
      bookingAnd.push({ products: { none: { product: { type: { in: SPECIAL_TYPES } } } } })
    }
    if (validProductType) {
      bookingAnd.push({ products: { some: { product: { type: validProductType } } } })
    }
    if (dateFrom) bookingWhere.endDate = { gte: businessDayStart(dateFrom)! }
    if (dateTo) bookingWhere.startDate = { lte: businessDayEnd(dateTo)! }
    if (searchTokens.length > 0) {
      for (const token of searchTokens) {
        const normalizedBookingToken = token.replace(/^#+/, '') || token
        const phoneDigits = extractPhoneSearchDigits(token)
        bookingAnd.push({
          OR: [
            { bookingNumber: { contains: normalizedBookingToken, mode: 'insensitive' } },
            { firstName: { contains: token, mode: 'insensitive' } },
            { lastName: { contains: token, mode: 'insensitive' } },
            { email: { contains: token, mode: 'insensitive' } },
            { phoneNumber: { contains: token, mode: 'insensitive' } },
            ...(phoneDigits ? [{ phoneNumber: { contains: phoneDigits, mode: 'insensitive' as const } }] : []),
            { personalId: { contains: token, mode: 'insensitive' } },
          ],
        })
      }
    }
    if (bookingAnd.length > 0) {
      bookingWhere.AND = bookingAnd
    }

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
    if (searchTokens.length > 0) {
      lessonWhere.AND = searchTokens.map((token) => {
        const normalizedBookingToken = token.replace(/^#+/, '') || token
        const phoneDigits = extractPhoneSearchDigits(token)
        return {
          OR: [
            { bookingNumber: { contains: normalizedBookingToken, mode: 'insensitive' } },
            { firstName: { contains: token, mode: 'insensitive' } },
            { lastName: { contains: token, mode: 'insensitive' } },
            { email: { contains: token, mode: 'insensitive' } },
            { phoneNumber: { contains: token, mode: 'insensitive' } },
            ...(phoneDigits ? [{ phoneNumber: { contains: phoneDigits, mode: 'insensitive' as const } }] : []),
            { personalId: { contains: token, mode: 'insensitive' } },
            {
              lessonTeachers: {
                some: {
                  teacher: {
                    OR: [
                      { firstname: { contains: token, mode: 'insensitive' } },
                      { lastname: { contains: token, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            },
          ],
        }
      })
    }

    // Fetch filtered bookings and lessons
    const [bookings, lessons] = await Promise.all([
      prisma.booking.findMany({
        where: bookingWhere,
        orderBy: { createdAt: 'desc' },
        include: {
          products: {
            include: {
              product: true,
            },
          },
        },
      }),
      isRentalOnlyStatus
        ? Promise.resolve([])
        : prisma.lesson.findMany({
            where: lessonWhere,
            orderBy: { createdAt: 'desc' },
            include: LESSON_TEACHERS_INCLUDE,
          }),
    ])

    // Format bookings data with uniform columns matching lessons
    const formattedBookings = bookings.map((booking) => {
      const equipmentList = booking.products
        .map((bp) => {
          const specs = formatItemSpecsSummary(bp.details)
          const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
          return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
        })
        .join(', ')

      return {
        'Booking Number': sanitizeCell(booking.bookingNumber),
        'Type': 'Equipment',
        'First Name': sanitizeCell(booking.firstName),
        'Last Name': sanitizeCell(booking.lastName),
        'Email': sanitizeCell(booking.email),
        'Phone': sanitizeCell(booking.phoneNumber),
        'Personal ID': sanitizeCell(booking.personalId || ''),
        'All Guests': sanitizeCell(formatAllGuestsForExport(booking.participants)),
        'Teacher': '',
        'Equipment': sanitizeCell(equipmentList || '—'),
        'Start Date': formatTbilisiYmd(booking.startDate),
        'End Date': formatTbilisiYmd(booking.endDate),
        'Start Time': sanitizeCell(booking.startTime || ''),
        'Duration': booking.duration ? `${booking.duration}h` : '',
        'People': sanitizeCell(booking.numberOfPeople || '1'),
        'Status': booking.status,
        'Payment Status': booking.paymentStatus,
        'Total Price': booking.totalPrice,
      }
    })

    // Format lessons data
    const formattedLessons = lessons.map((lesson) => {
      const lessonTypeLabel = lesson.lessonType === 'SKI' ? 'Ski' : 'Snowboard'
      const levelLabel = lesson.level === 'BEGINNER' ? 'Beginner' : lesson.level === 'INTERMEDIATE' ? 'Intermediate' : 'Expert'
      const equipment = `${lessonTypeLabel} Lesson (${levelLabel}, ${lesson.numberOfPeople} ${lesson.numberOfPeople === 1 ? 'person' : 'people'}, ${lesson.duration}h)`
      const teacherName = formatTeacherNames(extractLessonTeachers(lesson)) ?? ''
      const lessonYmd = formatUtcYmd(lesson.date)

      return {
        'Booking Number': sanitizeCell(lesson.bookingNumber),
        'Type': 'Lesson',
        'First Name': sanitizeCell(lesson.firstName),
        'Last Name': sanitizeCell(lesson.lastName),
        'Email': sanitizeCell(lesson.email),
        'Phone': sanitizeCell(lesson.phoneNumber),
        'Personal ID': sanitizeCell(lesson.personalId || ''),
        'All Guests': sanitizeCell(formatAllGuestsForExport(lesson.participants)),
        'Teacher': sanitizeCell(teacherName),
        'Equipment': sanitizeCell(equipment),
        'Start Date': lessonYmd,
        'End Date': lessonYmd,
        'Start Time': sanitizeCell(lesson.startTime),
        'Duration': `${lesson.duration}h`,
        'People': String(lesson.numberOfPeople),
        'Status': lesson.status,
        'Payment Status': '',
        'Total Price': lesson.totalPrice,
      }
    })

    // Combine all data
    const allData = [...formattedBookings, ...formattedLessons]

    // Create workbook and worksheet
    const worksheet = XLSX.utils.json_to_sheet(allData)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Bookings')

    // Generate Excel file buffer
    const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })

    // Generate filename with current Tbilisi date
    const date = getTodayTbilisiYmd()
    const filename = `bookings_${date}.xlsx`

    // Return Excel file
    return new NextResponse(excelBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (error) {
    console.error('Failed to export bookings', error)
    return NextResponse.json({ message: 'Failed to export bookings' }, { status: 500 })
  }
}
