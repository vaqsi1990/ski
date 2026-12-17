export type BookingPhotoPhaseValue = 'PICKUP' | 'RETURN'

export type BookingPhotoCounts = {
  pickup: number
  return: number
  total: number
}

export type BookingPhotoDto = {
  id: string
  bookingId: string
  phase: BookingPhotoPhaseValue
  url: string
  mimeType: string
  fileName: string | null
  note: string | null
  createdAt: string
}

export function arePhotoCountsEqual(
  a: BookingPhotoCounts | undefined,
  b: BookingPhotoCounts,
): boolean {
  return Boolean(a && a.pickup === b.pickup && a.return === b.return && a.total === b.total)
}

export function summarizePhotoCounts(photos: Array<{ phase: string }>): BookingPhotoCounts {
  let pickup = 0
  let ret = 0
  for (const p of photos) {
    if (p.phase === 'PICKUP') pickup += 1
    else if (p.phase === 'RETURN') ret += 1
  }
  return {
    pickup,
    return: ret,
    total: pickup + ret,
  }
}

export function toBookingPhotoDto(photo: {
  id: string
  bookingId: string
  phase: string
  url: string | null
  mimeType: string
  fileName: string | null
  note: string | null
  createdAt: Date
}): BookingPhotoDto {
  return {
    id: photo.id,
    bookingId: photo.bookingId,
    phase: photo.phase === 'RETURN' ? 'RETURN' : 'PICKUP',
    url: photo.url || `/api/admin/bookings/${photo.bookingId}/photos/${photo.id}`,
    mimeType: photo.mimeType || 'image/jpeg',
    fileName: photo.fileName,
    note: photo.note,
    createdAt: photo.createdAt.toISOString(),
  }
}

export function toDirectVisitorPhotoDto(photo: {
  id: string
  directVisitorId: string
  phase: string
  url: string | null
  mimeType: string
  fileName: string | null
  note: string | null
  createdAt: Date
}): BookingPhotoDto {
  return {
    id: photo.id,
    bookingId: photo.directVisitorId,
    phase: photo.phase === 'RETURN' ? 'RETURN' : 'PICKUP',
    url: photo.url || `/api/admin/direct-visitors/${photo.directVisitorId}/photos/${photo.id}`,
    mimeType: photo.mimeType || 'image/jpeg',
    fileName: photo.fileName,
    note: photo.note,
    createdAt: photo.createdAt.toISOString(),
  }
}
