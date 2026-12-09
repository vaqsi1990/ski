import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import {
  type AdminSortOption,
  getTodayTbilisiYmd,
  normalizeYmdRange,
  parseAdminSort,
  tokenizeSearch,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const sort: AdminSortOption = parseAdminSort(searchParams.get('sort'))
    const searchTokens = tokenizeSearch(searchParams.get('search'))
    const { from: dateFrom, to: dateTo } = normalizeYmdRange(
      searchParams.get('dateFrom'), // YYYY-MM-DD
      searchParams.get('dateTo'), // YYYY-MM-DD
    )

    const limitParam = searchParams.get('limit')
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)

    const where: Prisma.LessonWhereInput = {}
    if (status && Object.values(LessonStatus).includes(status as LessonStatus)) {
      where.status = status as LessonStatus
    }
    if (dateFrom || dateTo) {
      where.date = {
        ...(dateFrom ? { gte: utcDayStart(dateFrom)! } : {}),
        ...(dateTo ? { lte: utcDayEnd(dateTo)! } : {}),
      }
    }
    if (searchTokens.length > 0) {
      where.AND = searchTokens.map((token) => ({
        OR: [
          { firstName: { contains: token, mode: 'insensitive' } },
          { lastName: { contains: token, mode: 'insensitive' } },
          { email: { contains: token, mode: 'insensitive' } },
          { phoneNumber: { contains: token, mode: 'insensitive' } },
          { personalId: { contains: token, mode: 'insensitive' } },
          {
            teacher: {
              is: {
                OR: [
                  { firstname: { contains: token, mode: 'insensitive' } },
                  { lastname: { contains: token, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      }))
    }

    let total = 0
    let safePage = 1
    let totalPages = 1
    let lessons: Prisma.LessonGetPayload<{ include: { teacher: true } }>[] = []

    if (sort === 'upcoming') {
      const todayCutoff = utcDayStart(getTodayTbilisiYmd())!
      const upcomingWhere: Prisma.LessonWhereInput = { AND: [where, { date: { gte: todayCutoff } }] }
      const pastWhere: Prisma.LessonWhereInput = { AND: [where, { date: { lt: todayCutoff } }] }

      const [upcomingTotal, pastTotal] = await Promise.all([
        prisma.lesson.count({ where: upcomingWhere }),
        prisma.lesson.count({ where: pastWhere }),
      ])

      total = upcomingTotal + pastTotal
      totalPages = limit ? Math.max(1, Math.ceil(total / limit)) : 1
      safePage = limit ? Math.min(page, totalPages) : 1
      const skip = limit ? (safePage - 1) * limit : 0
      const endIndex = limit ? skip + limit : total

      if (total === 0) {
        return NextResponse.json({
          lessons: [],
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
      const upcomingTake = Math.min(endIndex, upcomingTotal) - skip
      const pastSkip = Math.max(0, skip - upcomingTotal)
      const pastTake = endIndex - Math.max(skip, upcomingTotal)

      const [upcomingLessons, pastLessons] = await Promise.all([
        fetchUpcoming
          ? prisma.lesson.findMany({
              where: upcomingWhere,
              skip,
              take: upcomingTake,
              orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
              include: { teacher: true },
            })
          : Promise.resolve([]),
        fetchPast
          ? prisma.lesson.findMany({
              where: pastWhere,
              skip: pastSkip,
              take: pastTake,
              orderBy: [{ date: 'desc' }, { startTime: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
              include: { teacher: true },
            })
          : Promise.resolve([]),
      ])

      lessons = [...upcomingLessons, ...pastLessons]
    } else {
      total = await prisma.lesson.count({ where })
      totalPages = limit ? Math.max(1, Math.ceil(total / limit)) : 1
      safePage = limit ? Math.min(page, totalPages) : 1
      const skip = limit ? (safePage - 1) * limit : undefined

      if (total === 0) {
        return NextResponse.json({
          lessons: [],
          pagination: {
            total: 0,
            page: 1,
            limit: limit ?? 0,
            totalPages: 1,
          },
        })
      }

      const orderBy: Prisma.LessonOrderByWithRelationInput[] =
        sort === 'created_desc'
          ? [{ createdAt: 'desc' }, { id: 'desc' }]
          : [{ date: sort === 'date_asc' ? 'asc' : 'desc' }, { startTime: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }]

      lessons = await prisma.lesson.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: { teacher: true },
      })
    }

    return NextResponse.json({
      lessons: lessons.map((lesson) => {
        // Format lesson.date as a plain calendar date using UTC components.
        // The Prisma field is @db.Date (no time); when Prisma reads it, it creates a Date object
        // that represents midnight in the server's local timezone. To avoid timezone shifts,
        // we use UTC methods to extract the date components, ensuring the calendar date is preserved.
        const year = lesson.date.getUTCFullYear()
        const month = String(lesson.date.getUTCMonth() + 1).padStart(2, '0')
        const day = String(lesson.date.getUTCDate()).padStart(2, '0')
        const dateString = `${year}-${month}-${day}`

        return {
          id: lesson.id,
          customer: `${lesson.firstName} ${lesson.lastName}`,
          teacherId: lesson.teacherId,
          teacher: lesson.teacher ? { id: lesson.teacher.id, firstname: lesson.teacher.firstname, lastname: lesson.teacher.lastname } : null,
          firstName: lesson.firstName,
          lastName: lesson.lastName,
          email: lesson.email,
          phoneNumber: lesson.phoneNumber,
          personalId: lesson.personalId,
          numberOfPeople: lesson.numberOfPeople,
          duration: lesson.duration,
          level: lesson.level,
          lessonType: lesson.lessonType,
          date: dateString,
          startTime: lesson.startTime,
          language: lesson.language,
          status: lesson.status,
          totalPrice: lesson.totalPrice,
          createdAt: lesson.createdAt.toISOString(),
          updatedAt: lesson.updatedAt.toISOString(),
        }
      }),
      pagination: {
        total,
        page: safePage,
        limit: limit ?? total,
        totalPages,
      },
    })
  } catch (error) {
    console.error('Failed to fetch lessons', error)
    return NextResponse.json({ message: 'Failed to fetch lessons' }, { status: 500 })
  }
}
