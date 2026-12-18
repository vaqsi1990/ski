import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { AgreementStatus } from '@/app/generated/prisma/enums'
import { isUuid } from '@/lib/direct-visitors'
import { normalizeAgreementLocale, toRentalAgreementDto } from '@/lib/rental-agreement'
import { buildAgreementPdfFilename, generateAgreementPdf } from '@/lib/agreement-pdf'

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
    if (!visitor || !visitor.agreement) {
      return NextResponse.json({ message: 'Rental agreement not found' }, { status: 404 })
    }

    const { searchParams } = new URL(request.url)
    const localeParam = searchParams.get('locale')
    const overrideLocale =
      visitor.agreement.status === AgreementStatus.PENDING && localeParam
        ? normalizeAgreementLocale(localeParam)
        : undefined

    const dto = toRentalAgreementDto(visitor.agreement)
    const pdfBytes = await generateAgreementPdf(dto, overrideLocale)
    const filename = buildAgreementPdfFilename(dto)

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('Failed to generate direct visitor agreement PDF', error)
    return NextResponse.json({ message: 'Failed to generate agreement PDF' }, { status: 500 })
  }
}
