import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import { isLessonsBookingEnabled, setLessonsBookingEnabled } from '@/lib/app-settings'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const lessonsEnabled = await isLessonsBookingEnabled()
    return NextResponse.json({ lessonsEnabled })
  } catch (error) {
    console.error('Failed to load admin settings', error)
    return NextResponse.json({ message: 'Failed to load settings' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body.lessonsEnabled !== 'boolean') {
      return NextResponse.json(
        { message: 'lessonsEnabled must be a boolean' },
        { status: 400 },
      )
    }

    const lessonsEnabled = await setLessonsBookingEnabled(body.lessonsEnabled)
    return NextResponse.json({ lessonsEnabled })
  } catch (error) {
    console.error('Failed to update admin settings', error)
    return NextResponse.json({ message: 'Failed to update settings' }, { status: 500 })
  }
}
