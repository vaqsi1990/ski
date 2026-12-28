import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import { normalizeLocale, sendRentalBookingEmail } from '@/lib/booking-email'
import {
  formatAdminBookingProducts,
  formatItemSpecsSummary,
  sanitizeOptionalProductDetails,
  SPECIAL_PRODUCT_TYPES,
} from '@/lib/item-specs'
import { summarizePhotoCounts } from '@/lib/booking-photos'
import { summarizeAgreement } from '@/lib/rental-agreement'
import {
  extractLessonTeachers,
  formatTeacherNames,
  LESSON_TEACHERS_INCLUDE,
} from '@/lib/lesson-teachers'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus, PaymentStatus, ProductType } from '@/app/generated/prisma/enums'
import { Prisma } from '@/app/generated/prisma/client'
import {
  type AdminSortOption,
  businessDayEnd,
  businessDayStart,
  extractPhoneSearchDigits,
  formatTbilisiYmd,
  getTodayTbilisiYmd,
  isYmd,
  normalizeYmdRange,
  parseAdminSort,
  tokenizeSearch,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'

export const dynamic = 'force-dynamic'

type BookingWithProducts = Prisma.BookingGetPayload<{
  include: {
    products: { include: { product: true } }
    photos: { select: { phase: true } }
    agreement: {
      select: {
        id: true
        status: true
        token: true
        signedAt: true
        signerName: true
      }
    }
  }
}>

type LessonWithTeacher = Prisma.LessonGetPayload<{
  include: typeof LESSON_TEACHERS_INCLUDE
}>

type SortableBookingItem = {
  id: string
  startDate: Date | string
  createdAt: Date | string
}

const SPECIAL_TYPES = Array.from(SPECIAL_PRODUCT_TYPES) as ProductType[]

function formatBooking(booking: BookingWithProducts) {
  const equipmentList = booking.products
    .map((bp) => {
      const specs = formatItemSpecsSummary(bp.details)
      const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
      return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
    })
    .join(', ')
  return {
    id: booking.id,
    bookingNumber: booking.bookingNumber,
    type: 'booking',
    customer: `${booking.firstName} ${booking.lastName}`,
    firstName: booking.firstName,
    lastName: booking.lastName,
    email: booking.email,
    phoneNumber: booking.phoneNumber,
    personalId: booking.personalId,
    participants: booking.participants ?? null,
    equipment: equipmentList || '—',
    productIds: booking.products.map((bp) => bp.productId),
    bookingProducts: formatAdminBookingProducts(booking.products),
    photoCounts: summarizePhotoCounts(booking.photos),
    agreement: summarizeAgreement(booking.agreement),
    numberOfPeople: booking.numberOfPeople,
    startTime: booking.startTime,
    duration: booking.duration,
    startDate: booking.startDate,
    endDate: booking.endDate,
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    isSpecial: booking.products.some((bp) => SPECIAL_PRODUCT_TYPES.has(bp.product.type)),
    totalPrice: booking.totalPrice,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  }
}

function formatLesson(lesson: LessonWithTeacher) {
  const lessonTypeLabel = lesson.lessonType === 'SKI' ? 'Ski' : 'Snowboard'
  const levelLabel = lesson.level === 'BEGINNER' ? 'Beginner' : lesson.level === 'INTERMEDIATE' ? 'Intermediate' : 'Expert'
  const assignedTeachers = extractLessonTeachers(lesson)
  const assignedTeacherIds = assignedTeachers.map((t) => t.id)
  const teacherName = formatTeacherNames(assignedTeachers)
  const year = lesson.date.getUTCFullYear()
  const month = String(lesson.date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(lesson.date.getUTCDate()).padStart(2, '0')
  const dateString = `${year}-${month}-${day}`
  return {
    id: lesson.id,
    bookingNumber: lesson.bookingNumber,
    type: 'lesson',
    customer: `${lesson.firstName} ${lesson.lastName}`,
    teacherIds: assignedTeacherIds,
    teachers: assignedTeachers,
    teacherId: assignedTeacherIds[0] ?? null,
    teacher: assignedTeachers[0] ?? null,
    teacherName,
    firstName: lesson.firstName,
    lastName: lesson.lastName,
    email: lesson.email,
    phoneNumber: lesson.phoneNumber,
    personalId: lesson.personalId,
    participants: lesson.participants ?? null,
    equipment: `${lessonTypeLabel} Lesson (${levelLabel}, ${lesson.numberOfPeople} ${lesson.numberOfPeople === 1 ? 'person' : 'people'}, ${lesson.duration}h)`,
    productIds: [],
    bookingProducts: [],
    photoCounts: { pickup: 0, return: 0, total: 0 },
    agreement: null,
    lessonType: lesson.lessonType,
    level: lesson.level,
    language: lesson.language,
    startTime: lesson.startTime,
    duration: lesson.duration,
    numberOfPeople: String(lesson.numberOfPeople),
    startDate: dateString,
    endDate: dateString,
    status: lesson.status,
    paymentStatus: null,
    isSpecial: false,
    totalPrice: lesson.totalPrice,
    createdAt: lesson.createdAt,
    updatedAt: lesson.updatedAt,
  }
}

function toNormalizedSortYmd(val: Date | string): string {
  if (typeof val === 'string') {
    if (isYmd(val)) return val
    const parsed = new Date(val)
    return Number.isNaN(parsed.getTime()) ? val : formatTbilisiYmd(parsed)
  }
  return formatTbilisiYmd(val)
}

function mergeAndSort<T extends SortableBookingItem>(
  formattedBookings: T[],
  formattedLessons: T[],
  mode: 'date_asc' | 'date_desc' | 'created_desc',
): T[] {
  return [...formattedBookings, ...formattedLessons].sort((a, b) => {
    if (mode !== 'created_desc') {
      const ymdA = toNormalizedSortYmd(a.startDate)
      const ymdB = toNormalizedSortYmd(b.startDate)
      if (ymdA !== ymdB) {
        return mode === 'date_asc' ? ymdA.localeCompare(ymdB) : ymdB.localeCompare(ymdA)
      }
    }
    const createdA = new Date(a.createdAt).getTime()
    const createdB = new Date(b.createdAt).getTime()
    if (createdB !== createdA) return createdB - createdA
    return b.id.localeCompare(a.id)
  })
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
    const sort: AdminSortOption = parseAdminSort(searchParams.get('sort'))
    const searchTokens = tokenizeSearch(searchParams.get('search'))
    const { from: dateFrom, to: dateTo } = normalizeYmdRange(
      searchParams.get('dateFrom'), // YYYY-MM-DD
      searchParams.get('dateTo'), // YYYY-MM-DD
    )

    // Pagination is opt-in. The admin page shows bookings and lessons as one merged
    // list, so we fetch only the necessary prefix from each table and slice to the page.
    const limitParam = searchParams.get('limit')
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)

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

    const where: Prisma.BookingWhereInput = {}
    const whereAnd: Prisma.BookingWhereInput[] = []
    if (status && Object.values(BookingStatus).includes(status as BookingStatus)) {
      where.status = status as BookingStatus
    }
    if (validPaymentStatus) {
      where.paymentStatus = validPaymentStatus
    }
    if (specialParam === 'only') {
      whereAnd.push({ products: { some: { product: { type: { in: SPECIAL_TYPES } } } } })
    } else if (specialParam === 'exclude') {
      whereAnd.push({ products: { none: { product: { type: { in: SPECIAL_TYPES } } } } })
    }
    if (validProductType) {
      whereAnd.push({ products: { some: { product: { type: validProductType } } } })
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
    if (searchTokens.length > 0) {
      for (const token of searchTokens) {
        const normalizedBookingToken = token.replace(/^#+/, '') || token
        const phoneDigits = extractPhoneSearchDigits(token)
        whereAnd.push({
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
    if (whereAnd.length > 0) {
      where.AND = whereAnd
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

    if (sort === 'upcoming') {
      const todayYmd = getTodayTbilisiYmd()
      const todayBookingCutoff = businessDayStart(todayYmd)!
      const todayLessonCutoff = utcDayStart(todayYmd)!

      const upcomingBookingWhere: Prisma.BookingWhereInput = { AND: [where, { endDate: { gte: todayBookingCutoff } }] }
      const pastBookingWhere: Prisma.BookingWhereInput = { AND: [where, { endDate: { lt: todayBookingCutoff } }] }
      const upcomingLessonWhere: Prisma.LessonWhereInput = { AND: [lessonWhere, { date: { gte: todayLessonCutoff } }] }
      const pastLessonWhere: Prisma.LessonWhereInput = { AND: [lessonWhere, { date: { lt: todayLessonCutoff } }] }

      const [upcomingBookingsCount, upcomingLessonsCount, pastBookingsCount, pastLessonsCount] = await Promise.all([
        prisma.booking.count({ where: upcomingBookingWhere }),
        isRentalOnlyStatus ? Promise.resolve(0) : prisma.lesson.count({ where: upcomingLessonWhere }),
        prisma.booking.count({ where: pastBookingWhere }),
        isRentalOnlyStatus ? Promise.resolve(0) : prisma.lesson.count({ where: pastLessonWhere }),
      ])

      const upcomingTotal = upcomingBookingsCount + upcomingLessonsCount
      const pastTotal = pastBookingsCount + pastLessonsCount
      const total = upcomingTotal + pastTotal
      const totalPages = limit ? Math.max(1, Math.ceil(total / limit)) : 1
      const safePage = limit ? Math.min(page, totalPages) : 1
      const skip = limit ? (safePage - 1) * limit : 0
      const endIndex = limit ? skip + limit : total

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

      const fetchUpcoming = skip < upcomingTotal
      const fetchPast = endIndex > upcomingTotal
      const upcomingEnd = Math.min(endIndex, upcomingTotal)
      const pastSkip = Math.max(0, skip - upcomingTotal)
      const pastEnd = endIndex - upcomingTotal

      const [upcomingBookings, upcomingLessons, pastBookings, pastLessons] = await Promise.all([
        fetchUpcoming
          ? prisma.booking.findMany({
              where: upcomingBookingWhere,
              take: limit ? upcomingEnd : undefined,
              orderBy: [{ startDate: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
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
            })
          : Promise.resolve([]),
        fetchUpcoming && !isRentalOnlyStatus
          ? prisma.lesson.findMany({
              where: upcomingLessonWhere,
              take: limit ? upcomingEnd : undefined,
              orderBy: [{ date: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
              include: LESSON_TEACHERS_INCLUDE,
            })
          : Promise.resolve([]),
        fetchPast
          ? prisma.booking.findMany({
              where: pastBookingWhere,
              take: limit ? pastEnd : undefined,
              orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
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
            })
          : Promise.resolve([]),
        fetchPast && !isRentalOnlyStatus
          ? prisma.lesson.findMany({
              where: pastLessonWhere,
              take: limit ? pastEnd : undefined,
              orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
              include: LESSON_TEACHERS_INCLUDE,
            })
          : Promise.resolve([]),
      ])

      const upcomingPageItems = fetchUpcoming
        ? mergeAndSort<SortableBookingItem>(
            upcomingBookings.map(formatBooking),
            upcomingLessons.map(formatLesson),
            'date_asc',
          ).slice(skip, upcomingEnd)
        : []

      const pastPageItems = fetchPast
        ? mergeAndSort<SortableBookingItem>(
            pastBookings.map(formatBooking),
            pastLessons.map(formatLesson),
            'date_desc',
          ).slice(pastSkip, pastEnd)
        : []

      return NextResponse.json({
        bookings: [...upcomingPageItems, ...pastPageItems],
        pagination: {
          total,
          page: safePage,
          limit: limit ?? total,
          totalPages,
        },
      })
    }

    const [totalBookings, totalLessons] = await Promise.all([
      prisma.booking.count({ where }),
      isRentalOnlyStatus ? Promise.resolve(0) : prisma.lesson.count({ where: lessonWhere }),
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

    const bookingOrderBy: Prisma.BookingOrderByWithRelationInput[] =
      sort === 'created_desc'
        ? [{ createdAt: 'desc' }, { id: 'desc' }]
        : [{ startDate: sort === 'date_asc' ? 'asc' : 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]

    const lessonOrderBy: Prisma.LessonOrderByWithRelationInput[] =
      sort === 'created_desc'
        ? [{ createdAt: 'desc' }, { id: 'desc' }]
        : [{ date: sort === 'date_asc' ? 'asc' : 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]

    const [bookings, lessons] = await Promise.all([
      prisma.booking.findMany({
        where,
        take: takeCount,
        orderBy: bookingOrderBy,
        include: {
          products: {
            include: {
              product: true,
            },
          },
          photos: {
            select: {
              phase: true,
            },
          },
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
      isRentalOnlyStatus
        ? Promise.resolve([])
        : prisma.lesson.findMany({
            where: lessonWhere,
            take: takeCount,
            orderBy: lessonOrderBy,
            include: LESSON_TEACHERS_INCLUDE,
          }),
    ])

    const allBookings = mergeAndSort<SortableBookingItem>(
      bookings.map(formatBooking),
      lessons.map(formatLesson),
      sort,
    )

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
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    const {
      productIds, // Changed from productId to productIds (array)
      firstName,
      lastName,
      phoneNumber,
      email,
      personalId,
      numberOfPeople,
      startDate,
      endDate,
      startTime,
      duration,
      totalPrice,
      status = BookingStatus.PENDING,
      paymentStatus = PaymentStatus.UNPAID,
      locale,
    } = body

    // Support both old format (single productId) and new format (productIds array)
    const rawProductIds: unknown[] = Array.isArray(productIds)
      ? productIds
      : body.productId
        ? [body.productId]
        : []
    const productIdArray = Array.from(
      new Set(rawProductIds.filter((id): id is string => typeof id === 'string' && id.trim() !== '')),
    )

    if (productIdArray.length === 0 || !firstName || !lastName || !phoneNumber || !email || !personalId || !startDate || !endDate || totalPrice === undefined || totalPrice === '') {
      return NextResponse.json({ message: 'Missing required fields' }, { status: 400 })
    }

    if (!Object.values(BookingStatus).includes(status as BookingStatus)) {
      return NextResponse.json({ message: 'Invalid booking status' }, { status: 400 })
    }
    if (!Object.values(PaymentStatus).includes(paymentStatus as PaymentStatus)) {
      return NextResponse.json({ message: 'Invalid payment status' }, { status: 400 })
    }

    const parsedPrice = Number(totalPrice)
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return NextResponse.json({ message: 'Total price must be a non-negative number' }, { status: 400 })
    }

    const parsedStartDate = typeof startDate === 'string' && isYmd(startDate) ? businessDayStart(startDate)! : new Date(startDate)
    const parsedEndDate = typeof endDate === 'string' && isYmd(endDate) ? businessDayStart(endDate)! : new Date(endDate)
    if (Number.isNaN(parsedStartDate.getTime()) || Number.isNaN(parsedEndDate.getTime())) {
      return NextResponse.json({ message: 'Invalid startDate or endDate' }, { status: 400 })
    }
    if (parsedEndDate < parsedStartDate) {
      return NextResponse.json({ message: 'End date must be on or after start date' }, { status: 400 })
    }

    const parsedDuration =
      duration !== undefined && duration !== null && duration !== '' ? parseInt(String(duration), 10) || null : null

    const sanitizedParticipants = Array.isArray(body.participants)
      ? body.participants
          .filter((entry: unknown): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
          .map((person: Record<string, unknown>) => ({
            firstName: typeof person.firstName === 'string' ? person.firstName.trim() : '',
            lastName: typeof person.lastName === 'string' ? person.lastName.trim() : '',
            email: typeof person.email === 'string' ? person.email.trim() : '',
            phoneNumber: typeof person.phoneNumber === 'string' ? person.phoneNumber.trim() : '',
            personalId: typeof person.personalId === 'string' ? person.personalId.trim() : '',
          }))
          .filter((p: { firstName: string; lastName: string; email: string }) => p.firstName || p.lastName || p.email)
      : []

    const productDetailsMap = new Map<string, Prisma.InputJsonValue | typeof Prisma.JsonNull>()
    if (Array.isArray(body.productDetails) && body.productDetails.length > 0) {
      const productsMeta = await prisma.product.findMany({
        where: { id: { in: productIdArray } },
        select: { id: true, type: true },
      })
      const typeById = new Map(productsMeta.map((p) => [p.id, p.type]))
      for (const entry of body.productDetails as unknown[]) {
        if (!entry || typeof entry !== 'object') continue
        const rec = entry as Record<string, unknown>
        const pid = typeof rec.productId === 'string' ? rec.productId.trim() : ''
        if (!pid || !typeById.has(pid)) continue
        const check = sanitizeOptionalProductDetails(rec.details, typeById.get(pid)!)
        if (!check.valid) {
          return NextResponse.json({ message: check.error }, { status: 400 })
        }
        productDetailsMap.set(
          pid,
          check.details.length > 0
            ? (check.details as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        )
      }
    }

    const booking = await prisma.booking.create({
      data: {
        firstName,
        lastName,
        phoneNumber,
        email,
        personalId,
        ...(sanitizedParticipants.length > 0
          ? { participants: sanitizedParticipants as Prisma.InputJsonValue }
          : {}),
        numberOfPeople: numberOfPeople ? String(numberOfPeople) : null,
        startDate: parsedStartDate,
        endDate: parsedEndDate,
        startTime: startTime ? String(startTime) : null,
        duration: parsedDuration,
        totalPrice: parsedPrice,
        status: status as BookingStatus,
        paymentStatus: paymentStatus as PaymentStatus,
        locale: normalizeLocale(locale),
        products: {
          create: productIdArray.map((productId: string) => ({
            productId,
            ...(productDetailsMap.has(productId)
              ? { details: productDetailsMap.get(productId) }
              : {}),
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
      .map((bp) => {
        const specs = formatItemSpecsSummary(bp.details)
        const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
        return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
      })
      .join(', ')

    const emailResult = booking.status === BookingStatus.CONFIRMED
      ? await sendRentalBookingEmail({
          locale: booking.locale,
          to: booking.email,
          firstName: booking.firstName,
          lastName: booking.lastName,
          phoneNumber: booking.phoneNumber,
          personalId: booking.personalId,
          participants: booking.participants,
          bookingId: booking.bookingNumber || booking.id,
          status: booking.status,
          startDate: booking.startDate,
          endDate: booking.endDate,
          startTime: booking.startTime,
          duration: booking.duration,
          numberOfPeople: booking.numberOfPeople,
          totalPrice: booking.totalPrice,
          products: booking.products.map((bp) => ({
            ...bp.product,
            quantity: bp.quantity,
            unitPrice: bp.unitPrice,
            details: bp.details,
          })),
        })
      : { sent: false, error: null }

    return NextResponse.json({
      emailSent: emailResult.sent,
      emailError: emailResult.error,
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      customer: `${booking.firstName} ${booking.lastName}`,
      firstName: booking.firstName,
      lastName: booking.lastName,
      email: booking.email,
      phoneNumber: booking.phoneNumber,
      personalId: booking.personalId,
      equipment: equipmentList || '—',
      productIds: booking.products.map((bp) => bp.productId),
      bookingProducts: formatAdminBookingProducts(booking.products),
      agreement: null,
      numberOfPeople: booking.numberOfPeople,
      startTime: booking.startTime,
      duration: booking.duration,
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      isSpecial: booking.products.some((bp) => SPECIAL_PRODUCT_TYPES.has(bp.product.type)),
      totalPrice: booking.totalPrice,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    })
  } catch (error) {
    console.error('Failed to create booking', error)
    return NextResponse.json({ message: 'Failed to create booking' }, { status: 500 })
  }
}

