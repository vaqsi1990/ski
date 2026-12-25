import prisma from '@/lib/prisma'

export const LESSONS_ENABLED_KEY = 'lessonsEnabled'
export const WHATSAPP_AUTO_REMINDERS_ENABLED_KEY = 'whatsappAutoRemindersEnabled'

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
