import prisma from '@/lib/prisma'
import { BookingStatus, LessonStatus } from '@/app/generated/prisma/enums'
import {
  getWhatsAppReminderSentMap,
  isWhatsAppAutoRemindersEnabled,
  markWhatsAppReminderSent,
} from '@/lib/app-settings'
import {
  addDaysYmd,
  businessDayEnd,
  businessDayStart,
  formatUtcYmd,
  getCurrentTbilisiHour,
  getTodayTbilisiYmd,
  utcDayEnd,
  utcDayStart,
} from '@/lib/date-range'
import { formatEndTime, parseTimeToMinutes } from '@/lib/lesson-clashes'
import { extractLessonTeachers, formatTeacherNames } from '@/lib/lesson-teachers'
import {
  getLessonTypeWord,
  normalizeWhatsAppDigits,
  normalizeWhatsAppLocale,
  type WhatsAppLocale,
} from '@/lib/whatsapp'

export type WhatsAppCloudConfig = {
  accessToken: string
  phoneNumberId: string
  apiVersion: string
  lessonTemplateName: string
  pickupTemplateName: string
  langCodes: Record<WhatsAppLocale, string>
  strict24h: boolean
}

export type WhatsAppReminderItemResult = {
  kind: 'pickup' | 'lesson'
  id: string
  bookingNumber: string
  customer: string
  phone: string
  locale: WhatsAppLocale
  templateName: string
  parameters: string[]
  status: 'sent' | 'dry_run' | 'skipped' | 'failed'
  messageId?: string | null
  error?: string
}

export type WhatsAppRemindersRunResult = {
  ok: boolean
  dryRun: boolean
  force: boolean
  strict24h: boolean
  configured: boolean
  enabled: boolean
  skippedReason?: 'disabled' | 'not_configured'
  todayYmd: string
  tomorrowYmd: string
  currentTbilisiHour: number
  counts: {
    matched: number
    sent: number
    dryRun: number
    skipped: number
    failed: number
  }
  items: WhatsAppReminderItemResult[]
}

export function getWhatsAppCloudConfig(): WhatsAppCloudConfig {
  return {
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN ?? '').trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim(),
    apiVersion: (process.env.WHATSAPP_API_VERSION ?? 'v22.0').trim() || 'v22.0',
    lessonTemplateName:
      (process.env.WHATSAPP_LESSON_TEMPLATE_NAME ?? 'lesson_reminder_24h').trim() ||
      'lesson_reminder_24h',
    pickupTemplateName:
      (process.env.WHATSAPP_PICKUP_TEMPLATE_NAME ?? 'pickup_reminder_24h').trim() ||
      'pickup_reminder_24h',
    langCodes: {
      en: (process.env.WHATSAPP_LANG_EN ?? 'en').trim() || 'en',
      ru: (process.env.WHATSAPP_LANG_RU ?? 'ru').trim() || 'ru',
      ka: (process.env.WHATSAPP_LANG_KA ?? 'ka').trim() || 'ka',
    },
    strict24h: (process.env.WHATSAPP_STRICT_24H ?? '').trim().toLowerCase() === 'true',
  }
}

export function isWhatsAppCloudConfigured(): boolean {
  const cfg = getWhatsAppCloudConfig()
  return Boolean(cfg.accessToken && cfg.phoneNumberId)
}

/** Meta rejects empty strings, newlines, tabs, or >4 consecutive spaces in template body params. */
function sanitizeTemplateParam(value: string | null | undefined, fallback: string): string {
  const cleaned = (value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return cleaned || fallback
}

function guestFallback(locale: WhatsAppLocale): string {
  if (locale === 'ru') return 'гость'
  if (locale === 'ka') return 'სტუმარო'
  return 'Guest'
}

function instructorFallback(locale: WhatsAppLocale): string {
  if (locale === 'ru') return 'уточняется'
  if (locale === 'ka') return 'დაზუსტდება'
  return 'TBA'
}

export async function sendWhatsAppTemplateMessage(params: {
  to: string
  templateName: string
  languageCode: string
  bodyParameters: string[]
}): Promise<{ ok: true; messageId: string | null } | { ok: false; error: string }> {
  const cfg = getWhatsAppCloudConfig()
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    return {
      ok: false,
      error: 'WhatsApp Cloud API credentials are not configured (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).',
    }
  }

  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.to,
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode },
          components: [
            {
              type: 'body',
              parameters: params.bodyParameters.map((text) => ({ type: 'text', text })),
            },
          ],
        },
      }),
    })

    const payload = (await response.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>
      error?: { message?: string; code?: number; error_subcode?: number }
    } | null

    if (!response.ok) {
      const apiMsg = payload?.error?.message || `HTTP ${response.status}`
      const codePart = payload?.error?.code != null ? ` (code ${payload.error.code})` : ''
      return { ok: false, error: `${apiMsg}${codePart}` }
    }

    const messageId = payload?.messages?.[0]?.id ?? null
    return { ok: true, messageId }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling Meta Graph API',
    }
  }
}

