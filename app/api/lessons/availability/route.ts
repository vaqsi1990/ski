import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import {
  getCurrentTbilisiHour,
  getTodayTbilisiYmd,
  isYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { getPeakConcurrentLessons } from '@/lib/lesson-clashes'
import { getLessonBlockedDates, isLessonsBookingEnabled } from '@/lib/app-settings'

export const dynamic = 'force-dynamic'

const LESSON_SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']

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

    const [lessonsEnabled, blockedDates, totalInstructors, dayLessons] = await Promise.all([
      isLessonsBookingEnabled(),
      getLessonBlockedDates(),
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
              _count: { select: { lessonTeachers: true } },
            },
          }),
    ])

    const isDateBlocked = blockedDates.includes(date)

    const slots: Record<
      string,
      { available: boolean; booked: number; remaining: number | null; isPast: boolean }
    > = {}

    for (const slot of LESSON_SLOTS) {
      const slotHour = parseInt(slot.split(':')[0], 10)
      const isPast = isPastDay || (date === todayYmd && slotHour <= currentHour)
      const booked = getPeakConcurrentLessons(
        slot,
        duration,
        dayLessons.map((l) => ({
          startTime: l.startTime,
          duration: l.duration,
          instructorsCount: l._count.lessonTeachers,
        })),
      )

      const remaining =
        totalInstructors > 0 ? Math.max(0, totalInstructors - booked) : null
      const available =
        lessonsEnabled && !isDateBlocked && !isPast && (remaining === null || remaining > 0)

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
      lessonsEnabled,
      dateBlocked: isDateBlocked,
      blockedDates,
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
