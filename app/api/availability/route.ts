import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { BookingStatus } from '@/app/generated/prisma/enums'
import { businessDayEnd, businessDayStart, isYmd } from '@/lib/date-range'

export const dynamic = 'force-dynamic'

const VEHICLE_TYPES = new Set(['QUAD_BIKE', 'BAG', 'BURAN', 'WRANGLER_JEEP'])
const VEHICLE_SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']
const INACTIVE_STATUSES = [
  BookingStatus.CANCELLED,
  BookingStatus.RETURNED,
  BookingStatus.COMPLETED,
  BookingStatus.NO_SHOW,
]

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const startTime = searchParams.get('startTime') || ''

    if (!isYmd(startDate) || !isYmd(endDate)) {
      return NextResponse.json(
        { message: 'Valid startDate and endDate (YYYY-MM-DD) are required' },
        { status: 400 },
      )
    }

    if (endDate < startDate) {
      return NextResponse.json(
        { message: 'endDate must be on or after startDate' },
        { status: 400 },
      )
    }

    const rangeStart = businessDayStart(startDate)!
    const rangeEnd = businessDayEnd(endDate)!

    const [products, overlappingBookings] = await Promise.all([
      prisma.product.findMany({
        select: { id: true, type: true, stock: true },
      }),
      prisma.booking.findMany({
        where: {
          status: { notIn: INACTIVE_STATUSES },
          startDate: { lte: rangeEnd },
          endDate: { gte: rangeStart },
        },
        select: {
          startTime: true,
          products: {
            select: {
              productId: true,
              quantity: true,
            },
          },
        },
      }),
    ])

    const availability: Record<
      string,
      { stock: number | null; booked: number; remaining: number | null }
    > = {}

    const vehicleSlots: Record<
      string,
      Record<string, { stock: number | null; booked: number; remaining: number | null }>
    > = {}

    for (const product of products) {
      const isVehicle = VEHICLE_TYPES.has(product.type)

      if (!isVehicle) {
        let booked = 0
        for (const booking of overlappingBookings) {
          for (const item of booking.products) {
            if (item.productId === product.id) {
              booked += item.quantity || 1
            }
          }
        }
        availability[product.id] = {
          stock: product.stock,
          booked,
          remaining: product.stock === null ? null : Math.max(0, product.stock - booked),
        }
        continue
      }

      // Compute per-slot availability for vehicles
      const slotsMap: Record<
        string,
        { stock: number | null; booked: number; remaining: number | null }
      > = {}

      for (const slot of VEHICLE_SLOTS) {
        let bookedForSlot = 0
        for (const booking of overlappingBookings) {
          if (booking.startTime && booking.startTime !== slot) continue
          for (const item of booking.products) {
            if (item.productId === product.id) {
              bookedForSlot += item.quantity || 1
            }
          }
        }
        slotsMap[slot] = {
          stock: product.stock,
          booked: bookedForSlot,
          remaining:
            product.stock === null ? null : Math.max(0, product.stock - bookedForSlot),
        }
      }
      vehicleSlots[product.id] = slotsMap

      if (startTime && slotsMap[startTime]) {
        availability[product.id] = slotsMap[startTime]
      } else {
        // Without a specific time selected, report best remaining slot if any slot has capacity
        const slotEntries = Object.values(slotsMap)
        if (product.stock === null) {
          availability[product.id] = { stock: null, booked: 0, remaining: null }
        } else {
          const maxRemaining = Math.max(...slotEntries.map((s) => s.remaining ?? 0))
          const minBooked = Math.min(...slotEntries.map((s) => s.booked))
          availability[product.id] = {
            stock: product.stock,
            booked: minBooked,
            remaining: maxRemaining,
          }
        }
      }
    }

    return NextResponse.json({
      startDate,
      endDate,
      startTime: startTime || null,
      availability,
      vehicleSlots,
    })
  } catch (error) {
    console.error('Failed to check equipment availability', error)
    return NextResponse.json(
      { message: 'Failed to check equipment availability' },
      { status: 500 },
    )
  }
}
