import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import {
  type AdminSortOption,
  formatUtcYmd,
  getTodayTbilisiYmd,
  normalizeYmdRange,
  parseAdminSort,
  tokenizeSearch,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import {
  doTimeRangesOverlap,
  findLessonClashesForTeacher,
  formatEndTime,
  type LessonClashInfo,
  type LessonTimeCandidate,
} from '@/lib/lesson-clashes'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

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
          { bookingNumber: { contains: token, mode: 'insensitive' } },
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

    type LessonBucket = {
      where: Prisma.LessonWhereInput
      orderBy: Prisma.LessonOrderByWithRelationInput[]
    }

    let buckets: LessonBucket[] = []

    if (sort === 'upcoming') {
      const todayCutoff = utcDayStart(getTodayTbilisiYmd())!
      const upcomingOrder: Prisma.LessonOrderByWithRelationInput[] = [
        { date: 'asc' },
        { startTime: 'asc' },
        { createdAt: 'desc' },
        { id: 'desc' },
      ]
      const pastOrder: Prisma.LessonOrderByWithRelationInput[] = [
        { date: 'desc' },
        { startTime: 'asc' },
        { createdAt: 'desc' },
        { id: 'desc' },
      ]

      buckets = [
        {
          where: { AND: [where, { teacherId: null }, { date: { gte: todayCutoff } }] },
          orderBy: upcomingOrder,
        },
        {
          where: { AND: [where, { teacherId: null }, { date: { lt: todayCutoff } }] },
          orderBy: pastOrder,
        },
        {
          where: { AND: [where, { teacherId: { not: null } }, { date: { gte: todayCutoff } }] },
          orderBy: upcomingOrder,
        },
        {
          where: { AND: [where, { teacherId: { not: null } }, { date: { lt: todayCutoff } }] },
          orderBy: pastOrder,
        },
      ]
    } else {
      const orderBy: Prisma.LessonOrderByWithRelationInput[] =
        sort === 'created_desc'
          ? [{ createdAt: 'desc' }, { id: 'desc' }]
          : [{ date: sort === 'date_asc' ? 'asc' : 'desc' }, { startTime: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }]

      buckets = [
        {
          where: { AND: [where, { teacherId: null }] },
          orderBy,
        },
        {
          where: { AND: [where, { teacherId: { not: null } }] },
          orderBy,
        },
      ]
    }

    const counts = await Promise.all(buckets.map((b) => prisma.lesson.count({ where: b.where })))
    const total = counts.reduce((sum, count) => sum + count, 0)
    const totalPages = limit ? Math.max(1, Math.ceil(total / limit)) : 1
    const safePage = limit ? Math.min(page, totalPages) : 1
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

    let offset = 0
    const bucketPromises = buckets.map((bucket, idx) => {
      const count = counts[idx]
      const bucketStart = offset
      const bucketEnd = offset + count
      offset = bucketEnd

      const sliceStart = Math.max(skip, bucketStart)
      const sliceEnd = Math.min(endIndex, bucketEnd)
      if (sliceEnd <= sliceStart) {
        return Promise.resolve([] as Prisma.LessonGetPayload<{ include: { teacher: true } }>[])
      }

      return prisma.lesson.findMany({
        where: bucket.where,
        skip: sliceStart - bucketStart,
        take: sliceEnd - sliceStart,
        orderBy: bucket.orderBy,
        include: { teacher: true },
      })
    })

    const bucketResults = await Promise.all(bucketPromises)
    const lessons = bucketResults.flat()

    const uniqueDates = Array.from(new Set(lessons.map((l) => formatUtcYmd(l.date))))
    const sameDateLessons =
      uniqueDates.length > 0
        ? await prisma.lesson.findMany({
            where: {
              teacherId: { not: null },
              status: { not: LessonStatus.CANCELLED },
              OR: uniqueDates.map((ymd) => ({
                date: { gte: utcDayStart(ymd)!, lte: utcDayEnd(ymd)! },
              })),
            },
            select: {
              id: true,
              bookingNumber: true,
              teacherId: true,
              date: true,
              startTime: true,
              duration: true,
              status: true,
              firstName: true,
              lastName: true,
            },
          })
        : []

    const candidates: LessonTimeCandidate[] = sameDateLessons.map((item) => ({
      id: item.id,
      bookingNumber: item.bookingNumber,
      teacherId: item.teacherId,
      date: formatUtcYmd(item.date),
      startTime: item.startTime,
      duration: item.duration,
      status: item.status,
      customer: `${item.firstName} ${item.lastName}`.trim(),
    }))

    return NextResponse.json({
      lessons: lessons.map((lesson) => {
        const dateString = formatUtcYmd(lesson.date)
        const clashes =
          lesson.teacherId && lesson.status !== LessonStatus.CANCELLED
            ? findLessonClashesForTeacher(
                {
                  id: lesson.id,
                  date: dateString,
                  startTime: lesson.startTime,
                  duration: lesson.duration,
                },
                lesson.teacherId,
                candidates,
              )
            : []

        const busyTeachers: Record<string, LessonClashInfo[]> = {}
        if (lesson.status !== LessonStatus.CANCELLED) {
          for (const candidate of candidates) {
            if (!candidate.teacherId || candidate.id === lesson.id) continue
            if (candidate.date !== dateString) continue
            if (!doTimeRangesOverlap(lesson.startTime, lesson.duration, candidate.startTime, candidate.duration)) {
              continue
            }
            if (!busyTeachers[candidate.teacherId]) {
              busyTeachers[candidate.teacherId] = []
            }
            busyTeachers[candidate.teacherId].push({
              id: candidate.id,
              bookingNumber: candidate.bookingNumber ?? null,
              customer: candidate.customer?.trim() || '—',
              startTime: candidate.startTime,
              endTime: formatEndTime(candidate.startTime, candidate.duration),
              duration: candidate.duration,
            })
          }
        }

        return {
          id: lesson.id,
          bookingNumber: lesson.bookingNumber,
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
          clashes,
          busyTeachers,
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
