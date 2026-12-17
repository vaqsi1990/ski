import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import * as XLSX from 'xlsx'
import { DirectVisitorStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import {
  getTodayTbilisiYmd,
  normalizeYmdRange,
  tokenizeSearch,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import {
  formatDirectVisitor,
  formatDirectVisitorItemsSummary,
  matchesDirectVisitorTokens,
} from '@/lib/direct-visitors'

export const dynamic = 'force-dynamic'

function sanitizeCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return value
  const str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`
  }
  return str
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const statusParam = searchParams.get('status')
    const searchTokens = tokenizeSearch(searchParams.get('search'))
    const { from: dateFrom, to: dateTo } = normalizeYmdRange(
      searchParams.get('dateFrom'),
      searchParams.get('dateTo'),
    )

    const where: Prisma.DirectVisitorWhereInput = {}
    if (
      statusParam &&
      statusParam !== 'all' &&
      Object.values(DirectVisitorStatus).includes(statusParam as DirectVisitorStatus)
    ) {
      where.status = statusParam as DirectVisitorStatus
    }
    if (dateFrom || dateTo) {
      where.visitDate = {
        ...(dateFrom ? { gte: utcDayStart(dateFrom)! } : {}),
        ...(dateTo ? { lte: utcDayEnd(dateTo)! } : {}),
      }
    }

    const rows = await prisma.directVisitor.findMany({
      where,
      orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    })

    const filtered =
      searchTokens.length > 0
        ? rows.filter((row) => matchesDirectVisitorTokens(row, searchTokens))
        : rows

    const exportRows = filtered.map((row) => {
      const dto = formatDirectVisitor(row)
      const allGuests =
        dto.participants.length > 1
          ? dto.participants
              .map((p) => {
                const details = [p.phoneNumber, p.personalId].filter(Boolean).join(', ')
                return details ? `${p.customerName} (${details})` : p.customerName
              })
              .join('; ')
          : ''
      const hasPerPersonItems =
        dto.participants.length > 1 &&
        dto.participants.some((p, idx) => idx > 0 && (p.items?.length ?? 0) > 0)
      const itemsText = hasPerPersonItems
        ? dto.participants
            .filter((p) => (p.items?.length ?? 0) > 0)
            .map((p) => `${p.customerName}: ${formatDirectVisitorItemsSummary(p.items ?? [])}`)
            .join('; ')
        : dto.itemsSummary
      return {
        'Date From': dto.visitDate,
        'Date To': dto.endDate,
        'Customer Name': sanitizeCell(dto.customerName),
        Phone: sanitizeCell(dto.phoneNumber),
        'Personal ID': sanitizeCell(dto.personalId),
        'All Guests': sanitizeCell(allGuests),
        People: dto.numberOfPeople,
        Days: dto.days,
        Items: sanitizeCell(itemsText),
        'Total Price (GEL)': dto.totalPrice,
        Status: dto.status,
        Notes: sanitizeCell(dto.notes ?? ''),
      }
    })

    const worksheet = XLSX.utils.json_to_sheet(exportRows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Direct Visitors')

    const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
    const filename = `direct_visitors_${getTodayTbilisiYmd()}.xlsx`

    return new NextResponse(excelBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (error) {
    console.error('Failed to export direct visitors', error)
    return NextResponse.json({ message: 'Failed to export direct visitors' }, { status: 500 })
  }
}
