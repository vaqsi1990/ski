import { NextResponse } from 'next/server'
import { getSnapshot, getStatus } from '@/lib/camera-stream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const frame = await getSnapshot(8_000)

  if (!frame) {
    const status = getStatus()
    return NextResponse.json(
      {
        online: false,
        error: status.error || 'Camera snapshot is currently unavailable',
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      },
    )
  }

  return new Response(new Uint8Array(frame), {
    status: 200,
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Length': String(frame.length),
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  })
}
