import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, PaymentStatus } from '@/app/generated/prisma/enums'
import { Prisma } from '@/app/generated/prisma/client'
import { sendRentalBookingEmail, sendReviewRequestEmail } from '@/lib/booking-email'
import { businessDayStart, isYmd } from '@/lib/date-range'
import {
  formatAdminBookingProducts,
  formatItemSpecsSummary,
  sanitizeOptionalProductDetails,
} from '@/lib/item-specs'
import { summarizeAgreement } from '@/lib/rental-agreement'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        products: {
          include: {
            product: true,
          },
        },
        agreement: {
          select: {
            id: true,
            status: true,
            token: true,
            signedAt: true,
            signerName: true,
          },
        },
      },
    })

    if (!booking) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    const equipmentList = booking.products
      .map((bp) => {
        const specs = formatItemSpecsSummary(bp.details)
        const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
        return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
      })
      .join(', ')

    return NextResponse.json({
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      customer: `${booking.firstName} ${booking.lastName}`,
      firstName: booking.firstName,
      lastName: booking.lastName,
      email: booking.email,
      phoneNumber: booking.phoneNumber,
      personalId: booking.personalId,
      participants: booking.participants ?? null,
      numberOfPeople: booking.numberOfPeople,
      startTime: booking.startTime,
      duration: booking.duration,
      equipment: equipmentList || '—',
      productIds: booking.products.map((bp) => bp.productId),
      bookingProducts: formatAdminBookingProducts(booking.products),
      agreement: summarizeAgreement(booking.agreement),
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      totalPrice: booking.totalPrice,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    })
  } catch (error) {
    console.error('Failed to load booking', error)
    return NextResponse.json({ message: 'Failed to load booking' }, { status: 500 })
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    const body = await request.json()

    const existing = await prisma.booking.findUnique({
      where: { id },
      include: {
        products: {
          select: { productId: true, quantity: true, details: true },
        },
      },
    })

    if (!existing) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    const updateData: Prisma.BookingUpdateInput = {}

    if (body.status && Object.values(BookingStatus).includes(body.status)) {
      updateData.status = body.status as BookingStatus
    }
    if (body.paymentStatus && Object.values(PaymentStatus).includes(body.paymentStatus)) {
      updateData.paymentStatus = body.paymentStatus as PaymentStatus
    }
    if (body.firstName) updateData.firstName = body.firstName
    if (body.lastName) updateData.lastName = body.lastName
    if (body.email) updateData.email = body.email
    if (body.phoneNumber) updateData.phoneNumber = body.phoneNumber
    if (body.personalId !== undefined) updateData.personalId = body.personalId
    if (Array.isArray(body.participants)) {
      const sanitizedParticipants = body.participants
        .filter((entry: unknown): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .map((person: Record<string, unknown>) => ({
          firstName: typeof person.firstName === 'string' ? person.firstName.trim() : '',
          lastName: typeof person.lastName === 'string' ? person.lastName.trim() : '',
          email: typeof person.email === 'string' ? person.email.trim() : '',
          phoneNumber: typeof person.phoneNumber === 'string' ? person.phoneNumber.trim() : '',
          personalId: typeof person.personalId === 'string' ? person.personalId.trim() : '',
        }))
        .filter((p: { firstName: string; lastName: string; email: string }) => p.firstName || p.lastName || p.email)

      if (sanitizedParticipants.length > 0) {
        updateData.participants = sanitizedParticipants as Prisma.InputJsonValue
        if (!body.firstName && sanitizedParticipants[0].firstName) {
          updateData.firstName = sanitizedParticipants[0].firstName
        }
        if (!body.lastName && sanitizedParticipants[0].lastName) {
          updateData.lastName = sanitizedParticipants[0].lastName
        }
        if (!body.email && sanitizedParticipants[0].email) {
          updateData.email = sanitizedParticipants[0].email
        }
        if (!body.phoneNumber && sanitizedParticipants[0].phoneNumber) {
          updateData.phoneNumber = sanitizedParticipants[0].phoneNumber
        }
        if (body.personalId === undefined && sanitizedParticipants[0].personalId) {
          updateData.personalId = sanitizedParticipants[0].personalId
        }
      }
    }
    if (body.numberOfPeople !== undefined) {
      updateData.numberOfPeople = body.numberOfPeople ? String(body.numberOfPeople) : null
    }
    if (body.startTime !== undefined) {
      updateData.startTime = body.startTime ? String(body.startTime) : null
    }
    if (body.duration !== undefined) {
      updateData.duration =
        body.duration !== null && body.duration !== '' ? parseInt(String(body.duration), 10) || null : null
    }
    let nextStartDate = existing.startDate
    let nextEndDate = existing.endDate
    if (body.startDate) {
      const parsedStart =
        typeof body.startDate === 'string' && isYmd(body.startDate)
          ? businessDayStart(body.startDate)!
          : new Date(body.startDate)
      if (Number.isNaN(parsedStart.getTime())) {
        return NextResponse.json({ message: 'Invalid startDate' }, { status: 400 })
      }
      nextStartDate = parsedStart
      updateData.startDate = parsedStart
    }
    if (body.endDate) {
      const parsedEnd =
        typeof body.endDate === 'string' && isYmd(body.endDate)
          ? businessDayStart(body.endDate)!
          : new Date(body.endDate)
      if (Number.isNaN(parsedEnd.getTime())) {
        return NextResponse.json({ message: 'Invalid endDate' }, { status: 400 })
      }
      nextEndDate = parsedEnd
      updateData.endDate = parsedEnd
    }
    if (nextEndDate < nextStartDate) {
      return NextResponse.json({ message: 'End date must be on or after start date' }, { status: 400 })
    }
    if (body.totalPrice !== undefined) {
      const parsedPrice = Number(body.totalPrice)
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return NextResponse.json({ message: 'Total price must be a non-negative number' }, { status: 400 })
      }
      updateData.totalPrice = parsedPrice
    }
    const existingLines = new Map(existing.products.map((bp) => [bp.productId, bp]))
    const currentIds = Array.from(existingLines.keys())
    let targetIds = currentIds
    let removedIds: string[] = []
    let addedIds: string[] = []

    if (Array.isArray(body.productIds) && body.productIds.length > 0) {
      const rawIds: unknown[] = body.productIds
      const dedupedIds: string[] = Array.from(
        new Set(rawIds.filter((pid): pid is string => typeof pid === 'string' && pid.trim() !== '')),
      )
      if (dedupedIds.length > 0) {
        targetIds = dedupedIds
        removedIds = currentIds.filter((pid) => !dedupedIds.includes(pid))
        addedIds = dedupedIds.filter((pid) => !existingLines.has(pid))
      }
    }

    const detailsByProductId = new Map<string, Prisma.InputJsonValue | typeof Prisma.JsonNull>()
    if (Array.isArray(body.productDetails) && body.productDetails.length > 0) {
      const productsMeta = await prisma.product.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, type: true },
      })
      const typeById = new Map(productsMeta.map((p) => [p.id, p.type]))
      for (const entry of body.productDetails as unknown[]) {
        if (!entry || typeof entry !== 'object') continue
        const rec = entry as Record<string, unknown>
        const pid = typeof rec.productId === 'string' ? rec.productId.trim() : ''
        if (!pid || !typeById.has(pid)) continue
        const check = sanitizeOptionalProductDetails(rec.details, typeById.get(pid)!)
        if (!check.valid) {
          return NextResponse.json({ message: check.error }, { status: 400 })
        }
        detailsByProductId.set(
          pid,
          check.details.length > 0
            ? (check.details as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        )
      }
    }

    const retainedDetailUpdates = targetIds
      .filter((pid) => existingLines.has(pid) && detailsByProductId.has(pid))
      .map((pid) => ({
        where: { productId: pid },
        data: { details: detailsByProductId.get(pid)! },
      }))

    if (removedIds.length > 0 || addedIds.length > 0 || retainedDetailUpdates.length > 0) {
      updateData.products = {
        ...(removedIds.length > 0 ? { deleteMany: { productId: { in: removedIds } } } : {}),
        ...(addedIds.length > 0
          ? {
              create: addedIds.map((productId) => ({
                productId,
                ...(detailsByProductId.has(productId)
                  ? { details: detailsByProductId.get(productId) }
                  : {}),
              })),
            }
          : {}),
        ...(retainedDetailUpdates.length > 0 ? { updateMany: retainedDetailUpdates } : {}),
      }
    }

    const booking = await prisma.booking.update({
      where: { id },
      data: updateData,
      include: {
        products: {
          include: {
            product: true,
          },
        },
        agreement: {
          select: {
            id: true,
            status: true,
            token: true,
            signedAt: true,
            signerName: true,
          },
        },
      },
    })

    const equipmentList = booking.products
      .map((bp) => {
        const specs = formatItemSpecsSummary(bp.details)
        const priceNote = bp.unitPrice != null ? ` (${bp.unitPrice} ₾)` : ''
        return `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${priceNote}${!specs && bp.product.size ? ` (${bp.product.size})` : ''}${specs ? ` [${specs}]` : ''}`
      })
      .join(', ')

    if (body.resendEmail === true) {
      const allowedResendStatuses: BookingStatus[] = [
        BookingStatus.PENDING,
        BookingStatus.CONFIRMED,
        BookingStatus.CANCELLED,
      ]
      if (!allowedResendStatuses.includes(booking.status)) {
        return NextResponse.json(
          { message: 'Resend email is only available for Pending, Confirmed, or Cancelled bookings' },
          { status: 400 },
        )
      }
    }

    let emailSent: boolean | null = null
    let emailError: string | null = null
    const transitionedToConfirmed =
      existing.status !== BookingStatus.CONFIRMED && booking.status === BookingStatus.CONFIRMED
    const transitionedToCancelled =
      existing.status !== BookingStatus.CANCELLED && booking.status === BookingStatus.CANCELLED
    const shouldSendEmail =
      body.resendEmail === true || transitionedToConfirmed || transitionedToCancelled

    if (shouldSendEmail) {
      const emailStatus =
        booking.status === BookingStatus.CANCELLED
          ? BookingStatus.CANCELLED
          : booking.status === BookingStatus.PENDING
            ? BookingStatus.PENDING
            : BookingStatus.CONFIRMED
      const emailResult = await sendRentalBookingEmail({
        locale: booking.locale,
        to: booking.email,
        firstName: booking.firstName,
        lastName: booking.lastName,
        phoneNumber: booking.phoneNumber,
        personalId: booking.personalId,
        participants: booking.participants,
        bookingId: booking.bookingNumber || booking.id,
        status: emailStatus,
        startDate: booking.startDate,
        endDate: booking.endDate,
        startTime: booking.startTime,
        duration: booking.duration,
        numberOfPeople: booking.numberOfPeople,
        totalPrice: booking.totalPrice,
        products: booking.products.map((bp) => ({
          ...bp.product,
          quantity: bp.quantity,
          unitPrice: bp.unitPrice,
          details: bp.details,
        })),
      })
      emailSent = emailResult.sent
      emailError = emailResult.error
    }

    const finishedStatuses: BookingStatus[] = [BookingStatus.RETURNED, BookingStatus.COMPLETED]
    if (
      !existing.reviewEmailSentAt &&
      !finishedStatuses.includes(existing.status) &&
      finishedStatuses.includes(booking.status)
    ) {
      const sentReview = await sendReviewRequestEmail({
        locale: booking.locale,
        to: booking.email,
        firstName: booking.firstName,
        lastName: booking.lastName,
        bookingId: booking.bookingNumber || booking.id,
        kind: 'booking',
      })
      if (sentReview) {
        await prisma.booking.update({
          where: { id: booking.id },
          data: { reviewEmailSentAt: new Date() },
        })
      }
    }

    return NextResponse.json({
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      customer: `${booking.firstName} ${booking.lastName}`,
      firstName: booking.firstName,
      lastName: booking.lastName,
      email: booking.email,
      phoneNumber: booking.phoneNumber,
      personalId: booking.personalId,
      participants: booking.participants ?? null,
      numberOfPeople: booking.numberOfPeople,
      startTime: booking.startTime,
      duration: booking.duration,
      equipment: equipmentList || '—',
      productIds: booking.products.map((bp) => bp.productId),
      bookingProducts: formatAdminBookingProducts(booking.products),
      agreement: summarizeAgreement(booking.agreement),
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      totalPrice: booking.totalPrice,
      emailSent,
      emailError,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    })
  } catch (error) {
    console.error('Failed to update booking', error)
    return NextResponse.json({ message: 'Failed to update booking' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    await prisma.booking.delete({
      where: { id },
    })

    return NextResponse.json({ message: 'Booking deleted successfully' })
  } catch (error) {
    console.error('Failed to delete booking', error)
    return NextResponse.json({ message: 'Failed to delete booking' }, { status: 500 })
  }
}

