import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { DirectVisitorStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import {
  addDaysYmd,
  getTodayTbilisiYmd,
  inclusiveDaysYmd,
  isYmd,
  normalizeYmdRange,
  tokenizeSearch,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import {
  calculateDirectVisitorTotal,
  flattenParticipantItems,
  formatDirectVisitor,
  matchesDirectVisitorTokens,
  sanitizeDirectVisitorItems,
  sanitizeDirectVisitorParticipants,
  type DirectVisitorItem,
  type DirectVisitorParticipant,
} from '@/lib/direct-visitors'

export const dynamic = 'force-dynamic'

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

    const rawPage = Number(searchParams.get('page') || '1')
    const rawLimit = Number(searchParams.get('limit') || '20')
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 20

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

    const todayYmd = getTodayTbilisiYmd()
    const todayStart = utcDayStart(todayYmd)!
    const todayEnd = utcDayEnd(todayYmd)!

    const orderBy: Prisma.DirectVisitorOrderByWithRelationInput[] = [
      { visitDate: 'desc' },
      { createdAt: 'desc' },
      { id: 'desc' },
    ]

    const [activeCount, todayPeopleAgg] = await Promise.all([
      prisma.directVisitor.count({ where: { status: DirectVisitorStatus.ACTIVE } }),
      prisma.directVisitor.aggregate({
        _sum: { numberOfPeople: true },
        where: { visitDate: { gte: todayStart, lte: todayEnd } },
      }),
    ])
    const todayPeople = todayPeopleAgg._sum.numberOfPeople ?? 0

    if (searchTokens.length > 0) {
      const candidates = await prisma.directVisitor.findMany({
        where,
        orderBy,
        include: {
          photos: { select: { phase: true } },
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
      const matched = candidates.filter((row) => matchesDirectVisitorTokens(row, searchTokens))
      const total = matched.length
      const totalPages = Math.max(1, Math.ceil(total / limit))
      const safePage = Math.min(page, totalPages)
      const skip = (safePage - 1) * limit
      const pageRows = matched.slice(skip, skip + limit)

      const totalPeople = matched.reduce((sum, r) => sum + r.numberOfPeople, 0)
      const totalRevenue =
        Math.round(matched.reduce((sum, r) => sum + r.totalPrice, 0) * 100) / 100

      return NextResponse.json({
        visitors: pageRows.map(formatDirectVisitor),
        summary: {
          totalCount: total,
          totalPeople,
          totalRevenue,
          activeCount,
          todayPeople,
        },
        pagination: {
          total,
          page: safePage,
          limit,
          totalPages,
        },
      })
    }

    const summaryAgg = await prisma.directVisitor.aggregate({
      _count: { _all: true },
      _sum: { numberOfPeople: true, totalPrice: true },
      where,
    })

    const total = summaryAgg._count._all
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const safePage = Math.min(page, totalPages)
    const skip = (safePage - 1) * limit

    const rows =
      total > 0
        ? await prisma.directVisitor.findMany({
            where,
            orderBy,
            skip,
            take: limit,
            include: {
              photos: { select: { phase: true } },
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
        : []

    return NextResponse.json({
      visitors: rows.map(formatDirectVisitor),
      summary: {
        totalCount: total,
        totalPeople: summaryAgg._sum.numberOfPeople ?? 0,
        totalRevenue: Math.round((summaryAgg._sum.totalPrice ?? 0) * 100) / 100,
        activeCount,
        todayPeople,
      },
      pagination: {
        total,
        page: safePage,
        limit,
        totalPages,
      },
    })
  } catch (error) {
    console.error('Failed to load direct visitors', error)
    return NextResponse.json({ message: 'Failed to load direct visitors' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = await request.json()
    let participants: DirectVisitorParticipant[]
    if (body.participants !== undefined) {
      participants = sanitizeDirectVisitorParticipants(body.participants)
      if (participants.length === 0 || participants.length > 50) {
        return NextResponse.json(
          { message: 'Every person in the group must have a customer name (1-50 people)' },
          { status: 400 },
        )
      }
    } else {
      const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : ''
      if (!customerName) {
        return NextResponse.json({ message: 'Customer name is required' }, { status: 400 })
      }
      const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''
      const personalId = typeof body.personalId === 'string' ? body.personalId.trim() : ''
      participants = [{ customerName, phoneNumber, personalId }]
    }

    const primaryPerson = participants[0]
    const customerName = primaryPerson.customerName
    const phoneNumber = primaryPerson.phoneNumber
    const personalId = primaryPerson.personalId
    const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null

    const todayYmd = getTodayTbilisiYmd()
    const rawVisitDate = typeof body.visitDate === 'string' ? body.visitDate.trim() : ''
    const visitDateYmd = rawVisitDate || todayYmd
    if (!isYmd(visitDateYmd)) {
      return NextResponse.json({ message: 'Invalid visitDate (expected YYYY-MM-DD)' }, { status: 400 })
    }
    if (visitDateYmd < todayYmd) {
      return NextResponse.json({ message: 'Past dates cannot be selected' }, { status: 400 })
    }

    const rawEndDate = typeof body.endDate === 'string' ? body.endDate.trim() : ''
    let parsedDays: number
    let endDateYmd: string
    if (rawEndDate) {
      if (!isYmd(rawEndDate) || rawEndDate < visitDateYmd) {
        return NextResponse.json(
          { message: 'endDate must be a valid YYYY-MM-DD on or after visitDate' },
          { status: 400 },
        )
      }
      parsedDays = inclusiveDaysYmd(visitDateYmd, rawEndDate)
      if (parsedDays < 1 || parsedDays > 365) {
        return NextResponse.json({ message: 'Days must be an integer between 1 and 365' }, { status: 400 })
      }
      endDateYmd = rawEndDate
    } else {
      parsedDays = Number(body.days)
      if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
        return NextResponse.json({ message: 'Days must be an integer between 1 and 365' }, { status: 400 })
      }
      endDateYmd = addDaysYmd(visitDateYmd, parsedDays - 1)
    }
    void endDateYmd

    let numberOfPeople = participants.length
    if (body.numberOfPeople !== undefined && body.numberOfPeople !== null && body.numberOfPeople !== '') {
      const parsedPeople = Number(body.numberOfPeople)
      if (!Number.isInteger(parsedPeople) || parsedPeople < participants.length || parsedPeople > 50) {
        return NextResponse.json(
          { message: 'Number of people must be an integer between 1 and 50' },
          { status: 400 },
        )
      }
      numberOfPeople = parsedPeople
    }

    let items: DirectVisitorItem[]
    const participantsHaveItems =
      Array.isArray(body.participants) &&
      body.participants.some(
        (p: unknown) => Boolean(p) && typeof p === 'object' && 'items' in (p as Record<string, unknown>),
      )

    if (body.participants !== undefined && participantsHaveItems) {
      items = flattenParticipantItems(participants)
      if (items.length === 0) {
        return NextResponse.json(
          { message: 'At least one valid item with name and daily price is required' },
          { status: 400 },
        )
      }
    } else {
      items = sanitizeDirectVisitorItems(body.items)
      if (items.length === 0) {
        return NextResponse.json(
          { message: 'At least one valid item with name and daily price is required' },
          { status: 400 },
        )
      }
      participants = participants.map((p, idx) => ({
        ...p,
        items: idx === 0 ? items : [],
      }))
    }

    const requestedStatus = body.status ?? DirectVisitorStatus.ACTIVE
    if (!Object.values(DirectVisitorStatus).includes(requestedStatus as DirectVisitorStatus)) {
      return NextResponse.json({ message: 'Invalid direct visitor status' }, { status: 400 })
    }

    const totalPrice = calculateDirectVisitorTotal(items, parsedDays)

    const created = await prisma.directVisitor.create({
      data: {
        customerName,
        phoneNumber,
        personalId,
        visitDate: utcDayStart(visitDateYmd)!,
        days: parsedDays,
        numberOfPeople,
        participants: participants as unknown as Prisma.InputJsonValue,
        items: items as unknown as Prisma.InputJsonValue,
        totalPrice,
        status: requestedStatus as DirectVisitorStatus,
        notes,
      },
    })

    return NextResponse.json(formatDirectVisitor(created), { status: 201 })
  } catch (error) {
    console.error('Failed to create direct visitor', error)
    return NextResponse.json({ message: 'Failed to create direct visitor' }, { status: 500 })
  }
}