export async function runWhatsAppReminders(options?: {
  dryRun?: boolean
  force?: boolean
  now?: Date
}): Promise<WhatsAppRemindersRunResult> {
  const dryRun = Boolean(options?.dryRun)
  const force = Boolean(options?.force)
  const now = options?.now ?? new Date()

  const cfg = getWhatsAppCloudConfig()
  const configured = Boolean(cfg.accessToken && cfg.phoneNumberId)
  const enabled = await isWhatsAppAutoRemindersEnabled()

  const todayYmd = getTodayTbilisiYmd(now)
  const tomorrowYmd = addDaysYmd(todayYmd, 1)
  const currentTbilisiHour = getCurrentTbilisiHour(now)

  const baseResult: WhatsAppRemindersRunResult = {
    ok: true,
    dryRun,
    force,
    strict24h: cfg.strict24h,
    configured,
    enabled,
    todayYmd,
    tomorrowYmd,
    currentTbilisiHour,
    counts: {
      matched: 0,
      sent: 0,
      dryRun: 0,
      skipped: 0,
      failed: 0,
    },
    items: [],
  }

  if (!enabled && !dryRun && !force) {
    return { ...baseResult, skippedReason: 'disabled' }
  }

  if (!configured && !dryRun) {
    return { ...baseResult, ok: false, skippedReason: 'not_configured' }
  }

  const items: WhatsAppReminderItemResult[] = []
  let matched = 0
  let sent = 0
  let dryRunCount = 0
  let skipped = 0
  let failed = 0

  // 1) Confirmed Pickups for tomorrow
  if (force || currentTbilisiHour >= 9) {
    const tomorrowStart = businessDayStart(tomorrowYmd)!
    const tomorrowEnd = businessDayEnd(tomorrowYmd)!

    const pickups = await prisma.booking.findMany({
      where: {
        status: BookingStatus.CONFIRMED,
        startDate: { gte: tomorrowStart, lte: tomorrowEnd },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        bookingNumber: true,
        firstName: true,
        lastName: true,
        phoneNumber: true,
        locale: true,
      },
    })

    const sentPickups = await getWhatsAppReminderSentMap(
      'booking',
      pickups.map((b) => b.id),
    )

    for (const b of pickups) {
      if (sentPickups[b.id]) continue
      matched += 1
      const waLocale = normalizeWhatsAppLocale(b.locale)
      const fullName = `${b.firstName} ${b.lastName}`.trim()
      const digits = normalizeWhatsAppDigits(b.phoneNumber)
      const bodyParameters = [
        sanitizeTemplateParam(fullName, guestFallback(waLocale)),
        sanitizeTemplateParam(b.bookingNumber, '—'),
      ]

      if (!digits) {
        skipped += 1
        items.push({
          kind: 'pickup',
          id: b.id,
          bookingNumber: b.bookingNumber,
          customer: fullName,
          phone: b.phoneNumber,
          locale: waLocale,
          templateName: cfg.pickupTemplateName,
          parameters: bodyParameters,
          status: 'skipped',
          error: 'Invalid phone number',
        })
        continue
      }

      if (dryRun) {
        dryRunCount += 1
        items.push({
          kind: 'pickup',
          id: b.id,
          bookingNumber: b.bookingNumber,
          customer: fullName,
          phone: digits,
          locale: waLocale,
          templateName: cfg.pickupTemplateName,
          parameters: bodyParameters,
          status: 'dry_run',
        })
        continue
      }

      const sendRes = await sendWhatsAppTemplateMessage({
        to: digits,
        templateName: cfg.pickupTemplateName,
        languageCode: cfg.langCodes[waLocale],
        bodyParameters,
      })

      if (sendRes.ok) {
        await markWhatsAppReminderSent('booking', b.id)
        sent += 1
        items.push({
          kind: 'pickup',
          id: b.id,
          bookingNumber: b.bookingNumber,
          customer: fullName,
          phone: digits,
          locale: waLocale,
          templateName: cfg.pickupTemplateName,
          parameters: bodyParameters,
          status: 'sent',
          messageId: sendRes.messageId,
        })
      } else {
        failed += 1
        items.push({
          kind: 'pickup',
          id: b.id,
          bookingNumber: b.bookingNumber,
          customer: fullName,
          phone: digits,
          locale: waLocale,
          templateName: cfg.pickupTemplateName,
          parameters: bodyParameters,
          status: 'failed',
          error: sendRes.error,
        })
      }
    }
  }

  // 2) Confirmed Lessons
  const lessonsStart = utcDayStart(todayYmd)!
  const lessonsEnd = utcDayEnd(tomorrowYmd)!

  const lessons = await prisma.lesson.findMany({
    where: {
      status: LessonStatus.CONFIRMED,
      date: { gte: lessonsStart, lte: lessonsEnd },
    },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    select: {
      id: true,
      bookingNumber: true,
      firstName: true,
      lastName: true,
      phoneNumber: true,
      lessonType: true,
      language: true,
      date: true,
      startTime: true,
      duration: true,
      teacher: {
        select: {
          id: true,
          firstname: true,
          lastname: true,
        },
      },
      lessonTeachers: {
        include: {
          teacher: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  const sentLessons = await getWhatsAppReminderSentMap(
    'lesson',
    lessons.map((l) => l.id),
  )

  for (const l of lessons) {
    if (sentLessons[l.id]) continue
    const lessonYmd = formatUtcYmd(l.date)

    if (cfg.strict24h && !force) {
      const startMin = parseTimeToMinutes(l.startTime)
      const dayStart = businessDayStart(lessonYmd)
      if (startMin === null || !dayStart) continue
      const lessonStartMs = dayStart.getTime() + startMin * 60_000
      const diffMs = lessonStartMs - now.getTime()
      if (diffMs <= 60 * 60 * 1000 || diffMs > 24 * 60 * 60 * 1000) continue
    } else {
      if (lessonYmd !== tomorrowYmd) continue
      if (!force && currentTbilisiHour < 9) continue
    }

    matched += 1
    const waLocale = normalizeWhatsAppLocale(l.language)
    const fullName = `${l.firstName} ${l.lastName}`.trim()
    const digits = normalizeWhatsAppDigits(l.phoneNumber)
    const typeWord = getLessonTypeWord(l.lessonType, waLocale)
    const endTime = formatEndTime(l.startTime, l.duration)
    const timeRange = `${l.startTime}–${endTime} (${lessonYmd})`
    const teacherName = formatTeacherNames(extractLessonTeachers(l)) ?? ''

    const bodyParameters = [
      sanitizeTemplateParam(fullName, guestFallback(waLocale)),
      sanitizeTemplateParam(typeWord, l.lessonType.toLowerCase()),
      sanitizeTemplateParam(timeRange, lessonYmd),
      sanitizeTemplateParam(teacherName, instructorFallback(waLocale)),
      sanitizeTemplateParam(l.bookingNumber, '—'),
    ]

    if (!digits) {
      skipped += 1
      items.push({
        kind: 'lesson',
        id: l.id,
        bookingNumber: l.bookingNumber,
        customer: fullName,
        phone: l.phoneNumber,
        locale: waLocale,
        templateName: cfg.lessonTemplateName,
        parameters: bodyParameters,
        status: 'skipped',
        error: 'Invalid phone number',
      })
      continue
    }

    if (dryRun) {
      dryRunCount += 1
      items.push({
        kind: 'lesson',
        id: l.id,
        bookingNumber: l.bookingNumber,
        customer: fullName,
        phone: digits,
        locale: waLocale,
        templateName: cfg.lessonTemplateName,
        parameters: bodyParameters,
        status: 'dry_run',
      })
      continue
    }

    const sendRes = await sendWhatsAppTemplateMessage({
      to: digits,
      templateName: cfg.lessonTemplateName,
      languageCode: cfg.langCodes[waLocale],
      bodyParameters,
    })

    if (sendRes.ok) {
      await markWhatsAppReminderSent('lesson', l.id)
      sent += 1
      items.push({
        kind: 'lesson',
        id: l.id,
        bookingNumber: l.bookingNumber,
        customer: fullName,
        phone: digits,
        locale: waLocale,
        templateName: cfg.lessonTemplateName,
        parameters: bodyParameters,
        status: 'sent',
        messageId: sendRes.messageId,
      })
    } else {
      failed += 1
      items.push({
        kind: 'lesson',
        id: l.id,
        bookingNumber: l.bookingNumber,
        customer: fullName,
        phone: digits,
        locale: waLocale,
        templateName: cfg.lessonTemplateName,
        parameters: bodyParameters,
        status: 'failed',
        error: sendRes.error,
      })
    }
  }

  return {
    ...baseResult,
    ok: failed === 0,
    counts: {
      matched,
      sent,
      dryRun: dryRunCount,
      skipped,
      failed,
    },
    items,
  }
}
