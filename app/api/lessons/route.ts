import { after, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LessonLanguage, LessonLevel, LessonStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import { lessonRecipientsFromJson, normalizeLocale, sendLessonBookingEmail } from '@/lib/booking-email'
import {
  getCurrentTbilisiHour,
  getTodayTbilisiYmd,
  isYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { getPeakConcurrentLessons, isValidSlotStartTime } from '@/lib/lesson-clashes'
import { checkRateLimit, isHoneypotTriggered } from '@/lib/rate-limit'
import {
  LESSON_BLOCKED_DATES_KEY,
  LESSONS_ENABLED_KEY,
  getLessonBlockedDates,
  isLessonDateBlocked,
  isLessonsBookingEnabled,
  parseBlockedDatesValue,
} from '@/lib/app-settings'

export const dynamic = 'force-dynamic'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const DEFAULT_LESSON_PRICING: Record<number, Record<number, number>> = {
  1: { 1: 120, 2: 200, 3: 270 },
  2: { 1: 200, 2: 360, 3: 480 },
  3: { 1: 270, 2: 480, 3: 720 },
  4: { 1: 400, 2: 640, 3: 960 },
}

function cloneDefaultPricing(): Record<number, Record<number, number>> {
  return {
    1: { ...DEFAULT_LESSON_PRICING[1] },
    2: { ...DEFAULT_LESSON_PRICING[2] },
    3: { ...DEFAULT_LESSON_PRICING[3] },
    4: { ...DEFAULT_LESSON_PRICING[4] },
  }
}

class LessonHttpError extends Error {
  status: number
  code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Get pricing from database merged over defaults
async function getPricing() {
  const pricingMatrix = cloneDefaultPricing()
  try {
    const pricing = await prisma.lessonPricing.findMany({
      orderBy: [
        { numberOfPeople: 'asc' },
        { duration: 'asc' },
      ],
    })

    pricing.forEach((p: { numberOfPeople: number; duration: number; price: number }) => {
      if (!pricingMatrix[p.numberOfPeople]) {
        pricingMatrix[p.numberOfPeople] = {}
      }
      pricingMatrix[p.numberOfPeople][p.duration] = p.price
    })

    return pricingMatrix
  } catch (error) {
    console.error('Failed to fetch pricing from database, using defaults', error)
    return pricingMatrix
  }
}

function sanitizeLessonParticipants(rawParticipants: unknown, maxCount: number) {
  if (!Array.isArray(rawParticipants)) return undefined
  return rawParticipants
    .slice(0, maxCount)
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry) => ({
      firstName: typeof entry.firstName === 'string' ? entry.firstName.trim() : '',
      lastName: typeof entry.lastName === 'string' ? entry.lastName.trim() : '',
      email: typeof entry.email === 'string' ? entry.email.trim() : '',
      phoneNumber: typeof entry.phoneNumber === 'string' ? entry.phoneNumber.trim() : '',
      personalId: typeof entry.personalId === 'string' ? entry.personalId.trim() : '',
    }))
    .filter((p) => p.firstName || p.lastName || p.email || p.phoneNumber)
}

export async function GET() {
  const [pricing, lessonsEnabled, blockedLessonDates] = await Promise.all([
    getPricing(),
    isLessonsBookingEnabled(),
    getLessonBlockedDates(),
  ])
  return NextResponse.json({ pricing, lessonsEnabled, blockedLessonDates })
}

export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(request, 'lessons', 10, 10 * 60 * 1000)
    if (!rate.allowed) {
      return NextResponse.json(
        {
          code: 'RATE_LIMITED',
          message: 'Too many lesson booking requests. Please wait a few minutes and try again.',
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

    if (!(await isLessonsBookingEnabled())) {
      return NextResponse.json(
        { code: 'LESSONS_DISABLED', message: 'Lesson bookings are currently unavailable.' },
        { status: 403 },
      )
    }

    const {
      numberOfPeople,
      duration,
      level,
      lessonType,
      date,
      startTime,
      language,
      firstName,
      lastName,
      phoneNumber,
      email,
      personalId,
      locale,
      participants,
    } = body

    const cleanFirstName = typeof firstName === 'string' ? firstName.trim() : ''
    const cleanLastName = typeof lastName === 'string' ? lastName.trim() : ''
    const cleanPhone = typeof phoneNumber === 'string' ? phoneNumber.trim() : ''
    const cleanEmail = typeof email === 'string' ? email.trim() : ''
    const cleanPersonalId = typeof personalId === 'string' ? personalId.trim() : ''
    const cleanDate = typeof date === 'string' ? date.trim() : ''
    const cleanStartTime = typeof startTime === 'string' ? startTime.trim() : ''

    if (
      !numberOfPeople ||
      !duration ||
      !level ||
      !lessonType ||
      !cleanDate ||
      !cleanStartTime ||
      !language ||
      !cleanFirstName ||
      !cleanLastName ||
      !cleanPhone ||
      !cleanEmail ||
      !cleanPersonalId
    ) {
      return NextResponse.json({ message: 'Missing required fields' }, { status: 400 })
    }

    if (!EMAIL_RE.test(cleanEmail) || cleanPhone.replace(/\D/g, '').length < 6) {
      return NextResponse.json({ message: 'Invalid contact details' }, { status: 400 })
    }

    if (!['SKI', 'SNOWBOARD'].includes(String(lessonType))) {
      return NextResponse.json({ message: 'Lesson type must be SKI or SNOWBOARD' }, { status: 400 })
    }

    if (!Object.values(LessonLevel).includes(String(level) as LessonLevel)) {
      return NextResponse.json({ message: 'Invalid lesson level' }, { status: 400 })
    }

    if (!Object.values(LessonLanguage).includes(String(language) as LessonLanguage)) {
      return NextResponse.json({ message: 'Invalid lesson language' }, { status: 400 })
    }

    const people = parseInt(String(numberOfPeople), 10)
    if (!Number.isInteger(people) || people < 1 || people > 4) {
      return NextResponse.json({ message: 'Number of people must be between 1 and 4' }, { status: 400 })
    }

    const hours = parseInt(String(duration), 10)
    if (![1, 2, 3].includes(hours)) {
      return NextResponse.json({ message: 'Duration must be 1, 2, or 3 hours' }, { status: 400 })
    }

    if (!isValidSlotStartTime(cleanStartTime)) {
      return NextResponse.json({ message: 'Start time must be between 10:00 and 15:00' }, { status: 400 })
    }

    const PRICING = await getPricing()
    const price = PRICING[people]?.[hours]
    if (!price) {
      return NextResponse.json({ message: 'Invalid pricing combination' }, { status: 400 })
    }

    if (!isYmd(cleanDate)) {
      return NextResponse.json({ message: 'Invalid date. Expected YYYY-MM-DD' }, { status: 400 })
    }

    if (await isLessonDateBlocked(cleanDate)) {
      return NextResponse.json(
        {
          code: 'LESSON_DATE_BLOCKED',
          message: 'Lessons are not available for booking on this date.',
        },
        { status: 403 },
      )
    }

    const lessonDate = utcDayStart(cleanDate)!
    const todayYmd = getTodayTbilisiYmd()
    if (cleanDate < todayYmd) {
      return NextResponse.json({ message: 'Date cannot be in the past' }, { status: 400 })
    }

    const slotHour = parseInt(cleanStartTime.split(':')[0], 10)
    if (cleanDate === todayYmd && slotHour <= getCurrentTbilisiHour()) {
      return NextResponse.json({ message: 'Selected time slot has already passed' }, { status: 400 })
    }

    const boundedParticipants = sanitizeLessonParticipants(participants, people)

    const lesson = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281902)`

      const settings = await tx.appSetting.findMany({
        where: { key: { in: [LESSONS_ENABLED_KEY, LESSON_BLOCKED_DATES_KEY] } },
        select: { key: true, value: true },
      })
      const enabledRow = settings.find((row) => row.key === LESSONS_ENABLED_KEY)
      if (enabledRow?.value === 'false') {
        throw new LessonHttpError(
          403,
          'Lesson bookings are currently unavailable.',
          'LESSONS_DISABLED',
        )
      }
      const blockedRow = settings.find((row) => row.key === LESSON_BLOCKED_DATES_KEY)
      if (parseBlockedDatesValue(blockedRow?.value).includes(cleanDate)) {
        throw new LessonHttpError(
          403,
          'Lessons are not available for booking on this date.',
          'LESSON_DATE_BLOCKED',
        )
      }

      const [totalInstructors, dayLessons] = await Promise.all([
        tx.teacher.count(),
        tx.lesson.findMany({
          where: {
            date: {
              gte: utcDayStart(cleanDate)!,
              lte: utcDayEnd(cleanDate)!,
            },
            status: { not: LessonStatus.CANCELLED },
          },
          select: {
            startTime: true,
            duration: true,
            _count: { select: { lessonTeachers: true } },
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
          throw new LessonHttpError(
            409,
            'No instructors available for this date and time. Please select another slot.',
            'NO_INSTRUCTOR_AVAILABLE',
          )
        }
      }

      return tx.lesson.create({
        data: {
          numberOfPeople: people,
          duration: hours,
          level: String(level) as LessonLevel,
          lessonType: lessonType as 'SKI' | 'SNOWBOARD',
          date: lessonDate,
          startTime: cleanStartTime,
          language: String(language) as LessonLanguage,
          firstName: cleanFirstName,
          lastName: cleanLastName,
          phoneNumber: cleanPhone,
          email: cleanEmail,
          personalId: cleanPersonalId,
          totalPrice: price,
          status: LessonStatus.PENDING,
          locale: normalizeLocale(locale),
          participants: lessonRecipientsFromJson(boundedParticipants, {
            firstName: cleanFirstName,
            lastName: cleanLastName,
            email: cleanEmail,
            phoneNumber: cleanPhone,
          }) as Prisma.InputJsonValue,
        },
      })
    })

    after(async () => {
      try {
        await sendLessonBookingEmail({
          locale: lesson.locale,
          bookingId: lesson.bookingNumber || lesson.id,
          status: lesson.status,
          recipients: lessonRecipientsFromJson(lesson.participants, {
            firstName: lesson.firstName,
            lastName: lesson.lastName,
            email: lesson.email,
            phoneNumber: lesson.phoneNumber,
          }),
          lessonType: lesson.lessonType,
          level: lesson.level,
          language: lesson.language,
          date: lesson.date,
          startTime: lesson.startTime,
          duration: lesson.duration,
          numberOfPeople: lesson.numberOfPeople,
          totalPrice: lesson.totalPrice,
          teacherName: null,
        })
      } catch (emailErr) {
        console.error('Failed to send pending lesson notification email', emailErr)
      }
    })

    return NextResponse.json({
      id: lesson.id,
      bookingNumber: lesson.bookingNumber,
      emailSent: true,
      message: 'Lesson booking created successfully',
      lesson: {
        id: lesson.id,
        bookingNumber: lesson.bookingNumber,
        customer: `${lesson.firstName} ${lesson.lastName}`,
        numberOfPeople: lesson.numberOfPeople,
        duration: lesson.duration,
        level: lesson.level,
        lessonType: lesson.lessonType,
        date: lesson.date,
        startTime: lesson.startTime,
        language: lesson.language,
        totalPrice: lesson.totalPrice,
        status: lesson.status,
      },
    })
  } catch (error) {
    if (error instanceof LessonHttpError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: error.status },
      )
    }
    console.error('Failed to create lesson booking', error)
    return NextResponse.json({ message: 'Failed to create lesson booking' }, { status: 500 })
  }
}
