import { after, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import {
  BookingStatus,
  LessonLanguage,
  LessonLevel,
  LessonStatus,
  LessonType,
} from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import {
  lessonRecipientsFromJson,
  normalizeLocale,
  sendLessonBookingEmail,
  sendRentalBookingEmail,
} from '@/lib/booking-email'
import {
  businessDayEnd,
  businessDayStart,
  enumerateYmdRange,
  formatTbilisiYmd,
  getCurrentTbilisiHour,
  getTodayTbilisiYmd,
  isYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import {
  doTimeRangesOverlap,
  getPeakConcurrentLessons,
  isValidSlotStartTime,
} from '@/lib/lesson-clashes'
import { checkRateLimit, isHoneypotTriggered } from '@/lib/rate-limit'
import {
  LESSON_BLOCKED_DATES_KEY,
  LESSONS_ENABLED_KEY,
  parseBlockedDatesValue,
} from '@/lib/app-settings'
import {
  formatItemSpecsSummary,
  getItemSpecRequirement,
  getProductPriceOptions,
  isRepairProductType,
  isSpecialProductType,
  isValidRepairTime,
  needsAnySpec,
  sanitizeUnitSpec,
  validateUnitSpec,
  type ItemUnitSpec,
} from '@/lib/item-specs'

export const dynamic = 'force-dynamic'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const VEHICLE_TYPES = new Set(['QUAD_BIKE', 'BAG', 'BURAN', 'WRANGLER_JEEP'])
const INACTIVE_BOOKING_STATUSES = [
  BookingStatus.CANCELLED,
  BookingStatus.RETURNED,
  BookingStatus.COMPLETED,
  BookingStatus.NO_SHOW,
]

const DEFAULT_LESSON_PRICING: Record<number, Record<number, number>> = {
  1: { 1: 120, 2: 200, 3: 270 },
  2: { 1: 200, 2: 360, 3: 480 },
  3: { 1: 270, 2: 480, 3: 720 },
  4: { 1: 400, 2: 640, 3: 960 },
}

class BookingHttpError extends Error {
  status: number
  code?: string
  extra?: Record<string, unknown>

  constructor(
    status: number,
    message: string,
    code?: string,
    extra?: Record<string, unknown>,
  ) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

function parseInputYmd(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return isYmd(trimmed) ? trimmed : null
  }
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return null
  const formatted = formatTbilisiYmd(d)
  return isYmd(formatted) ? formatted : null
}

function normalizeItems(
  body: Record<string, unknown>,
): Array<{ productId: string; quantity: number; unitPrice: number | null; details: unknown[] }> {
  const merged = new Map<string, { quantity: number; unitPrice: number | null; details: unknown[] }>()

  if (Array.isArray(body.items)) {
    for (const raw of body.items) {
      if (!raw || typeof raw !== 'object') continue
      const row = raw as Record<string, unknown>
      const productId = typeof row.productId === 'string' ? row.productId.trim() : ''
      if (!productId) continue
      const qtyRaw = Number(row.quantity)
      const qty = Number.isFinite(qtyRaw) ? Math.min(20, Math.max(1, Math.floor(qtyRaw))) : 1
      const priceRaw =
        row.unitPrice !== undefined && row.unitPrice !== null && row.unitPrice !== ''
          ? Number(row.unitPrice)
          : NaN
      const unitPrice = Number.isFinite(priceRaw) ? priceRaw : null
      const rowDetails = Array.isArray(row.details) ? row.details : []
      const existing = merged.get(productId)
      if (existing) {
        merged.set(productId, {
          quantity: Math.min(20, existing.quantity + qty),
          unitPrice: unitPrice ?? existing.unitPrice,
          details: [...existing.details, ...rowDetails],
        })
      } else {
        merged.set(productId, { quantity: qty, unitPrice, details: rowDetails })
      }
    }
  }

  if (merged.size === 0) {
    const legacyIds = Array.isArray(body.productIds)
      ? body.productIds
      : typeof body.productId === 'string' && body.productId.trim()
        ? [body.productId]
        : []

    for (const rawId of legacyIds) {
      if (typeof rawId !== 'string') continue
      const id = rawId.trim()
      if (!id) continue
      const existing = merged.get(id)
      merged.set(id, {
        quantity: Math.min(20, (existing?.quantity ?? 0) + 1),
        unitPrice: existing?.unitPrice ?? null,
        details: existing?.details ?? [],
      })
    }
  }

  return Array.from(merged.entries()).map(([productId, entry]) => ({
    productId,
    quantity: entry.quantity,
    unitPrice: entry.unitPrice,
    details: entry.details,
  }))
}

function inclusiveDayCount(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split('-').map(Number)
  const [ey, em, ed] = endYmd.split('-').map(Number)
  const diff = Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)
  return Math.floor(diff / 86400000) + 1
}

export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(request, 'bookings', 10, 10 * 60 * 1000)
    if (!rate.allowed) {
      return NextResponse.json(
        {
          code: 'RATE_LIMITED',
          message: 'Too many booking requests. Please wait a few minutes and try again.',
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      )
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
    }

    if (isHoneypotTriggered(body)) {
      return NextResponse.json({ message: 'Invalid submission' }, { status: 400 })
    }

    const items = normalizeItems(body)
    const parsedPeopleRaw = parseInt(String(body.numberOfPeople ?? '1'), 10)
    const guestCount = Number.isFinite(parsedPeopleRaw)
      ? Math.min(10, Math.max(1, parsedPeopleRaw))
      : 1
    const numberOfPeople = String(guestCount)

    const rawFirstName = typeof body.firstName === 'string' ? body.firstName.trim() : ''
    const rawLastName = typeof body.lastName === 'string' ? body.lastName.trim() : ''
    const rawPhoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''
    const rawEmail = typeof body.email === 'string' ? body.email.trim() : ''
    const rawPersonalId = typeof body.personalId === 'string' ? body.personalId.trim() : ''
    const startTime = typeof body.startTime === 'string' ? body.startTime.trim() : ''
    const locale = normalizeLocale(body.locale)

    type ParticipantInput = {
      firstName: string
      lastName: string
      email: string
      phoneNumber: string
      personalId: string
    }

    let normalizedParticipants: ParticipantInput[] = []
    if (Array.isArray(body.participants) && body.participants.length > 0) {
      normalizedParticipants = body.participants
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map((entry) => ({
          firstName: typeof entry.firstName === 'string' ? entry.firstName.trim() : '',
          lastName: typeof entry.lastName === 'string' ? entry.lastName.trim() : '',
          email: typeof entry.email === 'string' ? entry.email.trim() : '',
          phoneNumber: typeof entry.phoneNumber === 'string' ? entry.phoneNumber.trim() : '',
          personalId: typeof entry.personalId === 'string' ? entry.personalId.trim() : '',
        }))
    } else if (guestCount === 1) {
      normalizedParticipants = [
        {
          firstName: rawFirstName,
          lastName: rawLastName,
          email: rawEmail,
          phoneNumber: rawPhoneNumber,
          personalId: rawPersonalId,
        },
      ]
    }

    if (items.length === 0) {
      return NextResponse.json({ message: 'Missing required fields' }, { status: 400 })
    }

    if (normalizedParticipants.length < guestCount) {
      return NextResponse.json(
        { message: `Please provide valid contact details for all ${guestCount} guests` },
        { status: 400 },
      )
    }

    const guestsToSave = normalizedParticipants.slice(0, guestCount)
    for (const guest of guestsToSave) {
      if (
        !guest.firstName ||
        !guest.lastName ||
        !guest.phoneNumber ||
        guest.phoneNumber.replace(/\D/g, '').length < 6 ||
        !EMAIL_RE.test(guest.email) ||
        !guest.personalId
      ) {
        return NextResponse.json(
          { message: `Please provide valid contact details for all ${guestCount} guests` },
          { status: 400 },
        )
      }
    }

    const primary = guestsToSave[0]
    const firstName = primary.firstName
    const lastName = primary.lastName
    const phoneNumber = primary.phoneNumber
    const email = primary.email
    const personalId = primary.personalId

    const startYmd = parseInputYmd(body.startDate)
    const endYmd = parseInputYmd(body.endDate)
    if (!startYmd || !endYmd) {
      return NextResponse.json({ message: 'Valid startDate and endDate are required' }, { status: 400 })
    }

    const todayYmd = getTodayTbilisiYmd()
    const currentTbilisiHour = getCurrentTbilisiHour()
    if (startYmd < todayYmd) {
      return NextResponse.json({ message: 'Start date cannot be in the past' }, { status: 400 })
    }

    if (endYmd < startYmd) {
      return NextResponse.json({ message: 'End date must be on or after start date' }, { status: 400 })
    }

    const days = inclusiveDayCount(startYmd, endYmd)
    if (days < 1 || days > 14) {
      return NextResponse.json(
        { message: 'Booking period cannot exceed 2 weeks (14 days)' },
        { status: 400 },
      )
    }

    const startDate = businessDayStart(startYmd)!
    const endDate = businessDayStart(endYmd)!
    const rangeEnd = businessDayEnd(endYmd)!

    // Optional bundled lesson validation before transaction
    let lessonInput: {
      lessonType: LessonType
      level: LessonLevel
      language: LessonLanguage
      dateYmd: string
      lessonDate: Date
      startTime: string
      duration: number
      numberOfPeople: number
    } | null = null

    if (body.lesson && typeof body.lesson === 'object') {
      const l = body.lesson as Record<string, unknown>
      const lessonType = String(l.lessonType || '') as LessonType
      const level = String(l.level || '') as LessonLevel
      const language = String(l.language || '') as LessonLanguage
      const dateYmd = parseInputYmd(l.date)
      const lessonStartTime = typeof l.startTime === 'string' ? l.startTime.trim() : ''
      const lessonDuration = parseInt(String(l.duration || ''), 10)
      const lessonPeople = parseInt(String(l.numberOfPeople || ''), 10)

      if (
        !Object.values(LessonType).includes(lessonType) ||
        !Object.values(LessonLevel).includes(level) ||
        !Object.values(LessonLanguage).includes(language) ||
        !dateYmd
      ) {
        return NextResponse.json({ message: 'Invalid optional lesson details' }, { status: 400 })
      }

      if (dateYmd < todayYmd) {
        return NextResponse.json({ message: 'Lesson date cannot be in the past' }, { status: 400 })
      }

      if (!Number.isInteger(lessonPeople) || lessonPeople < 1 || lessonPeople > 4) {
        return NextResponse.json(
          { message: 'Lesson participants must be between 1 and 4' },
          { status: 400 },
        )
      }

      if (![1, 2, 3].includes(lessonDuration)) {
        return NextResponse.json({ message: 'Lesson duration must be 1, 2, or 3 hours' }, { status: 400 })
      }

      if (!isValidSlotStartTime(lessonStartTime)) {
        return NextResponse.json(
          { message: 'Lesson start time must be between 10:00 and 15:00' },
          { status: 400 },
        )
      }

      const lessonSlotHour = parseInt(lessonStartTime.split(':')[0], 10)
      if (dateYmd === todayYmd && lessonSlotHour <= currentTbilisiHour) {
        return NextResponse.json(
          { message: 'Selected lesson time slot has already passed' },
          { status: 400 },
        )
      }

      lessonInput = {
        lessonType,
        level,
        language,
        dateYmd,
        lessonDate: utcDayStart(dateYmd)!,
        startTime: lessonStartTime,
        duration: lessonDuration,
        numberOfPeople: lessonPeople,
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281901)`
      if (lessonInput) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281902)`
      }

      const productIds = items.map((i) => i.productId)
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
      })

      if (products.length !== productIds.length) {
        throw new BookingHttpError(404, 'One or more products not found', 'PRODUCT_NOT_FOUND')
      }

      const productMap = new Map(products.map((p) => [p.id, p]))
      const hasSpecial = products.some((p) => isSpecialProductType(p.type))
      if (hasSpecial) {
        if (items.length !== 1 || items[0].quantity !== 1) {
          throw new BookingHttpError(
            400,
            'Special equipment can only be booked one item at a time without other items',
            'SPECIAL_EXCLUSIVE',
          )
        }
        if (lessonInput) {
          throw new BookingHttpError(
            400,
            'Special equipment cannot be combined with a lesson in the same booking',
            'SPECIAL_NO_LESSON',
          )
        }
        if (guestCount !== 1) {
          throw new BookingHttpError(
            400,
            'Special equipment bookings are limited to 1 guest',
            'SPECIAL_SINGLE_GUEST',
          )
        }
      }

      const hasRepair = products.some((p) => isRepairProductType(p.type))
      if (hasRepair) {
        if (items.length !== 1) {
          throw new BookingHttpError(
            400,
            'Repair & waxing service must be booked separately',
            'REPAIR_EXCLUSIVE',
          )
        }
        if (items[0].quantity > 10) {
          throw new BookingHttpError(
            400,
            'Maximum 10 items per repair booking',
            'REPAIR_MAX_QTY',
          )
        }
        if (lessonInput) {
          throw new BookingHttpError(
            400,
            'Repair & waxing service cannot be combined with a lesson in the same booking',
            'REPAIR_NO_LESSON',
          )
        }
        if (guestCount !== 1) {
          throw new BookingHttpError(
            400,
            'Repair & waxing bookings require 1 client contact',
            'REPAIR_SINGLE_GUEST',
          )
        }
        if (startYmd !== endYmd) {
          throw new BookingHttpError(
            400,
            'Repair & waxing service must be booked for a single date',
            'REPAIR_SINGLE_DAY',
          )
        }
        if (!isValidRepairTime(startTime)) {
          throw new BookingHttpError(
            400,
            'Repair service time must be between 09:00 and 19:00',
            'INVALID_REPAIR_TIME',
          )
        }
        const repairSlotHour = parseInt(startTime.split(':')[0], 10)
        if (startYmd === todayYmd && repairSlotHour <= currentTbilisiHour) {
          throw new BookingHttpError(
            400,
            'Selected repair time slot has already passed',
            'PAST_REPAIR_TIME',
          )
        }
      }

      const hasVehicle = products.some((p) => VEHICLE_TYPES.has(p.type))

      if (hasVehicle) {
        if (!isValidSlotStartTime(startTime)) {
          throw new BookingHttpError(
            400,
            'Vehicle start time must be between 10:00 and 15:00',
            'INVALID_VEHICLE_TIME',
          )
        }
        const vehicleSlotHour = parseInt(startTime.split(':')[0], 10)
        if (startYmd === todayYmd && vehicleSlotHour <= currentTbilisiHour) {
          throw new BookingHttpError(
            400,
            'Selected vehicle time slot has already passed',
            'PAST_VEHICLE_TIME',
          )
        }
      }

      // Real stock availability check for products with tracked stock (peak daily concurrency)
      const trackedIds = products.filter((p) => p.stock !== null).map((p) => p.id)
      if (trackedIds.length > 0) {
        const overlapping = await tx.booking.findMany({
          where: {
            status: { notIn: INACTIVE_BOOKING_STATUSES },
            startDate: { lte: rangeEnd },
            endDate: { gte: startDate },
            products: {
              some: { productId: { in: trackedIds } },
            },
          },
          select: {
            startDate: true,
            endDate: true,
            startTime: true,
            duration: true,
            products: {
              where: { productId: { in: trackedIds } },
              select: { productId: true, quantity: true },
            },
          },
        })

        const requestedDays = enumerateYmdRange(startYmd, endYmd, 30)
        const overlappingSpans = overlapping.map((existing) => ({
          startYmd: formatTbilisiYmd(existing.startDate),
          endYmd: formatTbilisiYmd(existing.endDate),
          startTime: existing.startTime,
          duration: existing.duration && existing.duration > 0 ? existing.duration : 1,
          products: existing.products,
        }))

        for (const item of items) {
          const product = productMap.get(item.productId)!
          if (product.stock === null) continue
          const isVehicle = VEHICLE_TYPES.has(product.type)

          let peakBookedQty = 0
          for (const dayYmd of requestedDays) {
            let dayBooked = 0
            for (const existing of overlappingSpans) {
              if (existing.startYmd > dayYmd || existing.endYmd < dayYmd) continue
              if (
                isVehicle &&
                existing.startTime &&
                !doTimeRangesOverlap(startTime, 1, existing.startTime, existing.duration)
              ) {
                continue
              }
              for (const line of existing.products) {
                if (line.productId === item.productId) {
                  dayBooked += line.quantity || 1
                }
              }
            }
            if (dayBooked > peakBookedQty) peakBookedQty = dayBooked
          }

          const remaining = Math.max(0, product.stock - peakBookedQty)
          if (item.quantity > remaining) {
            throw new BookingHttpError(
              409,
              `${product.type.replace(/_/g, ' ')} has only ${remaining} unit(s) available for the selected dates`,
              'OUT_OF_STOCK',
              { productId: product.id, remaining },
            )
          }
        }
      }

      // Validate per-unit rider measurements, child ages (3–12), and clothing sizes
      const sanitizedDetailsByProductId = new Map<string, ItemUnitSpec[]>()
      for (const item of items) {
        const product = productMap.get(item.productId)!
        const req = getItemSpecRequirement(product.type)
        if (!needsAnySpec(req)) continue

        if (item.details.length < item.quantity) {
          throw new BookingHttpError(
            400,
            `Please enter required measurements/size details for ${product.type.replace(/_/g, ' ')}`,
            'MISSING_ITEM_SPECS',
          )
        }

        const sanitizedUnits: ItemUnitSpec[] = []
        for (let idx = 0; idx < item.quantity; idx++) {
          const spec = sanitizeUnitSpec(item.details[idx], req)
          const errMsg = validateUnitSpec(spec, req)
          if (errMsg) {
            throw new BookingHttpError(
              400,
              `${product.type.replace(/_/g, ' ')} (#${idx + 1}): ${errMsg}`,
              'INVALID_ITEM_SPECS',
            )
          }
          sanitizedUnits.push(spec)
        }
        sanitizedDetailsByProductId.set(item.productId, sanitizedUnits)
      }

      // Always calculate totalPrice strictly on the server
      const resolvedUnitPrices = new Map<string, number | null>()
      let dailyTotal = 0
      for (const item of items) {
        const product = productMap.get(item.productId)!
        const allowedPrices = getProductPriceOptions(product)
        if (allowedPrices) {
          const chosen = item.unitPrice ?? allowedPrices[0]
          if (!allowedPrices.includes(chosen)) {
            throw new BookingHttpError(
              400,
              'Invalid price option selected',
              'INVALID_PRICE_OPTION',
            )
          }
          resolvedUnitPrices.set(item.productId, chosen)
          dailyTotal += chosen * item.quantity
        } else {
          resolvedUnitPrices.set(item.productId, null)
          dailyTotal += product.price * item.quantity
        }
      }
      const serverTotalPrice = Math.round(dailyTotal * (hasRepair ? 1 : days) * 100) / 100

      // Optional lesson creation + instructor availability check inside the same transaction
      let createdLesson: Prisma.LessonGetPayload<Record<string, never>> | null = null
      if (lessonInput) {
        const settings = await tx.appSetting.findMany({
          where: { key: { in: [LESSONS_ENABLED_KEY, LESSON_BLOCKED_DATES_KEY] } },
          select: { key: true, value: true },
        })
        const enabledRow = settings.find((row) => row.key === LESSONS_ENABLED_KEY)
        if (enabledRow?.value === 'false') {
          throw new BookingHttpError(
            403,
            'Lesson bookings are currently unavailable.',
            'LESSONS_DISABLED',
          )
        }
        const blockedRow = settings.find((row) => row.key === LESSON_BLOCKED_DATES_KEY)
        if (parseBlockedDatesValue(blockedRow?.value).includes(lessonInput.dateYmd)) {
          throw new BookingHttpError(
            403,
            'Lessons are not available for booking on this date.',
            'LESSON_DATE_BLOCKED',
          )
        }
        const [totalInstructors, dayLessons, pricingRow] = await Promise.all([
          tx.teacher.count(),
          tx.lesson.findMany({
            where: {
              date: {
                gte: utcDayStart(lessonInput.dateYmd)!,
                lte: utcDayEnd(lessonInput.dateYmd)!,
              },
              status: { not: LessonStatus.CANCELLED },
            },
            select: {
              startTime: true,
              duration: true,
              _count: { select: { lessonTeachers: true } },
            },
          }),
          tx.lessonPricing.findUnique({
            where: {
              numberOfPeople_duration: {
                numberOfPeople: lessonInput.numberOfPeople,
                duration: lessonInput.duration,
              },
            },
          }),
        ])

        if (totalInstructors > 0) {
          const peakConcurrent = getPeakConcurrentLessons(
            lessonInput.startTime,
            lessonInput.duration,
            dayLessons.map((l) => ({
              startTime: l.startTime,
              duration: l.duration,
              instructorsCount: l._count.lessonTeachers,
            })),
          )
          if (peakConcurrent >= totalInstructors) {
            throw new BookingHttpError(
              409,
              'No instructors available for the selected lesson date and time',
              'NO_INSTRUCTOR_AVAILABLE',
            )
          }
        }

        const lessonPrice =
          pricingRow?.price ??
          DEFAULT_LESSON_PRICING[lessonInput.numberOfPeople]?.[lessonInput.duration]

        if (!lessonPrice) {
          throw new BookingHttpError(400, 'Invalid lesson pricing combination')
        }

        createdLesson = await tx.lesson.create({
          data: {
            numberOfPeople: lessonInput.numberOfPeople,
            duration: lessonInput.duration,
            level: lessonInput.level,
            lessonType: lessonInput.lessonType,
            date: lessonInput.lessonDate,
            startTime: lessonInput.startTime,
            language: lessonInput.language,
            firstName,
            lastName,
            phoneNumber,
            email,
            personalId,
            totalPrice: lessonPrice,
            status: LessonStatus.PENDING,
            locale,
            participants: lessonRecipientsFromJson(
              guestsToSave.slice(0, lessonInput.numberOfPeople),
              {
                firstName,
                lastName,
                email,
                phoneNumber,
              },
            ) as Prisma.InputJsonValue,
          },
        })
      }

      const booking = await tx.booking.create({
        data: {
          firstName,
          lastName,
          phoneNumber,
          email,
          personalId,
          participants: guestsToSave as Prisma.InputJsonValue,
          numberOfPeople,
          startDate,
          endDate,
          startTime: hasVehicle || hasRepair ? startTime : null,
          duration: hasVehicle ? 1 : null,
          totalPrice: serverTotalPrice,
          status: BookingStatus.PENDING,
          locale,
          products: {
            create: items.map((item) => {
              const unitDetails = sanitizedDetailsByProductId.get(item.productId)
              const resolvedUnitPrice = resolvedUnitPrices.get(item.productId) ?? null
              return {
                productId: item.productId,
                quantity: item.quantity,
                ...(resolvedUnitPrice !== null ? { unitPrice: resolvedUnitPrice } : {}),
                ...(unitDetails && unitDetails.length > 0
                  ? { details: unitDetails as Prisma.InputJsonValue }
                  : {}),
              }
            }),
          },
        },
        include: {
          products: {
            include: { product: true },
          },
        },
      })

      return { booking, createdLesson }
    })

    const { booking, createdLesson } = result
    const equipmentList = booking.products
      .map((bp) => {
        const specs = formatItemSpecsSummary(bp.details)
        const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
        return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
      })
      .join(', ')

    const lessonTotalPrice = createdLesson?.totalPrice ?? 0
    const grandTotal = Math.round((booking.totalPrice + lessonTotalPrice) * 100) / 100

    after(async () => {
      try {
        await sendRentalBookingEmail({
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

        if (createdLesson) {
          await sendLessonBookingEmail({
            locale: createdLesson.locale,
            bookingId: createdLesson.bookingNumber || createdLesson.id,
            status: createdLesson.status,
            recipients: lessonRecipientsFromJson(createdLesson.participants, {
              firstName: createdLesson.firstName,
              lastName: createdLesson.lastName,
              email: createdLesson.email,
              phoneNumber: createdLesson.phoneNumber,
            }),
            lessonType: createdLesson.lessonType,
            level: createdLesson.level,
            language: createdLesson.language,
            date: createdLesson.date,
            startTime: createdLesson.startTime,
            duration: createdLesson.duration,
            numberOfPeople: createdLesson.numberOfPeople,
            totalPrice: createdLesson.totalPrice,
            teacherName: null,
          })
        }
      } catch (emailErr) {
        console.error('Failed to send pending booking notification email', emailErr)
      }
    })

    return NextResponse.json({
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      emailSent: true,
      totalPrice: booking.totalPrice,
      lessonId: createdLesson?.id ?? null,
      lessonBookingNumber: createdLesson?.bookingNumber ?? null,
      lessonTotalPrice,
      grandTotal,
      message: 'Booking created successfully',
      booking: {
        id: booking.id,
        bookingNumber: booking.bookingNumber,
        customer: `${booking.firstName} ${booking.lastName}`,
        equipment: equipmentList || '—',
        startDate: booking.startDate,
        endDate: booking.endDate,
        totalPrice: booking.totalPrice,
        status: booking.status,
      },
      lesson: createdLesson
        ? {
            id: createdLesson.id,
            bookingNumber: createdLesson.bookingNumber,
            totalPrice: createdLesson.totalPrice,
            date: createdLesson.date,
            startTime: createdLesson.startTime,
            duration: createdLesson.duration,
          }
        : null,
    })
  } catch (error) {
    if (error instanceof BookingHttpError) {
      return NextResponse.json(
        {
          code: error.code,
          message: error.message,
          ...(error.extra || {}),
        },
        { status: error.status },
      )
    }
    console.error('Failed to create booking', error)
    return NextResponse.json({ message: 'Failed to create booking' }, { status: 500 })
  }
}
