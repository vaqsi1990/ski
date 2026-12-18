import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { AgreementStatus } from '@/app/generated/prisma/enums'
import { Prisma } from '@/app/generated/prisma/client'
import { isUuid } from '@/lib/direct-visitors'
import {
  buildDirectVisitorAgreementSnapshot,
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
      return NextResponse.json({ message: 'Invalid direct visitor ID' }, { status: 400 })
    }

    const visitor = await prisma.directVisitor.findUnique({
      where: { id },
      select: { id: true, agreement: true },
    })
    if (!visitor) {
      return NextResponse.json({ message: 'Direct visitor not found' }, { status: 404 })
    }

    return NextResponse.json({
      agreement: visitor.agreement ? toRentalAgreementDto(visitor.agreement) : null,
    })
  } catch (error) {
    console.error('Failed to load direct visitor agreement', error)
    return NextResponse.json(
      { message: 'Failed to load direct visitor agreement' },
      { status: 500 },
    )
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
      return NextResponse.json({ message: 'Invalid direct visitor ID' }, { status: 400 })
    }

    const visitor = await prisma.directVisitor.findUnique({
      where: { id },
      include: { agreement: true },
    })
    if (!visitor) {
      return NextResponse.json({ message: 'Direct visitor not found' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const regenerate = body?.regenerate === true
    const requestedLocale =
      body?.locale !== undefined
        ? normalizeAgreementLocale(body.locale)
        : normalizeAgreementLocale(visitor.agreement?.locale ?? 'en')

    const existing = visitor.agreement
    if (existing?.status === AgreementStatus.SIGNED && !regenerate) {
      return NextResponse.json({ agreement: toRentalAgreementDto(existing) })
    }

    const snapshot = buildDirectVisitorAgreementSnapshot(visitor)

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
        directVisitorId: visitor.id,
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
    console.error('Failed to generate direct visitor agreement', error)
    return NextResponse.json(
      { message: 'Failed to generate direct visitor agreement' },
      { status: 500 },
    )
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
      return NextResponse.json({ message: 'Invalid direct visitor ID' }, { status: 400 })
    }

    await prisma.rentalAgreement.deleteMany({
      where: { directVisitorId: id },
    })

    return NextResponse.json({ deleted: true })
  } catch (error) {
    console.error('Failed to delete direct visitor agreement', error)
    return NextResponse.json(
      { message: 'Failed to delete direct visitor agreement' },
      { status: 500 },
    )
  }
}
