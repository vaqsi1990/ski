import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { AgreementStatus } from '@/app/generated/prisma/enums'
import { Prisma } from '@/app/generated/prisma/client'
import { isUuid } from '@/lib/direct-visitors'
import {
  buildBookingAgreementSnapshot,
  generateAgreementToken,
  normalizeAgreementLocale,
  toRentalAgreementDto,
} from '@/lib/rental-agreement'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ message: 'Invalid booking ID' }, { status: 400 })
    }

    const booking = await prisma.booking.findUnique({
      where: { id },
      select: { id: true, agreement: true },
    })
    if (!booking) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    return NextResponse.json({
      agreement: booking.agreement ? toRentalAgreementDto(booking.agreement) : null,
    })
  } catch (error) {
    console.error('Failed to load booking agreement', error)
    return NextResponse.json({ message: 'Failed to load booking agreement' }, { status: 500 })
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ message: 'Invalid booking ID' }, { status: 400 })
    }

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        products: { include: { product: true } },
        agreement: true,
      },
    })
    if (!booking) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const regenerate = body?.regenerate === true
    const requestedLocale =
      body?.locale !== undefined
        ? normalizeAgreementLocale(body.locale)
        : normalizeAgreementLocale(booking.agreement?.locale ?? booking.locale)

    const existing = booking.agreement
    if (existing?.status === AgreementStatus.SIGNED && !regenerate) {
      return NextResponse.json({ agreement: toRentalAgreementDto(existing) })
    }

    const snapshot = buildBookingAgreementSnapshot(booking)

    if (existing) {
      const updated = await prisma.rentalAgreement.update({
        where: { id: existing.id },
        data: {
          ...(regenerate ? { token: generateAgreementToken() } : {}),
          status: AgreementStatus.PENDING,
          locale: requestedLocale,
          contractVersion: 'v1',
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          termsText: null,
          signerName: null,
          signerPersonalId: null,
          signatureDataUrl: null,
          signedAt: null,
          signerIp: null,
          signerUserAgent: null,
        },
      })
      return NextResponse.json({ agreement: toRentalAgreementDto(updated) })
    }

    const created = await prisma.rentalAgreement.create({
      data: {
        token: generateAgreementToken(),
        bookingId: booking.id,
        status: AgreementStatus.PENDING,
        locale: requestedLocale,
        contractVersion: 'v1',
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
      },
    })

    return NextResponse.json(
      { agreement: toRentalAgreementDto(created) },
      { status: 201 },
    )
  } catch (error) {
    console.error('Failed to generate booking agreement', error)
    return NextResponse.json({ message: 'Failed to generate booking agreement' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ message: 'Invalid booking ID' }, { status: 400 })
    }

    await prisma.rentalAgreement.deleteMany({
      where: { bookingId: id },
    })

    return NextResponse.json({ deleted: true })
  } catch (error) {
    console.error('Failed to delete booking agreement', error)
    return NextResponse.json({ message: 'Failed to delete booking agreement' }, { status: 500 })
  }
}
