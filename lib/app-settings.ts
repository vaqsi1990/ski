import prisma from '@/lib/prisma'

export const LESSONS_ENABLED_KEY = 'lessonsEnabled'
export const LESSON_BLOCKED_DATES_KEY = 'lessonBlockedDates'
export const WHATSAPP_AUTO_REMINDERS_ENABLED_KEY = 'whatsappAutoRemindersEnabled'

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/

export function normalizeBlockedDatesList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const unique = new Set<string>()
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = item.trim()
      if (YMD_RE.test(clean)) unique.add(clean)
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b))
}

export function parseBlockedDatesValue(value: string | null | undefined): string[] {
  if (!value) return []
  try {
    return normalizeBlockedDatesList(JSON.parse(value))
  } catch {
    return []
  }
}

export async function getLessonBlockedDates(): Promise<string[]> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: LESSON_BLOCKED_DATES_KEY },
      select: { value: true },
    })
    return parseBlockedDatesValue(row?.value)
  } catch (error) {
    console.error('Failed to read lessonBlockedDates setting, defaulting to []', error)
    return []
  }
}

export async function setLessonBlockedDates(dates: string[]): Promise<string[]> {
  const clean = normalizeBlockedDatesList(dates)
  await prisma.appSetting.upsert({
    where: { key: LESSON_BLOCKED_DATES_KEY },
    update: { value: JSON.stringify(clean) },
    create: { key: LESSON_BLOCKED_DATES_KEY, value: JSON.stringify(clean) },
  })
  return clean
}

export async function isLessonDateBlocked(dateYmd: string): Promise<boolean> {
  if (!YMD_RE.test(dateYmd)) return false
  const blocked = await getLessonBlockedDates()
  return blocked.includes(dateYmd)
}

export type WhatsAppReminderKind = 'booking' | 'lesson'

function reminderSettingKey(kind: WhatsAppReminderKind, id: string): string {
  return `waReminder:${kind}:${id}`
}

export async function isLessonsBookingEnabled(): Promise<boolean> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: LESSONS_ENABLED_KEY },
      select: { value: true },
    })
    return row?.value !== 'false'
  } catch (error) {
    console.error('Failed to read lessonsEnabled setting, defaulting to true', error)
    return true
  }
}

export async function setLessonsBookingEnabled(enabled: boolean): Promise<boolean> {
  await prisma.appSetting.upsert({
    where: { key: LESSONS_ENABLED_KEY },
    update: { value: enabled ? 'true' : 'false' },
    create: { key: LESSONS_ENABLED_KEY, value: enabled ? 'true' : 'false' },
  })
  return enabled
}

export async function isWhatsAppAutoRemindersEnabled(): Promise<boolean> {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: WHATSAPP_AUTO_REMINDERS_ENABLED_KEY },
      select: { value: true },
    })
    return row?.value !== 'false'
  } catch (error) {
    console.error('Failed to read whatsappAutoRemindersEnabled setting, defaulting to true', error)
    return true
  }
}

export async function setWhatsAppAutoRemindersEnabled(enabled: boolean): Promise<boolean> {
  await prisma.appSetting.upsert({
    where: { key: WHATSAPP_AUTO_REMINDERS_ENABLED_KEY },
    update: { value: enabled ? 'true' : 'false' },
    create: { key: WHATSAPP_AUTO_REMINDERS_ENABLED_KEY, value: enabled ? 'true' : 'false' },
  })
  return enabled
}

export async function getWhatsAppReminderSentMap(
  kind: WhatsAppReminderKind,
  ids: string[],
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)))
  if (uniqueIds.length === 0) return {}
  const prefix = `waReminder:${kind}:`
  const keys = uniqueIds.map((id) => reminderSettingKey(kind, id))
  try {
    const rows = await prisma.appSetting.findMany({
      where: { key: { in: keys } },
      select: { key: true, value: true },
    })
    const map: Record<string, string> = {}
    for (const row of rows) {
      if (row.key.startsWith(prefix) && row.value) {
        map[row.key.slice(prefix.length)] = row.value
      }
    }
    return map
  } catch (error) {
    console.error(`Failed to read WhatsApp reminder map for ${kind}`, error)
    return {}
  }
}

export async function markWhatsAppReminderSent(
  kind: WhatsAppReminderKind,
  id: string,
  sentAt: Date = new Date(),
): Promise<string> {
  const iso = sentAt.toISOString()
  const key = reminderSettingKey(kind, id)
  await prisma.appSetting.upsert({
    where: { key },
    update: { value: iso },
    create: { key, value: iso },
  })
  return iso
}
