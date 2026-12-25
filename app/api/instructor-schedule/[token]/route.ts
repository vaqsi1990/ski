import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import { verifyInstructorScheduleToken } from '@/lib/instructor-schedule-token'
import {
  addDaysYmd,
  formatUtcYmd,
  getTodayTbilisiYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { formatEndTime } from '@/lib/lesson-clashes'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params
    const verification = await verifyInstructorScheduleToken(token)
    if (!verification.valid) {
      return NextResponse.json(
        { message: 'Invalid or expired schedule link' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const teacher = await prisma.teacher.findUnique({
      where: { id: verification.teacherId },
      select: { id: true, firstname: true, lastname: true },
    })
    if (!teacher) {
      return NextResponse.json(
        { message: 'Instructor not found' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const todayYmd = getTodayTbilisiYmd()
    const tomorrowYmd = addDaysYmd(todayYmd, 1)
    const endYmd = addDaysYmd(todayYmd, 7)

    const lessonsRaw = await prisma.lesson.findMany({
      where: {
        lessonTeachers: { some: { teacherId: teacher.id } },
        status: { not: LessonStatus.CANCELLED },
        date: {
          gte: utcDayStart(todayYmd)!,
          lte: utcDayEnd(endYmd)!,
        },
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        bookingNumber: true,
        date: true,
        startTime: true,
        duration: true,
        lessonType: true,
        level: true,
        language: true,
        numberOfPeople: true,
        firstName: true,
        lastName: true,
        phoneNumber: true,
        status: true,
      },
    })

    const lessons = lessonsRaw.map((l) => ({
      id: l.id,
      bookingNumber: l.bookingNumber,
      date: formatUtcYmd(l.date),
      startTime: l.startTime,
      endTime: formatEndTime(l.startTime, l.duration),
      duration: l.duration,
      lessonType: l.lessonType,
      level: l.level,
      language: l.language,
      numberOfPeople: l.numberOfPeople,
      customer: `${l.firstName} ${l.lastName}`.trim(),
      phoneNumber: l.phoneNumber,
      status: l.status,
    }))

    return NextResponse.json(
      {
        teacher: {
          firstname: teacher.firstname,
          lastname: teacher.lastname,
        },
        todayYmd,
        tomorrowYmd,
        endYmd,
        lessons,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('Failed to load instructor schedule', error)
    return NextResponse.json(
      { message: 'Failed to load instructor schedule' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
