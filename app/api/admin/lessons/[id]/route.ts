import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { LessonStatus } from '@/app/generated/prisma/enums'
import { lessonRecipientsFromJson, sendLessonBookingEmail, sendReviewRequestEmail } from '@/lib/booking-email'
import { formatUtcYmd, utcDayEnd, utcDayStart } from '@/lib/date-range'
import { findLessonClashesForTeacher, type LessonTimeCandidate } from '@/lib/lesson-clashes'

export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const body = await request.json()

    const updateData: {
      status?: LessonStatus
      teacher?: { connect: { id: string } } | { disconnect: true }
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
      },
    })

    if (!existing) {
      return NextResponse.json({ message: 'Lesson not found' }, { status: 404 })
    }

    if (body.teacherId !== undefined) {
      if (body.teacherId === null || body.teacherId === '') {
        updateData.teacher = { disconnect: true }
      } else {
        const teacher = await prisma.teacher.findUnique({ where: { id: body.teacherId } })
        if (!teacher) {
          return NextResponse.json({ message: 'Invalid teacher' }, { status: 400 })
        }
        updateData.teacher = { connect: { id: body.teacherId } }
      }
    }

    const resultingTeacherId =
      body.teacherId === undefined
        ? existing.teacherId
        : body.teacherId === null || body.teacherId === ''
          ? null
          : String(body.teacherId)
    const resultingStatus = updateData.status ?? existing.status
    const needsClashCheck =
      resultingStatus !== LessonStatus.CANCELLED &&
      Boolean(resultingTeacherId) &&
      !body.forceAssign &&
      (body.teacherId !== undefined || existing.status === LessonStatus.CANCELLED)

    if (needsClashCheck && resultingTeacherId) {
      const dateYmd = formatUtcYmd(existing.date)
      const teacherLessons = await prisma.lesson.findMany({
        where: {
          teacherId: resultingTeacherId,
          date: { gte: utcDayStart(dateYmd)!, lte: utcDayEnd(dateYmd)! },
          status: { not: LessonStatus.CANCELLED },
          id: { not: id },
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

      const clashes = findLessonClashesForTeacher(
        {
          id: existing.id,
          date: dateYmd,
          startTime: existing.startTime,
          duration: existing.duration,
        },
        resultingTeacherId,
        teacherLessons.map((item) => ({
          id: item.id,
          bookingNumber: item.bookingNumber,
          teacherId: item.teacherId,
          date: formatUtcYmd(item.date),
          startTime: item.startTime,
          duration: item.duration,
          status: item.status,
          customer: `${item.firstName} ${item.lastName}`.trim(),
        })),
      )

      if (clashes.length > 0) {
        return NextResponse.json(
          {
            code: 'TEACHER_CLASH',
            message: 'Instructor has a conflicting lesson at this time',
            clashes,
          },
          { status: 409 },
        )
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

    const lesson = await prisma.lesson.update({
      where: { id },
      data: updateData,
      include: { teacher: true },
    })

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
        teacherName: lesson.teacher ? `${lesson.teacher.firstname} ${lesson.teacher.lastname}` : null,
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
    if (body.teacherId !== undefined || updateData.status !== undefined) {
      const sameDateLessons = await prisma.lesson.findMany({
        where: {
          teacherId: { not: null },
          status: { not: LessonStatus.CANCELLED },
          date: { gte: utcDayStart(dateYmd)!, lte: utcDayEnd(dateYmd)! },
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
      sameDateCandidates = sameDateLessons.map((item) => ({
        id: item.id,
        bookingNumber: item.bookingNumber,
        teacherId: item.teacherId,
        date: formatUtcYmd(item.date),
        startTime: item.startTime,
        duration: item.duration,
        status: item.status,
        customer: `${item.firstName} ${item.lastName}`.trim(),
      }))
    }

    return NextResponse.json({
      id: lesson.id,
      bookingNumber: lesson.bookingNumber,
      date: dateYmd,
      status: lesson.status,
      teacherId: lesson.teacherId,
      teacher: lesson.teacher ? { id: lesson.teacher.id, firstname: lesson.teacher.firstname, lastname: lesson.teacher.lastname } : null,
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
