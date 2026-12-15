import { NextResponse } from 'next/server'
import { getSnapshot, getStatus } from '@/lib/camera-stream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const shouldProbe = searchParams.get('probe') === '1'

  let status = getStatus()
  if (shouldProbe && status.configured && !status.online) {
    await getSnapshot(6_000)
    status = getStatus()
  }

  return NextResponse.json(status, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    },
  })
}
