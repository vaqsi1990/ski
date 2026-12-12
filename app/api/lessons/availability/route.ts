import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import {
  getTodayTbilisiYmd,
  isYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { doTimeRangesOverlap } from '@/lib/lesson-clashes'

export const dynamic = 'force-dynamic'

const LESSON_SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']
const BUSINESS_UTC_OFFSET_MS = 4 * 60 * 60 * 1000

function getCurrentTbilisiHour(now: Date = new Date()): number {
  const shifted = new Date(now.getTime() + BUSINESS_UTC_OFFSET_MS)
  return shifted.getUTCHours()
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const date = searchParams.get('date')
    const rawDuration = parseInt(searchParams.get('duration') || '1', 10)
    const duration = [1, 2, 3].includes(rawDuration) ? rawDuration : 1

    if (!isYmd(date)) {
      return NextResponse.json(
        { message: 'Valid date (YYYY-MM-DD) is required' },
        { status: 400 },
      )
    }

    const todayYmd = getTodayTbilisiYmd()
    const currentHour = getCurrentTbilisiHour()
    const isPastDay = date < todayYmd

    const [totalInstructors, dayLessons] = await Promise.all([
      prisma.teacher.count(),
      isPastDay
        ? Promise.resolve([])
        : prisma.lesson.findMany({
            where: {
              date: { gte: utcDayStart(date)!, lte: utcDayEnd(date)! },
              status: { not: LessonStatus.CANCELLED },
            },
            select: {
              startTime: true,
              duration: true,
            },
          }),
    ])

    const slots: Record<
      string,
      { available: boolean; booked: number; remaining: number | null; isPast: boolean }
    > = {}

    for (const slot of LESSON_SLOTS) {
      const slotHour = parseInt(slot.split(':')[0], 10)
      const isPast = isPastDay || (date === todayYmd && slotHour <= currentHour)
      const booked = dayLessons.filter((lesson) =>
        doTimeRangesOverlap(slot, duration, lesson.startTime, lesson.duration),
      ).length

      const remaining =
        totalInstructors > 0 ? Math.max(0, totalInstructors - booked) : null
      const available = !isPast && (remaining === null || remaining > 0)

      slots[slot] = {
        available,
        booked,
        remaining,
        isPast,
      }
    }

    return NextResponse.json({
      date,
      duration,
      totalInstructors,
      slots,
    })
  } catch (error) {
    console.error('Failed to check lesson availability', error)
    return NextResponse.json(
      { message: 'Failed to check lesson availability' },
      { status: 500 },
    )
  }
}
