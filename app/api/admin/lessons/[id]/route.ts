import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import { lessonRecipientsFromJson, sendLessonBookingEmail, sendReviewRequestEmail } from '@/lib/booking-email'
import { formatUtcYmd, utcDayEnd, utcDayStart } from '@/lib/date-range'
import { findLessonClashesForTeacher, type LessonClashInfo, type LessonTimeCandidate } from '@/lib/lesson-clashes'
import {
  extractLessonTeacherIds,
  extractLessonTeachers,
  formatTeacherNames,
  LESSON_TEACHERS_INCLUDE,
} from '@/lib/lesson-teachers'

export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const body = await request.json()

    const updateData: {
      status?: LessonStatus
      teacherId?: string | null
    } = {}

    if (body.status && Object.values(LessonStatus).includes(body.status)) {
      updateData.status = body.status as LessonStatus
    }

    const existing = await prisma.lesson.findUnique({
      where: { id },
      select: {
        id: true,
        bookingNumber: true,
        status: true,
        reviewEmailSentAt: true,
        date: true,
        startTime: true,
        duration: true,
        teacherId: true,
        lessonTeachers: {
          select: { teacherId: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    })

    if (!existing) {
      return NextResponse.json({ message: 'Lesson not found' }, { status: 404 })
    }

    const existingTeacherIds = extractLessonTeacherIds(existing)
    const hasTeacherUpdate = body.teacherIds !== undefined || body.teacherId !== undefined
    let nextTeacherIds = existingTeacherIds

    if (hasTeacherUpdate) {
      if (body.teacherIds !== undefined) {
        if (!Array.isArray(body.teacherIds)) {
          return NextResponse.json({ message: 'Invalid teachers list' }, { status: 400 })
        }
        const seen = new Set<string>()
        const normalized: string[] = []
        for (const rawId of body.teacherIds) {
          if (typeof rawId === 'string') {
            const clean = rawId.trim()
            if (clean && !seen.has(clean)) {
              seen.add(clean)
              normalized.push(clean)
            }
          }
        }
        nextTeacherIds = normalized
      } else {
        nextTeacherIds =
          body.teacherId === null || body.teacherId === ''
            ? []
            : [String(body.teacherId).trim()].filter(Boolean)
      }

      if (nextTeacherIds.length > 0) {
        const foundTeachers = await prisma.teacher.findMany({
          where: { id: { in: nextTeacherIds } },
          select: { id: true, firstname: true, lastname: true },
        })
        if (foundTeachers.length !== nextTeacherIds.length) {
          return NextResponse.json({ message: 'Invalid teacher' }, { status: 400 })
        }
      }

      updateData.teacherId = nextTeacherIds[0] ?? null
    }

    const resultingTeacherIds = hasTeacherUpdate ? nextTeacherIds : existingTeacherIds
    const resultingStatus = updateData.status ?? existing.status
    const needsClashCheck =
      resultingStatus !== LessonStatus.CANCELLED &&
      resultingTeacherIds.length > 0 &&
      !body.forceAssign &&
      (hasTeacherUpdate || existing.status === LessonStatus.CANCELLED)

    if (needsClashCheck) {
      const teacherIdsToCheck =
        existing.status === LessonStatus.CANCELLED
          ? resultingTeacherIds
          : resultingTeacherIds.filter((tid) => !existingTeacherIds.includes(tid))

      if (teacherIdsToCheck.length > 0) {
        const dateYmd = formatUtcYmd(existing.date)
        const [teacherLessons, checkedTeachers] = await Promise.all([
          prisma.lesson.findMany({
            where: {
              lessonTeachers: { some: { teacherId: { in: teacherIdsToCheck } } },
              date: { gte: utcDayStart(dateYmd)!, lte: utcDayEnd(dateYmd)! },
              status: { not: LessonStatus.CANCELLED },
              id: { not: id },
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
          }),
          prisma.teacher.findMany({
            where: { id: { in: teacherIdsToCheck } },
            select: { id: true, firstname: true, lastname: true },
          }),
        ])

        const teacherNameById = new Map(
          checkedTeachers.map((t) => [t.id, `${t.firstname} ${t.lastname}`.trim()]),
        )

        const candidateItems: LessonTimeCandidate[] = teacherLessons.map((item) => {
          const itemTeacherIds = extractLessonTeacherIds(item)
          return {
            id: item.id,
            bookingNumber: item.bookingNumber,
            teacherId: itemTeacherIds[0] ?? null,
            teacherIds: itemTeacherIds,
            date: formatUtcYmd(item.date),
            startTime: item.startTime,
            duration: item.duration,
            status: item.status,
            customer: `${item.firstName} ${item.lastName}`.trim(),
          }
        })

        const clashes: LessonClashInfo[] = []
        const clashingTeacherIdSet = new Set<string>()
        for (const tid of teacherIdsToCheck) {
          const tName = teacherNameById.get(tid) ?? ''
          const tClashes = findLessonClashesForTeacher(
            {
              id: existing.id,
              date: dateYmd,
              startTime: existing.startTime,
              duration: existing.duration,
            },
            tid,
            candidateItems,
          )
          if (tClashes.length > 0) {
            clashingTeacherIdSet.add(tid)
            for (const c of tClashes) {
              clashes.push({
                ...c,
                teacherId: tid,
                teacherName: tName,
              })
            }
          }
        }

        if (clashes.length > 0) {
          const clashingTeacherIds = Array.from(clashingTeacherIdSet)
          const clashingTeacherNames = clashingTeacherIds
            .map((tid) => teacherNameById.get(tid))
            .filter((name): name is string => Boolean(name))
          return NextResponse.json(
            {
              code: 'TEACHER_CLASH',
              message: 'Instructor has a conflicting lesson at this time',
              clashes,
              clashingTeacherIds,
              clashingTeacherNames,
            },
            { status: 409 },
          )
        }
      }
    }

    if (body.resendEmail === true) {
      const allowedResendStatuses: LessonStatus[] = [
        LessonStatus.PENDING,
        LessonStatus.CONFIRMED,
        LessonStatus.CANCELLED,
      ]
      if (!allowedResendStatuses.includes(resultingStatus)) {
        return NextResponse.json(
          { message: 'Resend email is only available for Pending, Confirmed, or Cancelled lessons' },
          { status: 400 },
        )
      }
    }

    const lesson = await prisma.$transaction(async (tx) => {
      if (Object.keys(updateData).length > 0) {
        await tx.lesson.update({
          where: { id },
          data: updateData,
        })
      }

      if (hasTeacherUpdate) {
        await tx.lessonTeacher.deleteMany({
          where:
            resultingTeacherIds.length > 0
              ? { lessonId: id, teacherId: { notIn: resultingTeacherIds } }
              : { lessonId: id },
        })
        if (resultingTeacherIds.length > 0) {
          const existingSet = new Set(existingTeacherIds)
          const toAdd = resultingTeacherIds.filter((tid) => !existingSet.has(tid))
          if (toAdd.length > 0) {
            await tx.lessonTeacher.createMany({
              data: toAdd.map((teacherId) => ({ lessonId: id, teacherId })),
              skipDuplicates: true,
            })
          }
        }
      }

      return tx.lesson.findUniqueOrThrow({
        where: { id },
        include: LESSON_TEACHERS_INCLUDE,
      })
    })

    const assignedTeachers = extractLessonTeachers(lesson)
    const assignedTeacherIds = assignedTeachers.map((t) => t.id)
    const assignedTeacherName = formatTeacherNames(assignedTeachers)

    let emailSent: boolean | null = null
    let emailError: string | null = null
    const transitionedToConfirmed =
      existing.status !== LessonStatus.CONFIRMED && lesson.status === LessonStatus.CONFIRMED
    const transitionedToCancelled =
      existing.status !== LessonStatus.CANCELLED && lesson.status === LessonStatus.CANCELLED
    const shouldSendEmail =
      body.resendEmail === true || transitionedToConfirmed || transitionedToCancelled

    if (shouldSendEmail) {
      const emailStatus =
        lesson.status === LessonStatus.CANCELLED
          ? LessonStatus.CANCELLED
          : lesson.status === LessonStatus.PENDING
            ? LessonStatus.PENDING
            : LessonStatus.CONFIRMED
      const emailResult = await sendLessonBookingEmail({
        locale: lesson.locale,
        bookingId: lesson.bookingNumber || lesson.id,
        status: emailStatus,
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
        teacherName: assignedTeacherName,
      })
      emailSent = emailResult.sent
      emailError = emailResult.error
    }

    if (
      !existing.reviewEmailSentAt &&
      existing.status !== LessonStatus.COMPLETED &&
      lesson.status === LessonStatus.COMPLETED
    ) {
      const sentReview = await sendReviewRequestEmail({
        locale: lesson.locale,
        to: lesson.email,
        firstName: lesson.firstName,
        lastName: lesson.lastName,
        bookingId: lesson.bookingNumber || lesson.id,
        kind: 'lesson',
      })
      if (sentReview) {
        await prisma.lesson.update({
          where: { id: lesson.id },
          data: { reviewEmailSentAt: new Date() },
        })
      }
    }

    const dateYmd = formatUtcYmd(lesson.date)
    let sameDateCandidates: LessonTimeCandidate[] | undefined
    if (hasTeacherUpdate || updateData.status !== undefined) {
      const sameDateLessons = await prisma.lesson.findMany({
        where: {
          lessonTeachers: { some: {} },
          status: { not: LessonStatus.CANCELLED },
          date: { gte: utcDayStart(dateYmd)!, lte: utcDayEnd(dateYmd)! },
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
      sameDateCandidates = sameDateLessons.map((item) => {
        const itemTeacherIds = extractLessonTeacherIds(item)
        return {
          id: item.id,
          bookingNumber: item.bookingNumber,
          teacherId: itemTeacherIds[0] ?? null,
          teacherIds: itemTeacherIds,
          date: formatUtcYmd(item.date),
          startTime: item.startTime,
          duration: item.duration,
          status: item.status,
          customer: `${item.firstName} ${item.lastName}`.trim(),
        }
      })
    }

    return NextResponse.json({
      id: lesson.id,
      bookingNumber: lesson.bookingNumber,
      date: dateYmd,
      status: lesson.status,
      teacherIds: assignedTeacherIds,
      teachers: assignedTeachers,
      teacherId: assignedTeacherIds[0] ?? null,
      teacher: assignedTeachers[0] ?? null,
      teacherName: assignedTeacherName,
      ...(sameDateCandidates !== undefined ? { sameDateCandidates } : {}),
      emailSent,
      emailError,
      message: 'Lesson updated successfully',
    })
  } catch (error) {
    console.error('Failed to update lesson', error)
    return NextResponse.json({ message: 'Failed to update lesson' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params

    await prisma.lesson.delete({
      where: { id },
    })

    return NextResponse.json({ message: 'Lesson deleted successfully' })
  } catch (error) {
    console.error('Failed to delete lesson', error)
    return NextResponse.json({ message: 'Failed to delete lesson' }, { status: 500 })
  }
}
