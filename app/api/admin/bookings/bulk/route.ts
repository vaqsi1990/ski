import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import {
  lessonRecipientsFromJson,
  sendLessonBookingEmail,
  sendRentalBookingEmail,
  sendReviewRequestEmail,
} from '@/lib/booking-email'

export const dynamic = 'force-dynamic'

const MAX_BULK_ITEMS = 100

type BulkItemInput = {
  id: string
  type?: 'booking' | 'lesson'
}

export async function POST(request: Request) {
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
          const shouldNotifyLessons =
            targetLessonStatus === LessonStatus.CONFIRMED ||
            targetLessonStatus === LessonStatus.CANCELLED
          const lessonsToNotify = shouldNotifyLessons
            ? await prisma.lesson.findMany({
                where: {
                  id: { in: lessonIds },
                  status: { not: targetLessonStatus },
                },
                include: { teacher: true },
              })
            : []

          const lessonsForReview =
            targetLessonStatus === LessonStatus.COMPLETED
              ? await prisma.lesson.findMany({
                  where: {
                    id: { in: lessonIds },
                    reviewEmailSentAt: null,
                    status: { not: LessonStatus.COMPLETED },
                  },
                })
              : []

          const updatedLessons = await prisma.lesson.updateMany({
            where: { id: { in: lessonIds } },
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
                  teacherName: lesson.teacher
                    ? `${lesson.teacher.firstname} ${lesson.teacher.lastname}`
                    : null,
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
        } else {
          skippedCount = lessonIds.length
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
