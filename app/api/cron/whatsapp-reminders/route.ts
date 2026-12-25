import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { runWhatsAppReminders } from '@/lib/whatsapp-cloud'

export const dynamic = 'force-dynamic'

function verifyCronSecret(request: Request): NextResponse | null {
  const secret = (process.env.CRON_SECRET ?? '').trim()
  if (!secret) {
    return NextResponse.json(
      { ok: false, message: 'CRON_SECRET is not configured' },
      { status: 503 },
    )
  }

  const authHeader = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
  const provided = match?.[1]?.trim() ?? ''

  const expectedBuf = Buffer.from(secret, 'utf8')
  const providedBuf = Buffer.from(provided, 'utf8')
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 })
  }

  return null
}

async function handleCron(request: Request) {
  const authError = verifyCronSecret(request)
  if (authError) return authError

  try {
    const url = new URL(request.url)
    const dryRun = url.searchParams.get('dryRun') === '1' || url.searchParams.get('dryRun') === 'true'
    const force = url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true'

    const result = await runWhatsAppReminders({ dryRun, force })
    const status = result.skippedReason === 'not_configured' && !dryRun ? 503 : 200
    return NextResponse.json(result, { status })
  } catch (error) {
    console.error('Failed to run WhatsApp reminders cron', error)
    return NextResponse.json(
      { ok: false, message: 'Failed to run WhatsApp reminders' },
      { status: 500 },
    )
  }
}

export async function GET(request: Request) {
  return handleCron(request)
}

export async function POST(request: Request) {
  return handleCron(request)
}
