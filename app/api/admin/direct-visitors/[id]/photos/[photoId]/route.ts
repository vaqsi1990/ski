import { NextResponse } from 'next/server'
import { UTApi } from 'uploadthing/server'
import { requireAdminSession } from '@/lib/admin-session'
import prisma from '@/lib/prisma'
import { BookingPhotoPhase } from '@/app/generated/prisma/enums'
import { isUuid } from '@/lib/direct-visitors'
import { summarizePhotoCounts, toDirectVisitorPhotoDto } from '@/lib/booking-photos'

export const dynamic = 'force-dynamic'

const PHOTO_SELECT = {
  id: true,
  directVisitorId: true,
  phase: true,
  url: true,
  mimeType: true,
  fileName: true,
  note: true,
  createdAt: true,
} as const

function hasUploadThingCredentials(): boolean {
  return Boolean(
    process.env.UPLOADTHING_TOKEN?.trim() || process.env.UPLOADTHING_SECRET?.trim(),
  )
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id, photoId } = await params
    if (!isUuid(id) || !isUuid(photoId)) {
      return NextResponse.json({ message: 'Invalid ID' }, { status: 400 })
    }

    const photo = await prisma.directVisitorPhoto.findFirst({
      where: { id: photoId, directVisitorId: id },
      select: {
        url: true,
        mimeType: true,
        data: true,
      },
    })
    if (!photo) {
      return NextResponse.json({ message: 'Photo not found' }, { status: 404 })
    }

    if (photo.url) {
      return NextResponse.redirect(photo.url)
    }

    if (photo.data) {
      return new NextResponse(new Uint8Array(photo.data), {
        headers: {
          'Content-Type': photo.mimeType || 'image/jpeg',
          'Cache-Control': 'private, max-age=31536000, immutable',
        },
      })
    }

    return NextResponse.json({ message: 'Photo data unavailable' }, { status: 404 })
  } catch (error) {
    console.error('Failed to serve direct visitor photo', error)
    return NextResponse.json({ message: 'Failed to serve direct visitor photo' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id, photoId } = await params
    if (!isUuid(id) || !isUuid(photoId)) {
      return NextResponse.json({ message: 'Invalid ID' }, { status: 400 })
    }

    const existing = await prisma.directVisitorPhoto.findFirst({
      where: { id: photoId, directVisitorId: id },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json({ message: 'Photo not found' }, { status: 404 })
    }

    const body = await request.json()
    const updateData: { note?: string | null; phase?: BookingPhotoPhase } = {}

    if (body.note !== undefined) {
      updateData.note =
        typeof body.note === 'string' && body.note.trim()
          ? body.note.trim().slice(0, 500)
          : null
    }

    if (body.phase !== undefined) {
      if (
        body.phase !== BookingPhotoPhase.PICKUP &&
        body.phase !== BookingPhotoPhase.RETURN
      ) {
        return NextResponse.json(
          { message: 'Valid phase (PICKUP or RETURN) is required' },
          { status: 400 },
        )
      }
      updateData.phase = body.phase
    }

    const updated = await prisma.directVisitorPhoto.update({
      where: { id: photoId },
      data: updateData,
      select: PHOTO_SELECT,
    })

    const allPhases = await prisma.directVisitorPhoto.findMany({
      where: { directVisitorId: id },
      select: { phase: true },
    })

    return NextResponse.json({
      photo: toDirectVisitorPhotoDto(updated),
      counts: summarizePhotoCounts(allPhases),
    })
  } catch (error) {
    console.error('Failed to update direct visitor photo', error)
    return NextResponse.json({ message: 'Failed to update direct visitor photo' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const { id, photoId } = await params
    if (!isUuid(id) || !isUuid(photoId)) {
      return NextResponse.json({ message: 'Invalid ID' }, { status: 400 })
    }

    const existing = await prisma.directVisitorPhoto.findFirst({
      where: { id: photoId, directVisitorId: id },
      select: { id: true, fileKey: true },
    })
    if (!existing) {
      return NextResponse.json({ message: 'Photo not found' }, { status: 404 })
    }

    await prisma.directVisitorPhoto.delete({
      where: { id: photoId },
    })

    if (existing.fileKey && hasUploadThingCredentials()) {
      try {
        const utapi = new UTApi()
        await utapi.deleteFiles(existing.fileKey)
      } catch (err) {
        console.error('Failed to delete file from UploadThing', err)
      }
    }

    const remaining = await prisma.directVisitorPhoto.findMany({
      where: { directVisitorId: id },
      select: { phase: true },
    })

    return NextResponse.json({
      deleted: true,
      id: photoId,
      counts: summarizePhotoCounts(remaining),
    })
  } catch (error) {
    console.error('Failed to delete direct visitor photo', error)
    return NextResponse.json({ message: 'Failed to delete direct visitor photo' }, { status: 500 })
  }
}
