import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { AgreementStatus } from '@/app/generated/prisma/enums'
import { checkRateLimit, extractClientIp } from '@/lib/rate-limit'
import {
  getAgreementTerms,
  normalizeAgreementLocale,
  toPublicRentalAgreementDto,
  validateSignatureDataUrl,
} from '@/lib/rental-agreement'

export const dynamic = 'force-dynamic'

const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params
    if (!TOKEN_RE.test(token)) {
      return NextResponse.json({ message: 'Invalid agreement link' }, { status: 400 })
    }

    const record = await prisma.rentalAgreement.findUnique({
      where: { token },
    })
    if (!record) {
      return NextResponse.json({ message: 'Agreement not found' }, { status: 404 })
    }

    return NextResponse.json({
      agreement: toPublicRentalAgreementDto(record),
    })
  } catch (error) {
    console.error('Failed to load agreement', error)
    return NextResponse.json({ message: 'Failed to load agreement' }, { status: 500 })
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const rate = checkRateLimit(request, 'agreement-sign', 20, 10 * 60 * 1000)
  if (!rate.allowed) {
    return NextResponse.json(
      { message: 'Too many requests. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    )
  }

  try {
    const { token } = await params
    if (!TOKEN_RE.test(token)) {
      return NextResponse.json({ message: 'Invalid agreement link' }, { status: 400 })
    }

    const existing = await prisma.rentalAgreement.findUnique({
      where: { token },
    })
    if (!existing) {
      return NextResponse.json({ message: 'Agreement not found' }, { status: 404 })
    }

    if (existing.status === AgreementStatus.SIGNED) {
      return NextResponse.json(
        {
          message: 'Agreement is already signed',
          agreement: toPublicRentalAgreementDto(existing),
        },
        { status: 409 },
      )
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 })
    }

    const acceptedTerms = body.acceptedTerms === true
    if (!acceptedTerms) {
      return NextResponse.json(
        { message: 'You must accept the rental terms before signing' },
        { status: 400 },
      )
    }

    const rawSignerName = typeof body.signerName === 'string' ? body.signerName.trim() : ''
    if (!rawSignerName || rawSignerName.length > 120) {
      return NextResponse.json(
        { message: 'Signer full name is required (1-120 characters)' },
        { status: 400 },
      )
    }

    const rawPersonalId =
      typeof body.signerPersonalId === 'string' ? body.signerPersonalId.trim().slice(0, 80) : ''

    const signatureDataUrl = validateSignatureDataUrl(body.signatureDataUrl)
    if (!signatureDataUrl) {
      return NextResponse.json(
        { message: 'A valid drawn signature is required' },
        { status: 400 },
      )
    }

    const locale =
      body.locale !== undefined
        ? normalizeAgreementLocale(body.locale)
        : normalizeAgreementLocale(existing.locale)
    const termsText = getAgreementTerms(locale).plainText

    const signerIp = extractClientIp(request)
    const rawUa = request.headers.get('user-agent') || ''
    const signerUserAgent = rawUa ? rawUa.slice(0, 300) : null

    const updateResult = await prisma.rentalAgreement.updateMany({
      where: { id: existing.id, status: AgreementStatus.PENDING },
      data: {
        status: AgreementStatus.SIGNED,
        locale,
        termsText,
        signerName: rawSignerName,
        signerPersonalId: rawPersonalId || null,
        signatureDataUrl,
        signedAt: new Date(),
        signerIp,
        signerUserAgent,
      },
    })

    if (updateResult.count === 0) {
      const latest = await prisma.rentalAgreement.findUnique({
        where: { id: existing.id },
      })
      return NextResponse.json(
        {
          message: 'Agreement is already signed',
          ...(latest ? { agreement: toPublicRentalAgreementDto(latest) } : {}),
        },
        { status: 409 },
      )
    }

    const updated = await prisma.rentalAgreement.findUnique({
      where: { id: existing.id },
    })
    if (!updated) {
      return NextResponse.json({ message: 'Agreement not found' }, { status: 404 })
    }

    return NextResponse.json({
      agreement: toPublicRentalAgreementDto(updated),
    })
  } catch (error) {
    console.error('Failed to submit agreement signature', error)
    return NextResponse.json({ message: 'Failed to submit signature' }, { status: 500 })
  }
}
