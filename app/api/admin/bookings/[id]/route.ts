import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { BookingStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import { sendRentalBookingEmail, sendReviewRequestEmail } from '@/lib/booking-email'
import { businessDayStart, isYmd } from '@/lib/date-range'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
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
      },
    })

    if (!booking) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    const equipmentList = booking.products
      .map(
        (bp) =>
          `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${bp.product.size ? ` (${bp.product.size})` : ''}`,
      )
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
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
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
  try {
    const { id } = await params
    const body = await request.json()

    const updateData: Prisma.BookingUpdateInput = {}

    if (body.status && Object.values(BookingStatus).includes(body.status)) {
      updateData.status = body.status as BookingStatus
    }
    if (body.firstName) updateData.firstName = body.firstName
    if (body.lastName) updateData.lastName = body.lastName
    if (body.email) updateData.email = body.email
    if (body.phoneNumber) updateData.phoneNumber = body.phoneNumber
    if (body.personalId !== undefined) updateData.personalId = body.personalId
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
    if (body.startDate) {
      updateData.startDate =
        typeof body.startDate === 'string' && isYmd(body.startDate)
          ? businessDayStart(body.startDate)!
          : new Date(body.startDate)
    }
    if (body.endDate) {
      updateData.endDate =
        typeof body.endDate === 'string' && isYmd(body.endDate)
          ? businessDayStart(body.endDate)!
          : new Date(body.endDate)
    }
    if (body.totalPrice !== undefined) updateData.totalPrice = parseFloat(body.totalPrice)
    if (Array.isArray(body.productIds) && body.productIds.length > 0) {
      updateData.products = {
        deleteMany: {},
        create: body.productIds.map((productId: string) => ({ productId })),
      }
    }

    const existing = await prisma.booking.findUnique({
      where: { id },
      select: { status: true, reviewEmailSentAt: true },
    })

    if (!existing) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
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
      },
    })

    const equipmentList = booking.products
      .map(
        (bp) =>
          `${bp.quantity > 1 ? `${bp.quantity}× ` : ''}${bp.product.type.replace(/_/g, ' ')}${bp.product.size ? ` (${bp.product.size})` : ''}`,
      )
      .join(', ')

    let emailSent: boolean | null = null
    let emailError: string | null = null
    const shouldSendEmail =
      body.resendEmail === true ||
      (existing.status !== BookingStatus.CONFIRMED && booking.status === BookingStatus.CONFIRMED)

    if (shouldSendEmail) {
      const emailStatus =
        body.resendEmail === true && booking.status === BookingStatus.PENDING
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
        products: booking.products.map((bp) => ({ ...bp.product, quantity: bp.quantity })),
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
      startDate: booking.startDate,
      endDate: booking.endDate,
      status: booking.status,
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

