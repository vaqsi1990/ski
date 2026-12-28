import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import { extractPhoneSearchDigits, tokenizeSearch } from '@/lib/date-range'

export const dynamic = 'force-dynamic'

const REVENUE_BOOKING_STATUSES = new Set<string>([
  BookingStatus.CONFIRMED,
  BookingStatus.PICKED_UP,
  BookingStatus.RETURNED,
  BookingStatus.COMPLETED,
])

const REVENUE_LESSON_STATUSES = new Set<string>([
  LessonStatus.CONFIRMED,
  LessonStatus.COMPLETED,
])

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const rawPage = Number(searchParams.get('page') || '1')
    const rawLimit = Number(searchParams.get('limit') || '20')
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 20
    const searchTokens = tokenizeSearch(searchParams.get('search'))

    const searchOrClause = (token: string) => {
      const phoneDigits = extractPhoneSearchDigits(token)
      return [
        { firstName: { contains: token, mode: 'insensitive' as const } },
        { lastName: { contains: token, mode: 'insensitive' as const } },
        { email: { contains: token, mode: 'insensitive' as const } },
        { phoneNumber: { contains: token, mode: 'insensitive' as const } },
        ...(phoneDigits ? [{ phoneNumber: { contains: phoneDigits, mode: 'insensitive' as const } }] : []),
        { personalId: { contains: token, mode: 'insensitive' as const } },
      ]
    }

    const bookingWhere: Prisma.BookingWhereInput =
      searchTokens.length > 0 ? { AND: searchTokens.map((t) => ({ OR: searchOrClause(t) })) } : {}
    const lessonWhere: Prisma.LessonWhereInput =
      searchTokens.length > 0 ? { AND: searchTokens.map((t) => ({ OR: searchOrClause(t) })) } : {}

    const [bookings, lessons] = await Promise.all([
      prisma.booking.findMany({
        where: bookingWhere,
        select: {
          firstName: true,
          lastName: true,
          email: true,
          phoneNumber: true,
          personalId: true,
          status: true,
          totalPrice: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.lesson.findMany({
        where: lessonWhere,
        select: {
          firstName: true,
          lastName: true,
          email: true,
          phoneNumber: true,
          personalId: true,
          status: true,
          totalPrice: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ])

    type CustomerRecord = {
      firstName: string
      lastName: string
      email: string
      phoneNumber: string
      personalId: string
      bookingsCount: number
      totalSpent: number
      lastBooking: Date | null
    }

    const byEmail = new Map<string, CustomerRecord>()

    const ingest = (
      row: {
        firstName: string
        lastName: string
        email: string
        phoneNumber: string
        personalId: string
        status: string
        totalPrice: number
        createdAt: Date
      },
      isRevenue: boolean,
    ) => {
      const normalizedEmail = row.email.trim().toLowerCase()
      if (!normalizedEmail) return
      const existing = byEmail.get(normalizedEmail)
      const spentAdd = isRevenue ? row.totalPrice : 0
      if (!existing) {
        byEmail.set(normalizedEmail, {
          firstName: row.firstName,
          lastName: row.lastName,
          email: row.email.trim(),
          phoneNumber: row.phoneNumber,
          personalId: row.personalId,
          bookingsCount: 1,
          totalSpent: spentAdd,
          lastBooking: row.createdAt,
        })
      } else {
        existing.bookingsCount += 1
        existing.totalSpent += spentAdd
        if (!existing.lastBooking || row.createdAt > existing.lastBooking) {
          existing.lastBooking = row.createdAt
          existing.firstName = row.firstName
          existing.lastName = row.lastName
          existing.phoneNumber = row.phoneNumber
          existing.personalId = row.personalId
        }
      }
    }

    for (const b of bookings) ingest(b, REVENUE_BOOKING_STATUSES.has(b.status))
    for (const l of lessons) ingest(l, REVENUE_LESSON_STATUSES.has(l.status))

    const sortedCustomers = Array.from(byEmail.values()).sort(
      (a, b) => (b.lastBooking?.getTime() ?? 0) - (a.lastBooking?.getTime() ?? 0),
    )

    const total = sortedCustomers.length
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const safePage = Math.min(page, totalPages)
    const skip = (safePage - 1) * limit
    const customersPage = sortedCustomers.slice(skip, skip + limit)

    return NextResponse.json({
      customers: customersPage,
      pagination: {
        total,
        page: safePage,
        limit,
        totalPages,
      },
    })
  } catch (error) {
    console.error('Failed to load customers', error)
    return NextResponse.json({ message: 'Failed to load customers' }, { status: 500 })
  }
}

