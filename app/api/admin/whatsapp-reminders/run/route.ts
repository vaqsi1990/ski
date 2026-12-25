import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import { runWhatsAppReminders } from '@/lib/whatsapp-cloud'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = (await request.json().catch(() => null)) as { dryRun?: unknown } | null
    const dryRun = Boolean(body?.dryRun)

    const result = await runWhatsAppReminders({ dryRun, force: true })
    const status = result.skippedReason === 'not_configured' && !dryRun ? 503 : 200
    return NextResponse.json(result, { status })
  } catch (error) {
    console.error('Failed to run WhatsApp reminders manually', error)
    return NextResponse.json(
      { ok: false, message: 'Failed to run WhatsApp reminders' },
      { status: 500 },
    )
  }
}
