import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin-session'
import {
  getLessonBlockedDates,
  isLessonsBookingEnabled,
  isWhatsAppAutoRemindersEnabled,
  setLessonBlockedDates,
  setLessonsBookingEnabled,
  setWhatsAppAutoRemindersEnabled,
} from '@/lib/app-settings'
import { isWhatsAppCloudConfigured } from '@/lib/whatsapp-cloud'

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const unauthorized = await requireAdminSession(request)
  if (unauthorized) return unauthorized

  try {
    const [lessonsEnabled, whatsappAutoRemindersEnabled, lessonBlockedDates] = await Promise.all([
      isLessonsBookingEnabled(),
      isWhatsAppAutoRemindersEnabled(),
      getLessonBlockedDates(),
    ])
    return NextResponse.json({
      lessonsEnabled,
      whatsappAutoRemindersEnabled,
      lessonBlockedDates,
      whatsappConfigured: isWhatsAppCloudConfigured(),
    })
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
    if (!body) {
      return NextResponse.json({ message: 'Invalid JSON body' }, { status: 400 })
    }

    const hasLessons = Object.prototype.hasOwnProperty.call(body, 'lessonsEnabled')
    const hasWhatsapp = Object.prototype.hasOwnProperty.call(body, 'whatsappAutoRemindersEnabled')
    const hasBlockedDates = Object.prototype.hasOwnProperty.call(body, 'lessonBlockedDates')

    if (!hasLessons && !hasWhatsapp && !hasBlockedDates) {
      return NextResponse.json(
        { message: 'Provide lessonsEnabled, whatsappAutoRemindersEnabled, or lessonBlockedDates' },
        { status: 400 },
      )
    }

    if (hasLessons && typeof body.lessonsEnabled !== 'boolean') {
      return NextResponse.json(
        { message: 'lessonsEnabled must be a boolean' },
        { status: 400 },
      )
    }

    if (hasWhatsapp && typeof body.whatsappAutoRemindersEnabled !== 'boolean') {
      return NextResponse.json(
        { message: 'whatsappAutoRemindersEnabled must be a boolean' },
        { status: 400 },
      )
    }

    if (
      hasBlockedDates &&
      (!Array.isArray(body.lessonBlockedDates) ||
        !body.lessonBlockedDates.every((d) => typeof d === 'string' && YMD_RE.test(d.trim())))
    ) {
      return NextResponse.json(
        { message: 'lessonBlockedDates must be an array of YYYY-MM-DD strings' },
        { status: 400 },
      )
    }

    const lessonsEnabled = hasLessons
      ? await setLessonsBookingEnabled(body.lessonsEnabled as boolean)
      : await isLessonsBookingEnabled()

    const whatsappAutoRemindersEnabled = hasWhatsapp
      ? await setWhatsAppAutoRemindersEnabled(body.whatsappAutoRemindersEnabled as boolean)
      : await isWhatsAppAutoRemindersEnabled()

    const lessonBlockedDates = hasBlockedDates
      ? await setLessonBlockedDates(body.lessonBlockedDates as string[])
      : await getLessonBlockedDates()

    return NextResponse.json({
      lessonsEnabled,
      whatsappAutoRemindersEnabled,
      lessonBlockedDates,
      whatsappConfigured: isWhatsAppCloudConfigured(),
    })
  } catch (error) {
    console.error('Failed to update admin settings', error)
    return NextResponse.json({ message: 'Failed to update settings' }, { status: 500 })
  }
}
