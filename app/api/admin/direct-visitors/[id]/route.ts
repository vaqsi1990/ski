import { NextResponse } from 'next/server'
import { UTApi } from 'uploadthing/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { DirectVisitorStatus } from '@/app/generated/prisma/enums'
import type { Prisma } from '@/app/generated/prisma/client'
import { formatUtcYmd, inclusiveDaysYmd, isYmd, utcDayStart } from '@/lib/date-range'
import {
  calculateDirectVisitorTotal,
  flattenParticipantItems,
  formatDirectVisitor,
  isUuid,
  parseStoredItems,
  sanitizeDirectVisitorItems,
  sanitizeDirectVisitorParticipants,
} from '@/lib/direct-visitors'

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

    const record = await prisma.directVisitor.findUnique({
      where: { id },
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
    if (!record) {
      return NextResponse.json({ message: 'Direct visitor not found' }, { status: 404 })
    }

    return NextResponse.json(formatDirectVisitor(record))
  } catch (error) {
    console.error('Failed to fetch direct visitor', error)
    return NextResponse.json({ message: 'Failed to fetch direct visitor' }, { status: 500 })
  }
}

export async function PATCH(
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

    const existing = await prisma.directVisitor.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ message: 'Direct visitor not found' }, { status: 404 })
    }

    const body = await request.json()
    const updateData: Prisma.DirectVisitorUpdateInput = {}

    let nextItems = parseStoredItems(existing.items)
    const participantsHaveItems =
      Array.isArray(body.participants) &&
      body.participants.some(
        (p: unknown) => Boolean(p) && typeof p === 'object' && 'items' in (p as Record<string, unknown>),
      )

    if (body.participants !== undefined) {
      const participants = sanitizeDirectVisitorParticipants(body.participants)
      if (participants.length === 0 || participants.length > 50) {
        return NextResponse.json(
          { message: 'Every person in the group must have a customer name (1-50 people)' },
          { status: 400 },
        )
      }
      updateData.customerName = participants[0].customerName
      updateData.phoneNumber = participants[0].phoneNumber
      updateData.personalId = participants[0].personalId

      if (participantsHaveItems) {
        const flattened = flattenParticipantItems(participants)
        if (flattened.length === 0) {
          return NextResponse.json(
            { message: 'At least one valid item with name and daily price is required' },
            { status: 400 },
          )
        }
        nextItems = flattened
        updateData.participants = participants as unknown as Prisma.InputJsonValue
        updateData.items = flattened as unknown as Prisma.InputJsonValue
      } else if (body.items !== undefined) {
        const sanitized = sanitizeDirectVisitorItems(body.items)
        if (sanitized.length === 0) {
          return NextResponse.json(
            { message: 'At least one valid item with name and daily price is required' },
            { status: 400 },
          )
        }
        nextItems = sanitized
        updateData.items = sanitized as unknown as Prisma.InputJsonValue
        updateData.participants = participants.map((p, idx) => ({
          ...p,
          items: idx === 0 ? sanitized : [],
        })) as unknown as Prisma.InputJsonValue
      } else {
        updateData.participants = participants as unknown as Prisma.InputJsonValue
      }
    } else {
      if (body.customerName !== undefined) {
        const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : ''
        if (!customerName) {
          return NextResponse.json({ message: 'Customer name is required' }, { status: 400 })
        }
        updateData.customerName = customerName
      }

      if (body.phoneNumber !== undefined) {
        updateData.phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''
      }

      if (body.personalId !== undefined) {
        updateData.personalId = typeof body.personalId === 'string' ? body.personalId.trim() : ''
      }
    }

    if (body.notes !== undefined) {
      updateData.notes =
        typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null
    }

    let nextVisitDateYmd = formatUtcYmd(existing.visitDate)
    if (body.visitDate !== undefined) {
      const rawDate = typeof body.visitDate === 'string' ? body.visitDate.trim() : ''
      if (!isYmd(rawDate)) {
        return NextResponse.json({ message: 'Invalid visitDate (expected YYYY-MM-DD)' }, { status: 400 })
      }
      nextVisitDateYmd = rawDate
      updateData.visitDate = utcDayStart(rawDate)!
    }

    let nextDays = existing.days
    if (body.endDate !== undefined) {
      const rawEndDate = typeof body.endDate === 'string' ? body.endDate.trim() : ''
      if (!isYmd(rawEndDate) || rawEndDate < nextVisitDateYmd) {
        return NextResponse.json(
          { message: 'endDate must be a valid YYYY-MM-DD on or after visitDate' },
          { status: 400 },
        )
      }
      const computedDays = inclusiveDaysYmd(nextVisitDateYmd, rawEndDate)
      if (computedDays < 1 || computedDays > 365) {
        return NextResponse.json({ message: 'Days must be an integer between 1 and 365' }, { status: 400 })
      }
      nextDays = computedDays
      updateData.days = computedDays
    } else if (body.days !== undefined) {
      const parsedDays = Number(body.days)
      if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
        return NextResponse.json({ message: 'Days must be an integer between 1 and 365' }, { status: 400 })
      }
      nextDays = parsedDays
      updateData.days = parsedDays
    }

    if (body.numberOfPeople !== undefined) {
      const parsedPeople = Number(body.numberOfPeople)
      if (!Number.isInteger(parsedPeople) || parsedPeople < 1 || parsedPeople > 50) {
        return NextResponse.json(
          { message: 'Number of people must be an integer between 1 and 50' },
          { status: 400 },
        )
      }
      updateData.numberOfPeople = parsedPeople
    }

    if (body.participants === undefined && body.items !== undefined) {
      const sanitized = sanitizeDirectVisitorItems(body.items)
      if (sanitized.length === 0) {
        return NextResponse.json(
          { message: 'At least one valid item with name and daily price is required' },
          { status: 400 },
        )
      }
      nextItems = sanitized
      updateData.items = sanitized as unknown as Prisma.InputJsonValue
    }

    if (body.status !== undefined) {
      if (!Object.values(DirectVisitorStatus).includes(body.status as DirectVisitorStatus)) {
        return NextResponse.json({ message: 'Invalid direct visitor status' }, { status: 400 })
      }
      updateData.status = body.status as DirectVisitorStatus
    }

    updateData.totalPrice = calculateDirectVisitorTotal(nextItems, nextDays)

    const updated = await prisma.directVisitor.update({
      where: { id },
      data: updateData,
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

    return NextResponse.json(formatDirectVisitor(updated))
  } catch (error) {
    console.error('Failed to update direct visitor', error)
    return NextResponse.json({ message: 'Failed to update direct visitor' }, { status: 500 })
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

    const existing = await prisma.directVisitor.findUnique({
      where: { id },
      select: {
        id: true,
        photos: { select: { fileKey: true } },
      },
    })
    if (!existing) {
      return NextResponse.json({ message: 'Direct visitor not found' }, { status: 404 })
    }

    await prisma.directVisitor.delete({ where: { id } })

    const fileKeys = existing.photos
      .map((p) => p.fileKey)
      .filter((key): key is string => Boolean(key))
    if (
      fileKeys.length > 0 &&
      (process.env.UPLOADTHING_TOKEN?.trim() || process.env.UPLOADTHING_SECRET?.trim())
    ) {
      try {
        const utapi = new UTApi()
        await utapi.deleteFiles(fileKeys)
      } catch (err) {
        console.error('Failed to delete direct visitor photos from UploadThing', err)
      }
    }

    return NextResponse.json({ deleted: true, id })
  } catch (error) {
    console.error('Failed to delete direct visitor', error)
    return NextResponse.json({ message: 'Failed to delete direct visitor' }, { status: 500 })
  }
}
