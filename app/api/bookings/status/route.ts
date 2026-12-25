import { NextResponse } from 'next/server'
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
  sendLessonBookingEmail,
  sendRentalBookingEmail,
} from '@/lib/booking-email'
import {
  businessDayEnd,
  businessDayStart,
  enumerateYmdRange,
  formatTbilisiYmd,
  formatUtcYmd,
  getCurrentTbilisiHour,
  getTodayTbilisiYmd,
  inclusiveDaysYmd,
  isYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import {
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
import {
  doTimeRangesOverlap,
  getPeakConcurrentLessons,
  isValidSlotStartTime,
} from '@/lib/lesson-clashes'
import { checkRateLimit } from '@/lib/rate-limit'
import { extractLessonTeachers, formatTeacherNames, LESSON_TEACHERS_INCLUDE } from '@/lib/lesson-teachers'
import {
  LESSON_BLOCKED_DATES_KEY,
  getLessonBlockedDates,
  parseBlockedDatesValue,
} from '@/lib/app-settings'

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

type ParticipantPayload = {
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  personalId: string
}

class StatusEditHttpError extends Error {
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

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

function matchesContact(email: string, phoneNumber: string, input: string): boolean {
  const cleanInput = input.trim().toLowerCase()
  if (!cleanInput) return false

  if (email.trim().toLowerCase() === cleanInput) {
    return true
  }

  if (cleanInput.includes('@')) {
    return false
  }

  const inputDigits = digitsOnly(input)
  const storedDigits = digitsOnly(phoneNumber)
  if (!storedDigits || !inputDigits) return false
  if (storedDigits === inputDigits && inputDigits.length >= 6) {
    return true
  }
  if (inputDigits.length >= 8 && storedDigits.length >= 8) {
    return (
      storedDigits.endsWith(inputDigits) ||
      inputDigits.endsWith(storedDigits)
    )
  }

  return false
}

function matchesAnyParticipant(
  primaryEmail: string,
  primaryPhone: string,
  participantsJson: unknown,
  contactInput: string,
): boolean {
  if (matchesContact(primaryEmail, primaryPhone, contactInput)) {
    return true
  }

  if (!Array.isArray(participantsJson)) return false
  for (const entry of participantsJson) {
    if (!entry || typeof entry !== 'object') continue
    const person = entry as Record<string, unknown>
    const email = typeof person.email === 'string' ? person.email : ''
    const phone = typeof person.phoneNumber === 'string' ? person.phoneNumber : ''
    if (matchesContact(email, phone, contactInput)) {
      return true
    }
  }

  return false
}

function extractGuestNames(participantsJson: unknown, fallbackName: string): string[] {
  if (Array.isArray(participantsJson)) {
    const names = participantsJson
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
      .map((person) => {
        const first = typeof person.firstName === 'string' ? person.firstName.trim() : ''
        const last = typeof person.lastName === 'string' ? person.lastName.trim() : ''
        return `${first} ${last}`.trim()
      })
      .filter(Boolean)
    if (names.length > 0) return names
  }
  return fallbackName ? [fallbackName] : []
}

function normalizeParticipantsForEdit(
  participantsJson: unknown,
  fallback: ParticipantPayload,
): ParticipantPayload[] {
  const normalized: ParticipantPayload[] = []
  if (Array.isArray(participantsJson)) {
    for (const entry of participantsJson) {
      if (!entry || typeof entry !== 'object') continue
      const person = entry as Record<string, unknown>
      normalized.push({
        firstName: typeof person.firstName === 'string' ? person.firstName.trim() : '',
        lastName: typeof person.lastName === 'string' ? person.lastName.trim() : '',
        email: typeof person.email === 'string' ? person.email.trim() : '',
        phoneNumber: typeof person.phoneNumber === 'string' ? person.phoneNumber.trim() : '',
        personalId: typeof person.personalId === 'string' ? person.personalId.trim() : '',
      })
    }
  }
  return normalized.length > 0 ? normalized : [fallback]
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

  return Array.from(merged.entries()).map(([productId, entry]) => ({
    productId,
    quantity: entry.quantity,
    unitPrice: entry.unitPrice,
    details: entry.details,
  }))
}

type BookingWithProducts = Prisma.BookingGetPayload<{
  include: {
    products: {
      include: { product: true }
    }
  }
}>

type LessonWithTeacher = Prisma.LessonGetPayload<{
  include: typeof LESSON_TEACHERS_INCLUDE
}>

function serializeBookingStatusResponse(booking: BookingWithProducts) {
  const customerName = `${booking.firstName} ${booking.lastName}`.trim()
  const canEdit = booking.status === BookingStatus.PENDING
  const canCancel =
    booking.status === BookingStatus.PENDING ||
    booking.status === BookingStatus.CONFIRMED
  const primaryFallback: ParticipantPayload = {
    firstName: booking.firstName,
    lastName: booking.lastName,
    email: booking.email,
    phoneNumber: booking.phoneNumber,
    personalId: booking.personalId,
  }

  return {
    kind: 'booking' as const,
    bookingNumber: booking.bookingNumber,
    status: booking.status,
    canEdit,
    canCancel,
    customerName,
    guests: extractGuestNames(booking.participants, customerName),
    startDate: formatTbilisiYmd(booking.startDate),
    endDate: formatTbilisiYmd(booking.endDate),
    startTime: booking.startTime,
    duration: booking.duration,
    numberOfPeople: booking.numberOfPeople,
    totalPrice: booking.totalPrice,
    ...(canEdit
      ? {
          firstName: booking.firstName,
          lastName: booking.lastName,
          email: booking.email,
          phoneNumber: booking.phoneNumber,
          personalId: booking.personalId,
          participants: normalizeParticipantsForEdit(booking.participants, primaryFallback),
        }
      : {}),
    items: booking.products.map((bp) => ({
      id: bp.productId,
      type: bp.product.type,
      size: bp.product.size,
      description: bp.product.description,
      standard: bp.product.standard,
      professional: bp.product.professional,
      price: bp.unitPrice ?? bp.product.price,
      unitPrice: bp.unitPrice ?? null,
      quantity: bp.quantity,
      details: bp.details ?? null,
    })),
  }
}

function serializeLessonStatusResponse(
  lesson: LessonWithTeacher,
  blockedLessonDates?: string[],
) {
  const customerName = `${lesson.firstName} ${lesson.lastName}`.trim()
  const canEdit = lesson.status === LessonStatus.PENDING
  const canCancel =
    lesson.status === LessonStatus.PENDING ||
    lesson.status === LessonStatus.CONFIRMED
  const primaryFallback: ParticipantPayload = {
    firstName: lesson.firstName,
    lastName: lesson.lastName,
    email: lesson.email,
    phoneNumber: lesson.phoneNumber,
    personalId: lesson.personalId,
  }

  return {
    kind: 'lesson' as const,
    bookingNumber: lesson.bookingNumber,
    status: lesson.status,
    canEdit,
    canCancel,
    customerName,
    guests: extractGuestNames(lesson.participants, customerName),
    startDate: formatUtcYmd(lesson.date),
    endDate: formatUtcYmd(lesson.date),
    startTime: lesson.startTime,
    duration: lesson.duration,
    numberOfPeople: String(lesson.numberOfPeople),
    totalPrice: lesson.totalPrice,
    lessonType: lesson.lessonType,
    level: lesson.level,
    language: lesson.language,
    teacherName: formatTeacherNames(extractLessonTeachers(lesson)),
    ...(canEdit
      ? {
          firstName: lesson.firstName,
          lastName: lesson.lastName,
          email: lesson.email,
          phoneNumber: lesson.phoneNumber,
          personalId: lesson.personalId,
          participants: normalizeParticipantsForEdit(lesson.participants, primaryFallback),
          blockedLessonDates: blockedLessonDates ?? [],
        }
      : {}),
    items: [],
  }
}

export async function GET(request: Request) {
  try {
    const rate = checkRateLimit(request, 'booking-status', 20, 10 * 60 * 1000)
    if (!rate.allowed) {
      return NextResponse.json(
        { message: 'Too many lookup requests. Please wait a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      )
    }

    const { searchParams } = new URL(request.url)
    const ref = (searchParams.get('ref') || '').trim().toUpperCase()
    const contact = (searchParams.get('contact') || '').trim()

    if (!ref || !contact) {
      return NextResponse.json(
        { message: 'Booking reference and email or phone are required' },
        { status: 400 },
      )
    }

    const booking = await prisma.booking.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      include: {
        products: {
          include: {
            product: true,
          },
        },
      },
    })

    if (booking) {
      if (!matchesAnyParticipant(booking.email, booking.phoneNumber, booking.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }
      return NextResponse.json(serializeBookingStatusResponse(booking))
    }

    const lesson = await prisma.lesson.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      include: LESSON_TEACHERS_INCLUDE,
    })

    if (lesson) {
      if (!matchesAnyParticipant(lesson.email, lesson.phoneNumber, lesson.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }
      const blockedLessonDates =
        lesson.status === LessonStatus.PENDING ? await getLessonBlockedDates() : []
      return NextResponse.json(serializeLessonStatusResponse(lesson, blockedLessonDates))
    }

    return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
  } catch (error) {
    console.error('Failed to look up booking status', error)
    return NextResponse.json(
      { message: 'Failed to look up booking status' },
      { status: 500 },
    )
  }
}

export async function PATCH(request: Request) {
  try {
    const rate = checkRateLimit(request, 'booking-status-edit', 20, 10 * 60 * 1000)
    if (!rate.allowed) {
      return NextResponse.json(
        { message: 'Too many update requests. Please wait a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      )
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
    }

    const ref = typeof body.ref === 'string' ? body.ref.trim().toUpperCase() : ''
    const contact = typeof body.contact === 'string' ? body.contact.trim() : ''

    if (!ref || !contact) {
      return NextResponse.json(
        { message: 'Booking reference and email or phone are required' },
        { status: 400 },
      )
    }

    const booking = await prisma.booking.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      select: {
        id: true,
        status: true,
        email: true,
        phoneNumber: true,
        participants: true,
      },
    })

    if (booking) {
      if (!matchesAnyParticipant(booking.email, booking.phoneNumber, booking.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }

      if (booking.status !== BookingStatus.PENDING) {
        return NextResponse.json(
          {
            code: 'BOOKING_LOCKED',
            status: booking.status,
            message: 'Only pending bookings can be edited.',
          },
          { status: 409 },
        )
      }

      const items = normalizeItems(body)
      if (items.length === 0) {
        return NextResponse.json(
          { message: 'At least one equipment item is required' },
          { status: 400 },
        )
      }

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

      let normalizedParticipants: ParticipantPayload[] = []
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
      const startYmd = parseInputYmd(body.startDate)
      const endYmd = parseInputYmd(body.endDate)
      if (!startYmd || !endYmd) {
        return NextResponse.json(
          { message: 'Valid startDate and endDate are required' },
          { status: 400 },
        )
      }

      if (endYmd < startYmd) {
        return NextResponse.json(
          { message: 'End date must be on or after start date' },
          { status: 400 },
        )
      }

      const days = inclusiveDaysYmd(startYmd, endYmd)
      if (days < 1 || days > 14) {
        return NextResponse.json(
          { message: 'Booking period cannot exceed 2 weeks (14 days)' },
          { status: 400 },
        )
      }

      const todayYmd = getTodayTbilisiYmd()
      const currentTbilisiHour = getCurrentTbilisiHour()
      const startDate = businessDayStart(startYmd)!
      const endDate = businessDayStart(endYmd)!
      const rangeEnd = businessDayEnd(endYmd)!

      const updatedBooking = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281901)`

        const current = await tx.booking.findUnique({
          where: { id: booking.id },
        })
        if (!current) {
          throw new StatusEditHttpError(404, 'Booking not found')
        }
        if (current.status !== BookingStatus.PENDING) {
          throw new StatusEditHttpError(
            409,
            'Only pending bookings can be edited.',
            'BOOKING_LOCKED',
            { status: current.status },
          )
        }

        const existingStartYmd = formatTbilisiYmd(current.startDate)
        if (startYmd < todayYmd && startYmd !== existingStartYmd) {
          throw new StatusEditHttpError(400, 'Start date cannot be in the past')
        }

        const productIds = items.map((i) => i.productId)
        const products = await tx.product.findMany({
          where: { id: { in: productIds } },
        })
        if (products.length !== productIds.length) {
          throw new StatusEditHttpError(404, 'One or more products not found', 'PRODUCT_NOT_FOUND')
        }

        const productMap = new Map(products.map((p) => [p.id, p]))
        const hasSpecial = products.some((p) => isSpecialProductType(p.type))
        if (hasSpecial) {
          if (items.length !== 1 || items[0].quantity !== 1) {
            throw new StatusEditHttpError(
              400,
              'Special equipment can only be booked one item at a time without other items',
              'SPECIAL_EXCLUSIVE',
            )
          }
          if (guestCount !== 1) {
            throw new StatusEditHttpError(
              400,
              'Special equipment bookings are limited to 1 guest',
              'SPECIAL_SINGLE_GUEST',
            )
          }
        }

        const hasRepair = products.some((p) => isRepairProductType(p.type))
        if (hasRepair) {
          if (items.length !== 1) {
            throw new StatusEditHttpError(
              400,
              'Repair & waxing service must be booked separately',
              'REPAIR_EXCLUSIVE',
            )
          }
          if (items[0].quantity > 10) {
            throw new StatusEditHttpError(
              400,
              'Maximum 10 items per repair booking',
              'REPAIR_MAX_QTY',
            )
          }
          if (guestCount !== 1) {
            throw new StatusEditHttpError(
              400,
              'Repair & waxing bookings require 1 client contact',
              'REPAIR_SINGLE_GUEST',
            )
          }
          if (startYmd !== endYmd) {
            throw new StatusEditHttpError(
              400,
              'Repair & waxing service must be booked for a single date',
              'REPAIR_SINGLE_DAY',
            )
          }
          if (!isValidRepairTime(startTime)) {
            throw new StatusEditHttpError(
              400,
              'Repair service time must be between 09:00 and 19:00',
              'INVALID_REPAIR_TIME',
            )
          }
          const repairSlotHour = parseInt(startTime.split(':')[0], 10)
          if (
            startYmd === todayYmd &&
            (startYmd !== existingStartYmd || startTime !== current.startTime) &&
            repairSlotHour <= currentTbilisiHour
          ) {
            throw new StatusEditHttpError(
              400,
              'Selected repair time slot has already passed',
              'PAST_REPAIR_TIME',
            )
          }
        }

        const hasVehicle = products.some((p) => VEHICLE_TYPES.has(p.type))
        if (hasVehicle) {
          if (!isValidSlotStartTime(startTime)) {
            throw new StatusEditHttpError(
              400,
              'Vehicle start time must be between 10:00 and 15:00',
              'INVALID_VEHICLE_TIME',
            )
          }
          const vehicleSlotHour = parseInt(startTime.split(':')[0], 10)
          if (
            startYmd === todayYmd &&
            (startYmd !== existingStartYmd || startTime !== current.startTime) &&
            vehicleSlotHour <= currentTbilisiHour
          ) {
            throw new StatusEditHttpError(
              400,
              'Selected vehicle time slot has already passed',
              'PAST_VEHICLE_TIME',
            )
          }
        }

        // Peak daily concurrency availability check excluding this booking itself
        const trackedIds = products.filter((p) => p.stock !== null).map((p) => p.id)
        if (trackedIds.length > 0) {
          const overlapping = await tx.booking.findMany({
            where: {
              id: { not: current.id },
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
              throw new StatusEditHttpError(
                409,
                `${product.type.replace(/_/g, ' ')} has only ${remaining} unit(s) available for the selected dates`,
                'OUT_OF_STOCK',
                { productId: product.id, remaining },
              )
            }
          }
        }

        // Validate per-unit specs
        const sanitizedDetailsByProductId = new Map<string, ItemUnitSpec[]>()
        for (const item of items) {
          const product = productMap.get(item.productId)!
          const req = getItemSpecRequirement(product.type)
          if (!needsAnySpec(req)) continue

          if (item.details.length < item.quantity) {
            throw new StatusEditHttpError(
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
              throw new StatusEditHttpError(
                400,
                `${product.type.replace(/_/g, ' ')} (#${idx + 1}): ${errMsg}`,
                'INVALID_ITEM_SPECS',
              )
            }
            sanitizedUnits.push(spec)
          }
          sanitizedDetailsByProductId.set(item.productId, sanitizedUnits)
        }

        const resolvedUnitPrices = new Map<string, number | null>()
        let dailyTotal = 0
        for (const item of items) {
          const product = productMap.get(item.productId)!
          const allowedPrices = getProductPriceOptions(product)
          if (allowedPrices) {
            const chosen = item.unitPrice ?? allowedPrices[0]
            if (!allowedPrices.includes(chosen)) {
              throw new StatusEditHttpError(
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

        return tx.booking.update({
          where: { id: current.id },
          data: {
            firstName: primary.firstName,
            lastName: primary.lastName,
            phoneNumber: primary.phoneNumber,
            email: primary.email,
            personalId: primary.personalId,
            participants: guestsToSave as Prisma.InputJsonValue,
            numberOfPeople,
            startDate,
            endDate,
            startTime: hasVehicle || hasRepair ? startTime : null,
            duration: hasVehicle ? 1 : null,
            totalPrice: serverTotalPrice,
            products: {
              deleteMany: {},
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
      })

      return NextResponse.json(serializeBookingStatusResponse(updatedBooking))
    }

    const lesson = await prisma.lesson.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      select: {
        id: true,
        status: true,
        email: true,
        phoneNumber: true,
        participants: true,
      },
    })

    if (lesson) {
      if (!matchesAnyParticipant(lesson.email, lesson.phoneNumber, lesson.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }

      if (lesson.status !== LessonStatus.PENDING) {
        return NextResponse.json(
          {
            code: 'BOOKING_LOCKED',
            status: lesson.status,
            message: 'Only pending bookings can be edited.',
          },
          { status: 409 },
        )
      }

      const lessonType = String(body.lessonType || '')
      const level = String(body.level || '')
      const language = String(body.language || '')
      const dateYmd = typeof body.date === 'string' ? body.date.trim() : ''
      const cleanStartTime = typeof body.startTime === 'string' ? body.startTime.trim() : ''
      const people = parseInt(String(body.numberOfPeople || ''), 10)
      const hours = parseInt(String(body.duration || ''), 10)

      if (!Object.values(LessonType).includes(lessonType as LessonType)) {
        return NextResponse.json(
          { message: 'Lesson type must be SKI or SNOWBOARD' },
          { status: 400 },
        )
      }

      if (!Object.values(LessonLevel).includes(level as LessonLevel)) {
        return NextResponse.json({ message: 'Invalid lesson level' }, { status: 400 })
      }

      if (!Object.values(LessonLanguage).includes(language as LessonLanguage)) {
        return NextResponse.json({ message: 'Invalid lesson language' }, { status: 400 })
      }

      if (!Number.isInteger(people) || people < 1 || people > 4) {
        return NextResponse.json(
          { message: 'Number of people must be between 1 and 4' },
          { status: 400 },
        )
      }

      if (![1, 2, 3].includes(hours)) {
        return NextResponse.json(
          { message: 'Duration must be 1, 2, or 3 hours' },
          { status: 400 },
        )
      }

      if (!isYmd(dateYmd)) {
        return NextResponse.json(
          { message: 'Invalid date. Expected YYYY-MM-DD' },
          { status: 400 },
        )
      }

      if (!isValidSlotStartTime(cleanStartTime)) {
        return NextResponse.json(
          { message: 'Start time must be between 10:00 and 15:00' },
          { status: 400 },
        )
      }

      const rawParticipants = Array.isArray(body.participants)
        ? body.participants
            .slice(0, people)
            .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
            .map((entry) => ({
              firstName: typeof entry.firstName === 'string' ? entry.firstName.trim() : '',
              lastName: typeof entry.lastName === 'string' ? entry.lastName.trim() : '',
              email: typeof entry.email === 'string' ? entry.email.trim() : '',
              phoneNumber: typeof entry.phoneNumber === 'string' ? entry.phoneNumber.trim() : '',
              personalId: typeof entry.personalId === 'string' ? entry.personalId.trim() : '',
            }))
        : []

      const firstParticipant = rawParticipants[0]
      const cleanFirstName =
        (typeof body.firstName === 'string' ? body.firstName.trim() : '') ||
        firstParticipant?.firstName ||
        ''
      const cleanLastName =
        (typeof body.lastName === 'string' ? body.lastName.trim() : '') ||
        firstParticipant?.lastName ||
        ''
      const cleanPhone =
        (typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '') ||
        firstParticipant?.phoneNumber ||
        ''
      const cleanEmail =
        (typeof body.email === 'string' ? body.email.trim() : '') ||
        firstParticipant?.email ||
        ''
      const cleanPersonalId =
        (typeof body.personalId === 'string' ? body.personalId.trim() : '') ||
        firstParticipant?.personalId ||
        ''

      if (
        !cleanFirstName ||
        !cleanLastName ||
        !cleanPhone ||
        cleanPhone.replace(/\D/g, '').length < 6 ||
        !EMAIL_RE.test(cleanEmail) ||
        !cleanPersonalId
      ) {
        return NextResponse.json({ message: 'Invalid contact details' }, { status: 400 })
      }

      const boundedParticipants = rawParticipants.filter(
        (p) => p.firstName || p.lastName || p.email || p.phoneNumber,
      )

      const todayYmd = getTodayTbilisiYmd()
      const currentTbilisiHour = getCurrentTbilisiHour()
      const lessonDate = utcDayStart(dateYmd)!

      const updatedLesson = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281902)`

        const current = await tx.lesson.findUnique({
          where: { id: lesson.id },
        })
        if (!current) {
          throw new StatusEditHttpError(404, 'Booking not found')
        }
        if (current.status !== LessonStatus.PENDING) {
          throw new StatusEditHttpError(
            409,
            'Only pending bookings can be edited.',
            'BOOKING_LOCKED',
            { status: current.status },
          )
        }

        const existingDateYmd = formatUtcYmd(current.date)
        if (dateYmd < todayYmd && dateYmd !== existingDateYmd) {
          throw new StatusEditHttpError(400, 'Date cannot be in the past')
        }

        if (dateYmd !== existingDateYmd) {
          const blockedSetting = await tx.appSetting.findUnique({
            where: { key: LESSON_BLOCKED_DATES_KEY },
            select: { value: true },
          })
          if (parseBlockedDatesValue(blockedSetting?.value).includes(dateYmd)) {
            throw new StatusEditHttpError(
              403,
              'Lessons are not available for booking on this date.',
              'LESSON_DATE_BLOCKED',
            )
          }
        }

        const slotHour = parseInt(cleanStartTime.split(':')[0], 10)
        if (
          dateYmd === todayYmd &&
          (dateYmd !== existingDateYmd || cleanStartTime !== current.startTime) &&
          slotHour <= currentTbilisiHour
        ) {
          throw new StatusEditHttpError(400, 'Selected time slot has already passed')
        }

        const [totalInstructors, dayLessons, pricingRow] = await Promise.all([
          tx.teacher.count(),
          tx.lesson.findMany({
            where: {
              id: { not: current.id },
              date: {
                gte: utcDayStart(dateYmd)!,
                lte: utcDayEnd(dateYmd)!,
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
                numberOfPeople: people,
                duration: hours,
              },
            },
          }),
        ])

        if (totalInstructors > 0) {
          const peakConcurrent = getPeakConcurrentLessons(
            cleanStartTime,
            hours,
            dayLessons.map((l) => ({
              startTime: l.startTime,
              duration: l.duration,
              instructorsCount: l._count.lessonTeachers,
            })),
          )
          if (peakConcurrent >= totalInstructors) {
            throw new StatusEditHttpError(
              409,
              'No instructors available for this date and time. Please select another slot.',
              'NO_INSTRUCTOR_AVAILABLE',
            )
          }
        }

        const price = pricingRow?.price ?? DEFAULT_LESSON_PRICING[people]?.[hours]
        if (!price) {
          throw new StatusEditHttpError(400, 'Invalid lesson pricing combination')
        }

        return tx.lesson.update({
          where: { id: current.id },
          data: {
            numberOfPeople: people,
            duration: hours,
            level: level as LessonLevel,
            lessonType: lessonType as LessonType,
            date: lessonDate,
            startTime: cleanStartTime,
            language: language as LessonLanguage,
            firstName: cleanFirstName,
            lastName: cleanLastName,
            phoneNumber: cleanPhone,
            email: cleanEmail,
            personalId: cleanPersonalId,
            totalPrice: price,
            participants: lessonRecipientsFromJson(boundedParticipants, {
              firstName: cleanFirstName,
              lastName: cleanLastName,
              email: cleanEmail,
              phoneNumber: cleanPhone,
            }) as Prisma.InputJsonValue,
          },
          include: LESSON_TEACHERS_INCLUDE,
        })
      })

      const blockedLessonDates =
        updatedLesson.status === LessonStatus.PENDING ? await getLessonBlockedDates() : []
      return NextResponse.json(serializeLessonStatusResponse(updatedLesson, blockedLessonDates))
    }

    return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
  } catch (error) {
    if (error instanceof StatusEditHttpError) {
      return NextResponse.json(
        {
          code: error.code,
          message: error.message,
          ...(error.extra || {}),
        },
        { status: error.status },
      )
    }
    console.error('Failed to update pending booking', error)
    return NextResponse.json(
      { message: 'Failed to update booking' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(request, 'booking-status-cancel', 10, 10 * 60 * 1000)
    if (!rate.allowed) {
      return NextResponse.json(
        { message: 'Too many cancellation requests. Please wait a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      )
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
    }

    const action = typeof body.action === 'string' ? body.action.trim() : ''
    const ref = typeof body.ref === 'string' ? body.ref.trim().toUpperCase() : ''
    const contact = typeof body.contact === 'string' ? body.contact.trim() : ''

    if (action !== 'cancel' || !ref || !contact) {
      return NextResponse.json(
        { message: 'Valid action, booking reference, and email or phone are required' },
        { status: 400 },
      )
    }

    const booking = await prisma.booking.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      select: {
        id: true,
        status: true,
        email: true,
        phoneNumber: true,
        participants: true,
      },
    })

    if (booking) {
      if (!matchesAnyParticipant(booking.email, booking.phoneNumber, booking.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }

      const cancelledBooking = await prisma.$transaction(async (tx) => {
        const updated = await tx.booking.updateMany({
          where: {
            id: booking.id,
            status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
          },
          data: { status: BookingStatus.CANCELLED },
        })

        if (updated.count === 0) {
          const current = await tx.booking.findUnique({
            where: { id: booking.id },
            select: { status: true },
          })
          if (!current) {
            throw new StatusEditHttpError(404, 'Booking not found')
          }
          if (current.status === BookingStatus.CANCELLED) {
            throw new StatusEditHttpError(
              409,
              'This booking has already been cancelled.',
              'ALREADY_CANCELLED',
              { status: current.status },
            )
          }
          throw new StatusEditHttpError(
            409,
            'This booking can no longer be cancelled online.',
            'BOOKING_NOT_CANCELLABLE',
            { status: current.status },
          )
        }

        const full = await tx.booking.findUnique({
          where: { id: booking.id },
          include: {
            products: {
              include: { product: true },
            },
          },
        })
        if (!full) {
          throw new StatusEditHttpError(404, 'Booking not found')
        }
        return full
      })

      await sendRentalBookingEmail({
        locale: cancelledBooking.locale,
        to: cancelledBooking.email,
        firstName: cancelledBooking.firstName,
        lastName: cancelledBooking.lastName,
        phoneNumber: cancelledBooking.phoneNumber,
        personalId: cancelledBooking.personalId,
        participants: cancelledBooking.participants,
        bookingId: cancelledBooking.bookingNumber || cancelledBooking.id,
        status: BookingStatus.CANCELLED,
        cancelledByClient: true,
        startDate: cancelledBooking.startDate,
        endDate: cancelledBooking.endDate,
        startTime: cancelledBooking.startTime,
        duration: cancelledBooking.duration,
        numberOfPeople: cancelledBooking.numberOfPeople,
        totalPrice: cancelledBooking.totalPrice,
        products: cancelledBooking.products.map((bp) => ({
          ...bp.product,
          quantity: bp.quantity,
          unitPrice: bp.unitPrice,
          details: bp.details,
        })),
      })

      return NextResponse.json(serializeBookingStatusResponse(cancelledBooking))
    }

    const lesson = await prisma.lesson.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      select: {
        id: true,
        status: true,
        email: true,
        phoneNumber: true,
        participants: true,
      },
    })

    if (lesson) {
      if (!matchesAnyParticipant(lesson.email, lesson.phoneNumber, lesson.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }

      const cancelledLesson = await prisma.$transaction(async (tx) => {
        const updated = await tx.lesson.updateMany({
          where: {
            id: lesson.id,
            status: { in: [LessonStatus.PENDING, LessonStatus.CONFIRMED] },
          },
          data: { status: LessonStatus.CANCELLED },
        })

        if (updated.count === 0) {
          const current = await tx.lesson.findUnique({
            where: { id: lesson.id },
            select: { status: true },
          })
          if (!current) {
            throw new StatusEditHttpError(404, 'Booking not found')
          }
          if (current.status === LessonStatus.CANCELLED) {
            throw new StatusEditHttpError(
              409,
              'This booking has already been cancelled.',
              'ALREADY_CANCELLED',
              { status: current.status },
            )
          }
          throw new StatusEditHttpError(
            409,
            'This booking can no longer be cancelled online.',
            'BOOKING_NOT_CANCELLABLE',
            { status: current.status },
          )
        }

        const full = await tx.lesson.findUnique({
          where: { id: lesson.id },
          include: LESSON_TEACHERS_INCLUDE,
        })
        if (!full) {
          throw new StatusEditHttpError(404, 'Booking not found')
        }
        return full
      })

      await sendLessonBookingEmail({
        locale: cancelledLesson.locale,
        bookingId: cancelledLesson.bookingNumber || cancelledLesson.id,
        status: LessonStatus.CANCELLED,
        cancelledByClient: true,
        recipients: lessonRecipientsFromJson(cancelledLesson.participants, {
          firstName: cancelledLesson.firstName,
          lastName: cancelledLesson.lastName,
          email: cancelledLesson.email,
          phoneNumber: cancelledLesson.phoneNumber,
        }),
        lessonType: cancelledLesson.lessonType,
        level: cancelledLesson.level,
        language: cancelledLesson.language,
        date: cancelledLesson.date,
        startTime: cancelledLesson.startTime,
        duration: cancelledLesson.duration,
        numberOfPeople: cancelledLesson.numberOfPeople,
        totalPrice: cancelledLesson.totalPrice,
        teacherName: formatTeacherNames(extractLessonTeachers(cancelledLesson)),
      })

      return NextResponse.json(serializeLessonStatusResponse(cancelledLesson))
    }

    return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
  } catch (error) {
    if (error instanceof StatusEditHttpError) {
      return NextResponse.json(
        {
          code: error.code,
          message: error.message,
          ...(error.extra || {}),
        },
        { status: error.status },
      )
    }
    console.error('Failed to cancel booking', error)
    return NextResponse.json(
      { message: 'Failed to cancel booking' },
      { status: 500 },
    )
  }
}
