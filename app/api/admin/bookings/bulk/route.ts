import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus, PaymentStatus } from '@/app/generated/prisma/enums'
import {
  lessonRecipientsFromJson,
  sendLessonBookingEmail,
  sendRentalBookingEmail,
  sendReviewRequestEmail,
} from '@/lib/booking-email'
import { formatUtcYmd } from '@/lib/date-range'
import { partitionNonClashingLessonIds } from '@/lib/lesson-clashes'
import {
  extractLessonTeacherIds,
  extractLessonTeachers,
  formatTeacherNames,
  LESSON_TEACHERS_INCLUDE,
} from '@/lib/lesson-teachers'

export const dynamic = 'force-dynamic'

const MAX_BULK_ITEMS = 100

type BulkItemInput = {
  id: string
  type?: 'booking' | 'lesson'
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    const action = body?.action as string | undefined
    const status = body?.status as string | undefined
    const rawItems = Array.isArray(body?.items) ? (body.items as BulkItemInput[]) : []

    const validItems = rawItems
      .filter((item) => item && typeof item.id === 'string' && item.id.trim() !== '')
      .slice(0, MAX_BULK_ITEMS)

    if (validItems.length === 0) {
      return NextResponse.json({ message: 'No items selected' }, { status: 400 })
    }

    const bookingIds = Array.from(
      new Set(validItems.filter((item) => item.type !== 'lesson').map((item) => item.id)),
    )
    const lessonIds = Array.from(
      new Set(validItems.filter((item) => item.type === 'lesson').map((item) => item.id)),
    )

    if (action === 'delete') {
      const [deletedBookings, deletedLessons] = await prisma.$transaction([
        bookingIds.length > 0
          ? prisma.booking.deleteMany({ where: { id: { in: bookingIds } } })
          : prisma.booking.deleteMany({ where: { id: { in: [] } } }),
        lessonIds.length > 0
          ? prisma.lesson.deleteMany({ where: { id: { in: lessonIds } } })
          : prisma.lesson.deleteMany({ where: { id: { in: [] } } }),
      ])

      return NextResponse.json({
        deletedCount: deletedBookings.count + deletedLessons.count,
      })
    }

    if (action === 'paymentStatus') {
      const paymentStatus = body?.paymentStatus as string | undefined
      if (!paymentStatus || !Object.values(PaymentStatus).includes(paymentStatus as PaymentStatus)) {
        return NextResponse.json({ message: 'Invalid payment status' }, { status: 400 })
      }
      let updatedCount = 0
      if (bookingIds.length > 0) {
        const res = await prisma.booking.updateMany({
          where: { id: { in: bookingIds } },
          data: { paymentStatus: paymentStatus as PaymentStatus },
        })
        updatedCount = res.count
      }
      return NextResponse.json({
        updatedCount,
        skippedCount: lessonIds.length,
        emailSentCount: 0,
        emailError: null,
      })
    }

    if (action === 'status') {
      if (!status || !Object.values(BookingStatus).includes(status as BookingStatus)) {
        return NextResponse.json({ message: 'Invalid status' }, { status: 400 })
      }

      const targetBookingStatus = status as BookingStatus
      const isLessonStatus = Object.values(LessonStatus).includes(status as LessonStatus)

      let updatedCount = 0
      let skippedCount = 0
      let emailSentCount = 0
      let emailError: string | null = null

      if (bookingIds.length > 0) {
        const shouldNotifyBookings =
          targetBookingStatus === BookingStatus.CONFIRMED ||
          targetBookingStatus === BookingStatus.CANCELLED
        const bookingsToNotify = shouldNotifyBookings
          ? await prisma.booking.findMany({
              where: {
                id: { in: bookingIds },
                status: { not: targetBookingStatus },
              },
              include: { products: { include: { product: true } } },
            })
          : []

        const bookingsForReview =
          targetBookingStatus === BookingStatus.RETURNED ||
          targetBookingStatus === BookingStatus.COMPLETED
            ? await prisma.booking.findMany({
                where: {
                  id: { in: bookingIds },
                  reviewEmailSentAt: null,
                  status: { notIn: [BookingStatus.RETURNED, BookingStatus.COMPLETED] },
                },
              })
            : []

        const updatedBookings = await prisma.booking.updateMany({
          where: { id: { in: bookingIds } },
          data: { status: targetBookingStatus },
        })
        updatedCount += updatedBookings.count

        if (bookingsToNotify.length > 0) {
          const emailResults = await Promise.allSettled(
            bookingsToNotify.map((booking) =>
              sendRentalBookingEmail({
                locale: booking.locale,
                to: booking.email,
                firstName: booking.firstName,
                lastName: booking.lastName,
                phoneNumber: booking.phoneNumber,
                personalId: booking.personalId,
                participants: booking.participants,
                bookingId: booking.bookingNumber || booking.id,
                status: targetBookingStatus,
                startDate: booking.startDate,
                endDate: booking.endDate,
                startTime: booking.startTime,
                duration: booking.duration,
                numberOfPeople: booking.numberOfPeople,
                totalPrice: booking.totalPrice,
                products: booking.products.map((bp) => ({
                  ...bp.product,
                  quantity: bp.quantity,
                  details: bp.details,
                })),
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

        if (bookingsForReview.length > 0) {
          const sentIds: string[] = []
          await Promise.allSettled(
            bookingsForReview.map(async (b) => {
              const sent = await sendReviewRequestEmail({
                locale: b.locale,
                to: b.email,
                firstName: b.firstName,
                lastName: b.lastName,
                bookingId: b.bookingNumber || b.id,
                kind: 'booking',
              })
              if (sent) sentIds.push(b.id)
            }),
          )
          if (sentIds.length > 0) {
            await prisma.booking.updateMany({
              where: { id: { in: sentIds } },
              data: { reviewEmailSentAt: new Date() },
            })
          }
        }
      }

      if (lessonIds.length > 0) {
        if (isLessonStatus) {
          const targetLessonStatus = status as LessonStatus
          let targetLessonIds = lessonIds

          if (targetLessonStatus !== LessonStatus.CANCELLED) {
            const targetLessons = await prisma.lesson.findMany({
              where: { id: { in: lessonIds } },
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
                      id: { notIn: lessonIds },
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
            targetLessonIds = partitioned.allowedIds
            skippedCount += partitioned.skippedIds.length
          }

          if (targetLessonIds.length > 0) {
            const shouldNotifyLessons =
              targetLessonStatus === LessonStatus.CONFIRMED ||
              targetLessonStatus === LessonStatus.CANCELLED
            const lessonsToNotify = shouldNotifyLessons
              ? await prisma.lesson.findMany({
                  where: {
                    id: { in: targetLessonIds },
                    status: { not: targetLessonStatus },
                  },
                  include: LESSON_TEACHERS_INCLUDE,
                })
              : []

            const lessonsForReview =
              targetLessonStatus === LessonStatus.COMPLETED
                ? await prisma.lesson.findMany({
                    where: {
                      id: { in: targetLessonIds },
                      reviewEmailSentAt: null,
                      status: { not: LessonStatus.COMPLETED },
                    },
                  })
                : []

            const updatedLessons = await prisma.lesson.updateMany({
              where: { id: { in: targetLessonIds } },
              data: { status: targetLessonStatus },
            })
            updatedCount += updatedLessons.count

            if (lessonsToNotify.length > 0) {
              const lessonEmailResults = await Promise.allSettled(
                lessonsToNotify.map((lesson) =>
                  sendLessonBookingEmail({
                    locale: lesson.locale,
                    bookingId: lesson.bookingNumber || lesson.id,
                    status: targetLessonStatus,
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
              for (const res of lessonEmailResults) {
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
          }
        } else {
          skippedCount += lessonIds.length
        }
      }

      return NextResponse.json({ updatedCount, skippedCount, emailSentCount, emailError })
    }

    return NextResponse.json({ message: 'Invalid bulk action' }, { status: 400 })
  } catch (error) {
    console.error('Failed to process bulk booking action', error)
    return NextResponse.json({ message: 'Failed to process bulk booking action' }, { status: 500 })
  }
}
