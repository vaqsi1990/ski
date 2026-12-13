import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { formatTbilisiYmd, formatUtcYmd } from '@/lib/date-range'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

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

      const customerName = `${booking.firstName} ${booking.lastName}`.trim()

      return NextResponse.json({
        kind: 'booking',
        bookingNumber: booking.bookingNumber,
        status: booking.status,
        customerName,
        guests: extractGuestNames(booking.participants, customerName),
        startDate: formatTbilisiYmd(booking.startDate),
        endDate: formatTbilisiYmd(booking.endDate),
        startTime: booking.startTime,
        duration: booking.duration,
        numberOfPeople: booking.numberOfPeople,
        totalPrice: booking.totalPrice,
        items: booking.products.map((bp) => ({
          id: bp.productId,
          type: bp.product.type,
          size: bp.product.size,
          description: bp.product.description,
          standard: bp.product.standard,
          professional: bp.product.professional,
          price: bp.product.price,
          quantity: bp.quantity,
          details: bp.details ?? null,
        })),
      })
    }

    const lesson = await prisma.lesson.findFirst({
      where: {
        bookingNumber: { equals: ref, mode: 'insensitive' },
      },
      include: {
        teacher: true,
      },
    })

    if (lesson) {
      if (!matchesAnyParticipant(lesson.email, lesson.phoneNumber, lesson.participants, contact)) {
        return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
      }

      const customerName = `${lesson.firstName} ${lesson.lastName}`.trim()

      return NextResponse.json({
        kind: 'lesson',
        bookingNumber: lesson.bookingNumber,
        status: lesson.status,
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
        teacherName: lesson.teacher
          ? `${lesson.teacher.firstname} ${lesson.teacher.lastname}`.trim()
          : null,
        items: [],
      })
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
