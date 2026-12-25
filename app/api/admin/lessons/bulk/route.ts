import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import { lessonRecipientsFromJson, sendLessonBookingEmail, sendReviewRequestEmail } from '@/lib/booking-email'
import { formatUtcYmd } from '@/lib/date-range'
import { partitionNonClashingLessonIds } from '@/lib/lesson-clashes'
import {
  extractLessonTeacherIds,
  extractLessonTeachers,
  formatTeacherNames,
  LESSON_TEACHERS_INCLUDE,
} from '@/lib/lesson-teachers'

export const dynamic = 'force-dynamic'

const MAX_BULK_IDS = 100

export async function POST(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    const action = body?.action as string | undefined
    const status = body?.status as string | undefined
    const rawIds = Array.isArray(body?.ids) ? (body.ids as unknown[]) : []

    const ids = Array.from(
      new Set(
        rawIds.filter((id): id is string => typeof id === 'string' && id.trim() !== ''),
      ),
    ).slice(0, MAX_BULK_IDS)

    if (ids.length === 0) {
      return NextResponse.json({ message: 'No lessons selected' }, { status: 400 })
    }

    if (action === 'delete') {
      const result = await prisma.lesson.deleteMany({
        where: { id: { in: ids } },
      })
      return NextResponse.json({ deletedCount: result.count })
    }

    if (action === 'status') {
      if (!status || !Object.values(LessonStatus).includes(status as LessonStatus)) {
        return NextResponse.json({ message: 'Invalid lesson status' }, { status: 400 })
      }

      const targetStatus = status as LessonStatus
      let targetIds = ids
      let skippedCount = 0

      if (targetStatus !== LessonStatus.CANCELLED) {
        const targetLessons = await prisma.lesson.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            bookingNumber: true,
            teacherId: true,
            lessonTeachers: { select: { teacherId: true } },
            date: true,
            startTime: true,
            duration: true,
            status: true,
            firstName: true,
            lastName: true,
          },
        })
        const teacherIds = Array.from(
          new Set(targetLessons.flatMap((l) => extractLessonTeacherIds(l))),
        )
        const dates = targetLessons.map((l) => l.date)
        const minDate = dates.length > 0 ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null
        const maxDate = dates.length > 0 ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null
        const existingActive =
          teacherIds.length > 0 && minDate && maxDate
            ? await prisma.lesson.findMany({
                where: {
                  lessonTeachers: { some: { teacherId: { in: teacherIds } } },
                  id: { notIn: ids },
                  status: { not: LessonStatus.CANCELLED },
                  date: { gte: minDate, lte: maxDate },
                },
                select: {
                  id: true,
                  bookingNumber: true,
                  teacherId: true,
                  lessonTeachers: { select: { teacherId: true } },
                  date: true,
                  startTime: true,
                  duration: true,
                  status: true,
                  firstName: true,
                  lastName: true,
                },
              })
            : []

        const partitioned = partitionNonClashingLessonIds(
          targetLessons.map((l) => {
            const tids = extractLessonTeacherIds(l)
            return {
              id: l.id,
              bookingNumber: l.bookingNumber,
              teacherId: tids[0] ?? null,
              teacherIds: tids,
              date: formatUtcYmd(l.date),
              startTime: l.startTime,
              duration: l.duration,
              status: l.status,
              customer: `${l.firstName} ${l.lastName}`.trim(),
            }
          }),
          existingActive.map((l) => {
            const tids = extractLessonTeacherIds(l)
            return {
              id: l.id,
              bookingNumber: l.bookingNumber,
              teacherId: tids[0] ?? null,
              teacherIds: tids,
              date: formatUtcYmd(l.date),
              startTime: l.startTime,
              duration: l.duration,
              status: l.status,
              customer: `${l.firstName} ${l.lastName}`.trim(),
            }
          }),
        )
        targetIds = partitioned.allowedIds
        skippedCount = partitioned.skippedIds.length
      }

      if (targetIds.length === 0) {
        return NextResponse.json({ updatedCount: 0, skippedCount, emailSentCount: 0, emailError: null })
      }

      const shouldNotify =
        targetStatus === LessonStatus.CONFIRMED ||
        targetStatus === LessonStatus.CANCELLED
      const lessonsToNotify = shouldNotify
        ? await prisma.lesson.findMany({
            where: {
              id: { in: targetIds },
              status: { not: targetStatus },
            },
            include: LESSON_TEACHERS_INCLUDE,
          })
        : []

      const lessonsForReview =
        targetStatus === LessonStatus.COMPLETED
          ? await prisma.lesson.findMany({
              where: {
                id: { in: targetIds },
                reviewEmailSentAt: null,
                status: { not: LessonStatus.COMPLETED },
              },
            })
          : []

      const updated = await prisma.lesson.updateMany({
        where: { id: { in: targetIds } },
        data: { status: targetStatus },
      })

      let emailSentCount = 0
      let emailError: string | null = null
      if (lessonsToNotify.length > 0) {
        const emailResults = await Promise.allSettled(
          lessonsToNotify.map((lesson) =>
            sendLessonBookingEmail({
              locale: lesson.locale,
              bookingId: lesson.bookingNumber || lesson.id,
              status: targetStatus,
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
              teacherName: formatTeacherNames(extractLessonTeachers(lesson)),
            }),
          ),
        )
        for (const res of emailResults) {
          if (res.status === 'fulfilled') {
            if (res.value.sent) emailSentCount++
            else if (!emailError && res.value.error) emailError = res.value.error
          }
        }
      }

      if (lessonsForReview.length > 0) {
        const sentIds: string[] = []
        await Promise.allSettled(
          lessonsForReview.map(async (l) => {
            const sent = await sendReviewRequestEmail({
              locale: l.locale,
              to: l.email,
              firstName: l.firstName,
              lastName: l.lastName,
              bookingId: l.bookingNumber || l.id,
              kind: 'lesson',
            })
            if (sent) sentIds.push(l.id)
          }),
        )
        if (sentIds.length > 0) {
          await prisma.lesson.updateMany({
            where: { id: { in: sentIds } },
            data: { reviewEmailSentAt: new Date() },
          })
        }
      }

      return NextResponse.json({
        updatedCount: updated.count,
        skippedCount,
        emailSentCount,
        emailError,
      })
    }

    return NextResponse.json({ message: 'Invalid bulk action' }, { status: 400 })
  } catch (error) {
    console.error('Failed to process bulk lesson action', error)
    return NextResponse.json({ message: 'Failed to process bulk lesson action' }, { status: 500 })
  }
}
