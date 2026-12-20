import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { isLessonsBookingEnabled } from '@/lib/app-settings'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const [prices, lessonsEnabled] = await Promise.all([
      prisma.priceList.findMany({
        orderBy: { createdAt: 'asc' },
      }),
      isLessonsBookingEnabled(),
    ])

    return NextResponse.json({ prices, lessonsEnabled })
  } catch (error) {
    console.error('Failed to load prices', error)
    return NextResponse.json({ message: 'Failed to load prices' }, { status: 500 })
  }
}

