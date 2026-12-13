import { after, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import { lessonRecipientsFromJson, normalizeLocale, sendLessonBookingEmail } from '@/lib/booking-email'
import { getTodayTbilisiYmd, utcDayEnd, utcDayStart } from '@/lib/date-range'
import { doTimeRangesOverlap } from '@/lib/lesson-clashes'
import { checkRateLimit, isHoneypotTriggered } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

class LessonHttpError extends Error {
  status: number
  code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Get pricing from database
async function getPricing() {
  try {
    const pricing = await prisma.lessonPricing.findMany({
      orderBy: [
        { numberOfPeople: 'asc' },
        { duration: 'asc' },
      ],
    })

    const pricingMatrix: Record<number, Record<number, number>> = {}
    pricing.forEach((p: { numberOfPeople: number; duration: number; price: number }) => {
      if (!pricingMatrix[p.numberOfPeople]) {
        pricingMatrix[p.numberOfPeople] = {}
      }
      pricingMatrix[p.numberOfPeople][p.duration] = p.price
    })

    if (Object.keys(pricingMatrix).length === 0) {
      return {
        1: { 1: 120, 2: 200, 3: 270 },
        2: { 1: 200, 2: 360, 3: 480 },
        3: { 1: 270, 2: 480, 3: 720 },
        4: { 1: 400, 2: 640, 3: 960 },
      }
    }

    return pricingMatrix
  } catch (error) {
    console.error('Failed to fetch pricing from database, using defaults', error)
    return {
      1: { 1: 120, 2: 200, 3: 270 },
      2: { 1: 200, 2: 360, 3: 480 },
      3: { 1: 270, 2: 480, 3: 720 },
      4: { 1: 400, 2: 640, 3: 960 },
    }
  }
}

export async function GET() {
  const pricing = await getPricing()
  return NextResponse.json({ pricing })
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

    const body = await request.json()

    if (isHoneypotTriggered(body)) {
      return NextResponse.json({ message: 'Invalid submission' }, { status: 400 })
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

    if (
      !numberOfPeople ||
      !duration ||
      !level ||
      !lessonType ||
      !date ||
      !startTime ||
      !language ||
      !firstName ||
      !lastName ||
      !phoneNumber ||
      !email ||
      !personalId
    ) {
      return NextResponse.json({ message: 'Missing required fields' }, { status: 400 })
    }

    if (!['SKI', 'SNOWBOARD'].includes(lessonType)) {
      return NextResponse.json({ message: 'Lesson type must be SKI or SNOWBOARD' }, { status: 400 })
    }

    const people = parseInt(numberOfPeople, 10)
    if (people < 1 || people > 4) {
      return NextResponse.json({ message: 'Number of people must be between 1 and 4' }, { status: 400 })
    }

    const hours = parseInt(duration, 10)
    if (![1, 2, 3].includes(hours)) {
      return NextResponse.json({ message: 'Duration must be 1, 2, or 3 hours' }, { status: 400 })
    }

    const [hour] = String(startTime).split(':').map(Number)
    if (!/^\d{2}:\d{2}$/.test(String(startTime)) || hour < 10 || hour >= 16) {
      return NextResponse.json({ message: 'Start time must be between 10:00 and 15:00' }, { status: 400 })
    }

    const PRICING = await getPricing()
    const price = PRICING[people]?.[hours]
    if (!price) {
      return NextResponse.json({ message: 'Invalid pricing combination' }, { status: 400 })
    }

    const dateMatch = typeof date === 'string' ? date.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null
    if (!dateMatch) {
      return NextResponse.json({ message: 'Invalid date format. Expected YYYY-MM-DD' }, { status: 400 })
    }

    const [, yearStr, monthStr, dayStr] = dateMatch
    const year = parseInt(yearStr, 10)
    const month = parseInt(monthStr, 10) - 1
    const day = parseInt(dayStr, 10)
    const lessonDate = new Date(Date.UTC(year, month, day))

    if (isNaN(lessonDate.getTime())) {
      return NextResponse.json({ message: 'Invalid date' }, { status: 400 })
    }

    const todayYmd = getTodayTbilisiYmd()
    if (date < todayYmd) {
      return NextResponse.json({ message: 'Date cannot be in the past' }, { status: 400 })
    }

    const lesson = await prisma.$transaction(async (tx) => {
      const [totalInstructors, dayLessons] = await Promise.all([
        tx.teacher.count(),
        tx.lesson.findMany({
          where: {
            date: {
              gte: utcDayStart(date)!,
              lte: utcDayEnd(date)!,
            },
            status: { not: LessonStatus.CANCELLED },
          },
          select: { startTime: true, duration: true },
        }),
      ])

      if (totalInstructors > 0) {
        const overlappingCount = dayLessons.filter((existing) =>
          doTimeRangesOverlap(
            String(startTime),
            hours,
            existing.startTime,
            existing.duration,
          ),
        ).length

        if (overlappingCount >= totalInstructors) {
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
          level,
          lessonType,
          date: lessonDate,
          startTime: String(startTime),
          language,
          firstName,
          lastName,
          phoneNumber,
          email,
          personalId,
          totalPrice: price,
          status: LessonStatus.PENDING,
          locale: normalizeLocale(locale),
          participants: lessonRecipientsFromJson(participants, {
            firstName,
            lastName,
            email,
            phoneNumber,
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
