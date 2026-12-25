import prisma from '@/lib/prisma'
import { constantTimeEqual } from '@/lib/admin-session'

export const TOKEN_VERSION_PREFIX = 'instructor_token_v:'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VERSION_REGEX = /^\d+$/

function getSigningSecret(): string | null {
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim()
  if (envSecret) return `${envSecret}\0instructor-schedule-v1`
  const user = process.env.BASIC_AUTH_USER?.trim()
  const password = process.env.BASIC_AUTH_PASSWORD?.trim()
  if (!user && !password) return null
  return `${user ?? ''}\0${password ?? ''}\0instructor-schedule-v1`
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload))
  return Array.from(new Uint8Array(sig))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function getTeacherTokenVersionsMap(): Promise<Map<string, string>> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { startsWith: TOKEN_VERSION_PREFIX } },
    select: { key: true, value: true },
  })
  const map = new Map<string, string>()
  for (const row of rows) {
    const teacherId = row.key.slice(TOKEN_VERSION_PREFIX.length)
    if (teacherId) {
      map.set(teacherId, VERSION_REGEX.test(row.value) ? row.value : '1')
    }
  }
  return map
}

export async function getTeacherTokenVersion(teacherId: string): Promise<string> {
  const row = await prisma.appSetting.findUnique({
    where: { key: `${TOKEN_VERSION_PREFIX}${teacherId}` },
    select: { value: true },
  })
  return row && VERSION_REGEX.test(row.value) ? row.value : '1'
}

export async function rotateTeacherTokenVersion(teacherId: string): Promise<string> {
  const current = await getTeacherTokenVersion(teacherId)
  const next = String((Number.parseInt(current, 10) || 1) + 1)
  await prisma.appSetting.upsert({
    where: { key: `${TOKEN_VERSION_PREFIX}${teacherId}` },
    update: { value: next },
    create: { key: `${TOKEN_VERSION_PREFIX}${teacherId}`, value: next },
  })
  return next
}

export async function createInstructorScheduleToken(
  teacherId: string,
  version?: string,
): Promise<string> {
  const secret = getSigningSecret()
  if (!secret) {
    throw new Error('Instructor schedule signing secret is not configured')
  }
  const v = version && VERSION_REGEX.test(version) ? version : await getTeacherTokenVersion(teacherId)
  const payload = `instructor-schedule:v1:${teacherId}:${v}`
  const sigHex = await signPayload(payload, secret)
  return `${teacherId}.${v}.${sigHex}`
}

export async function verifyInstructorScheduleToken(
  token: string,
): Promise<{ valid: true; teacherId: string } | { valid: false }> {
  if (!token) return { valid: false }
  const secret = getSigningSecret()
  if (!secret) return { valid: false }

  const parts = token.split('.')
  if (parts.length !== 3) return { valid: false }
  const [teacherId, version, sigHex] = parts
  if (!teacherId || !version || !sigHex) return { valid: false }
  if (!UUID_REGEX.test(teacherId)) return { valid: false }
  if (!VERSION_REGEX.test(version)) return { valid: false }
  if (!/^[0-9a-f]{64}$/i.test(sigHex)) return { valid: false }

  const payload = `instructor-schedule:v1:${teacherId}:${version}`
  const expectedSig = await signPayload(payload, secret)
  if (!constantTimeEqual(sigHex.toLowerCase(), expectedSig.toLowerCase())) {
    return { valid: false }
  }

  const activeVersion = await getTeacherTokenVersion(teacherId)
  if (!constantTimeEqual(version, activeVersion)) {
    return { valid: false }
  }

  return { valid: true, teacherId }
}
