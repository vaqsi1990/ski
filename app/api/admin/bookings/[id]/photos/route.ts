import { NextResponse } from 'next/server'
import { UTApi } from 'uploadthing/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingPhotoPhase } from '@/app/generated/prisma/enums'
import { isUuid } from '@/lib/direct-visitors'
import {
  type BookingPhotoCounts,
  summarizePhotoCounts,
  toBookingPhotoDto,
} from '@/lib/booking-photos'

export const dynamic = 'force-dynamic'

const MAX_FILES_PER_REQUEST = 15
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

const PHOTO_SELECT = {
  id: true,
  bookingId: true,
  phase: true,
  url: true,
  mimeType: true,
  fileName: true,
  note: true,
  createdAt: true,
} as const

async function getCountsForBooking(bookingId: string): Promise<BookingPhotoCounts> {
  const rows = await prisma.bookingPhoto.findMany({
    where: { bookingId },
    select: { phase: true },
  })
  return summarizePhotoCounts(rows)
}

function hasUploadThingCredentials(): boolean {
  return Boolean(
    process.env.UPLOADTHING_TOKEN?.trim() || process.env.UPLOADTHING_SECRET?.trim(),
  )
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ message: 'Invalid booking ID' }, { status: 400 })
    }

    const booking = await prisma.booking.findUnique({
      where: { id },
      select: { id: true },
    })
    if (!booking) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    const photos = await prisma.bookingPhoto.findMany({
      where: { bookingId: id },
      select: PHOTO_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })

    return NextResponse.json({
      photos: photos.map(toBookingPhotoDto),
      counts: summarizePhotoCounts(photos),
    })
  } catch (error) {
    console.error('Failed to load booking photos', error)
    return NextResponse.json({ message: 'Failed to load booking photos' }, { status: 500 })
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
      return NextResponse.json({ message: 'Invalid booking ID' }, { status: 400 })
    }

    const booking = await prisma.booking.findUnique({
      where: { id },
      select: { id: true },
    })
    if (!booking) {
      return NextResponse.json({ message: 'Booking not found' }, { status: 404 })
    }

    const formData = await request.formData()
    const rawPhase = formData.get('phase')
    if (
      rawPhase !== BookingPhotoPhase.PICKUP &&
      rawPhase !== BookingPhotoPhase.RETURN
    ) {
      return NextResponse.json(
        { message: 'Valid phase (PICKUP or RETURN) is required' },
        { status: 400 },
      )
    }

    const rawNote = formData.get('note')
    const note =
      typeof rawNote === 'string' && rawNote.trim()
        ? rawNote.trim().slice(0, 500)
        : null

    const rawFiles = [
      ...formData.getAll('files'),
      ...formData.getAll('file'),
    ]
    const files = rawFiles.filter(
      (entry): entry is File => entry instanceof File && entry.size > 0,
    )

    if (files.length === 0 || files.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json(
        { message: `Please attach between 1 and ${MAX_FILES_PER_REQUEST} image files` },
        { status: 400 },
      )
    }

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        return NextResponse.json(
          { message: `File "${file.name}" is not an image` },
          { status: 400 },
        )
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          { message: `File "${file.name}" exceeds the 10MB size limit` },
          { status: 400 },
        )
      }
    }

    const useUploadThing = hasUploadThingCredentials()
    const utapi = useUploadThing ? new UTApi() : null

    const createdDtos = []
    for (const file of files) {
      let url: string | null = null
      let fileKey: string | null = null
      let binaryData: Uint8Array<ArrayBuffer> | null = null

      if (utapi) {
        try {
          const uploadResults = await utapi.uploadFiles([file])
          const first = uploadResults[0]
          if (first?.data) {
            url = first.data.ufsUrl || first.data.url || null
            fileKey = first.data.key || null
          }
        } catch (err) {
          console.error('UploadThing upload failed, falling back to DB binary storage', err)
        }
      }

      if (!url) {
        const buffer = await file.arrayBuffer()
        binaryData = new Uint8Array(buffer)
      }

      const created = await prisma.bookingPhoto.create({
        data: {
          bookingId: id,
          phase: rawPhase,
          url,
          fileKey,
          mimeType: file.type || 'image/jpeg',
          fileName: file.name ? file.name.slice(0, 255) : null,
          note,
          data: binaryData,
        },
        select: PHOTO_SELECT,
      })
      createdDtos.push(toBookingPhotoDto(created))
    }

    const counts = await getCountsForBooking(id)

    return NextResponse.json(
      {
        photos: createdDtos,
        counts,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('Failed to upload booking photos', error)
    return NextResponse.json({ message: 'Failed to upload booking photos' }, { status: 500 })
  }
}
