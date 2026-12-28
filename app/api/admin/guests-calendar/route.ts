import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus } from '@/app/generated/prisma/enums'
import {
  addDaysYmd,
  businessDayEnd,
  businessDayStart,
  formatUtcYmd,
  getTodayTbilisiYmd,
  isYmd,
  normalizeYmdRange,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'

export const dynamic = 'force-dynamic'

const MAX_DAYS_RANGE = 93

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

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
    const dateFrom = searchParams.get('dateFrom')
    const dateTo = searchParams.get('dateTo')

    let startYmd: string
    let endYmd: string
    let year: number | undefined
    let month: number | undefined
    const rawFrom = dateFrom?.trim() || ''
    const rawTo = dateTo?.trim() || ''
    const isRange = Boolean(rawFrom || rawTo)

    if (isRange) {
      if ((rawFrom && !isYmd(rawFrom)) || (rawTo && !isYmd(rawTo))) {
        return NextResponse.json({ message: 'Invalid dateFrom or dateTo (expected YYYY-MM-DD)' }, { status: 400 })
      }
      const normalized = normalizeYmdRange(rawFrom || rawTo, rawTo || rawFrom)
      startYmd = normalized.from!
      endYmd = normalized.to!
    } else {
      const todayParts = getTodayTbilisiYmd().split('-')
      year = parseInt(searchParams.get('year') || todayParts[0], 10)
      month = parseInt(searchParams.get('month') || todayParts[1], 10)
      if (month < 1 || month > 12 || !Number.isFinite(year)) {
        return NextResponse.json({ message: 'Invalid year or month' }, { status: 400 })
      }
      const days = daysInMonth(year, month)
      const mm = String(month).padStart(2, '0')
      startYmd = `${year}-${mm}-01`
      endYmd = `${year}-${mm}-${String(days).padStart(2, '0')}`
    }

    const dateKeys: string[] = []
    let cur = startYmd
    while (cur <= endYmd) {
      dateKeys.push(cur)
      if (dateKeys.length > MAX_DAYS_RANGE) {
        return NextResponse.json({ message: `Date range must not exceed ${MAX_DAYS_RANGE} days` }, { status: 400 })
      }
      cur = addDaysYmd(cur, 1)
    }

    const dayBounds = dateKeys.map((key) => ({
      key,
      startMs: businessDayStart(key)!.getTime(),
      endMs: businessDayEnd(key)!.getTime(),
    }))
    const dates: Record<string, number> = {}
    for (const key of dateKeys) {
      dates[key] = 0
    }

    // Fetch all overlapping bookings and lessons for the entire range in 2 queries
    const [bookings, lessons] = await Promise.all([
      prisma.booking.findMany({
        where: {
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          startDate: { lte: businessDayEnd(endYmd)! },
          endDate: { gte: businessDayStart(startYmd)! },
        },
        select: { startDate: true, endDate: true, numberOfPeople: true, participants: true },
      }),
      prisma.lesson.findMany({
        where: {
          status: { not: 'CANCELLED' },
          date: { gte: utcDayStart(startYmd)!, lte: utcDayEnd(endYmd)! },
        },
        select: { date: true, numberOfPeople: true },
      }),
    ])

    for (const booking of bookings) {
      const bStart = booking.startDate.getTime()
      const bEnd = booking.endDate.getTime()
      const guestsForBooking = resolveRentalGuestCount(booking.numberOfPeople, booking.participants)
      for (const day of dayBounds) {
        if (bStart <= day.endMs && bEnd >= day.startMs) {
          dates[day.key] += guestsForBooking
        }
      }
    }

    for (const lesson of lessons) {
      const key = formatUtcYmd(lesson.date)
      if (key in dates) {
        dates[key] += lesson.numberOfPeople
      }
    }

    if (isRange) {
      return NextResponse.json({ dateFrom: startYmd, dateTo: endYmd, dates })
    }
    return NextResponse.json({ year, month, dates })
  } catch (error) {
    console.error('Failed to load guests calendar', error)
    return NextResponse.json({ message: 'Failed to load guests calendar' }, { status: 500 })
  }
}
