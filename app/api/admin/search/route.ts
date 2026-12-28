import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { extractPhoneSearchDigits, formatUtcYmd, tokenizeSearch } from '@/lib/date-range'
import { SPECIAL_PRODUCT_TYPES } from '@/lib/item-specs'
import { extractLessonTeachers, formatTeacherNames } from '@/lib/lesson-teachers'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q')?.trim() ?? ''
    const tokens = tokenizeSearch(q)

    if (q.length < 2 || tokens.length === 0) {
      return NextResponse.json({
        bookings: [],
        lessons: [],
        directVisitors: [],
        teachers: [],
      })
    }

    const [bookingsRaw, lessonsRaw, directVisitorsRaw, teachersRaw] = await Promise.all([
      prisma.booking.findMany({
        where: {
          AND: tokens.map((token) => {
            const normalizedBookingToken = token.replace(/^#+/, '') || token
            const phoneDigits = extractPhoneSearchDigits(token)
            return {
              OR: [
                { bookingNumber: { contains: normalizedBookingToken, mode: 'insensitive' } },
                { firstName: { contains: token, mode: 'insensitive' } },
                { lastName: { contains: token, mode: 'insensitive' } },
                { phoneNumber: { contains: token, mode: 'insensitive' } },
                ...(phoneDigits ? [{ phoneNumber: { contains: phoneDigits, mode: 'insensitive' as const } }] : []),
                { email: { contains: token, mode: 'insensitive' } },
                { personalId: { contains: token, mode: 'insensitive' } },
              ],
            }
          }),
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          bookingNumber: true,
          firstName: true,
          lastName: true,
          phoneNumber: true,
          startDate: true,
          endDate: true,
          status: true,
          paymentStatus: true,
          products: { select: { product: { select: { type: true } } } },
        },
      }),
      prisma.lesson.findMany({
        where: {
          AND: tokens.map((token) => {
            const normalizedBookingToken = token.replace(/^#+/, '') || token
            const phoneDigits = extractPhoneSearchDigits(token)
            return {
              OR: [
                { bookingNumber: { contains: normalizedBookingToken, mode: 'insensitive' } },
                { firstName: { contains: token, mode: 'insensitive' } },
                { lastName: { contains: token, mode: 'insensitive' } },
                { phoneNumber: { contains: token, mode: 'insensitive' } },
                ...(phoneDigits ? [{ phoneNumber: { contains: phoneDigits, mode: 'insensitive' as const } }] : []),
                { email: { contains: token, mode: 'insensitive' } },
                { personalId: { contains: token, mode: 'insensitive' } },
                {
                  lessonTeachers: {
                    some: {
                      teacher: {
                        OR: [
                          { firstname: { contains: token, mode: 'insensitive' } },
                          { lastname: { contains: token, mode: 'insensitive' } },
                        ],
                      },
                    },
                  },
                },
              ],
            }
          }),
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          bookingNumber: true,
          firstName: true,
          lastName: true,
          phoneNumber: true,
          date: true,
          startTime: true,
          status: true,
          teacher: { select: { id: true, firstname: true, lastname: true } },
          lessonTeachers: {
            include: { teacher: { select: { id: true, firstname: true, lastname: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      prisma.directVisitor.findMany({
        where: {
          AND: tokens.map((token) => {
            const phoneDigits = extractPhoneSearchDigits(token)
            return {
              OR: [
                { customerName: { contains: token, mode: 'insensitive' } },
                { phoneNumber: { contains: token, mode: 'insensitive' } },
                ...(phoneDigits ? [{ phoneNumber: { contains: phoneDigits, mode: 'insensitive' as const } }] : []),
                { personalId: { contains: token, mode: 'insensitive' } },
                { notes: { contains: token, mode: 'insensitive' } },
              ],
            }
          }),
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          customerName: true,
          phoneNumber: true,
          visitDate: true,
          status: true,
          totalPrice: true,
        },
      }),
      prisma.teacher.findMany({
        where: {
          AND: tokens.map((token) => ({
            OR: [
              { firstname: { contains: token, mode: 'insensitive' } },
              { lastname: { contains: token, mode: 'insensitive' } },
            ],
          })),
        },
        orderBy: [{ firstname: 'asc' }, { lastname: 'asc' }],
        take: 5,
        select: {
          id: true,
          firstname: true,
          lastname: true,
          _count: { select: { lessonTeachers: true } },
        },
      }),
    ])

    return NextResponse.json({
      bookings: bookingsRaw.map((b) => ({
        id: b.id,
        bookingNumber: b.bookingNumber,
        customer: `${b.firstName} ${b.lastName}`.trim(),
        phoneNumber: b.phoneNumber,
        startDate: formatUtcYmd(b.startDate),
        status: b.status,
        paymentStatus: b.paymentStatus,
        isSpecial: b.products.some((bp) => SPECIAL_PRODUCT_TYPES.has(bp.product.type)),
      })),
      lessons: lessonsRaw.map((l) => ({
        id: l.id,
        bookingNumber: l.bookingNumber,
        customer: `${l.firstName} ${l.lastName}`.trim(),
        phoneNumber: l.phoneNumber,
        date: formatUtcYmd(l.date),
        startTime: l.startTime,
        status: l.status,
        teacherName: formatTeacherNames(extractLessonTeachers(l)),
      })),
      directVisitors: directVisitorsRaw.map((v) => ({
        id: v.id,
        customerName: v.customerName,
        phoneNumber: v.phoneNumber,
        visitDate: formatUtcYmd(v.visitDate),
        status: v.status,
        totalPrice: v.totalPrice,
      })),
      teachers: teachersRaw.map((t) => ({
        id: t.id,
        name: `${t.firstname} ${t.lastname}`.trim(),
        lessonsCount: t._count.lessonTeachers,
      })),
    })
  } catch (error) {
    console.error('Failed to search admin records', error)
    return NextResponse.json({ message: 'Failed to search records' }, { status: 500 })
  }
}
