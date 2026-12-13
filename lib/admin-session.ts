import { NextResponse } from 'next/server'

export const ADMIN_SESSION_COOKIE = 'admin_session'
export const ADMIN_SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000

const revokedSessions = new Map<string, number>()

export function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0
    const codeB = i < b.length ? b.charCodeAt(i) : 0
    diff |= codeA ^ codeB
  }
  return diff === 0
}

function getSigningSecret(user: string, password: string): string {
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim()
  if (envSecret) return envSecret
  return `${user}\0${password}\0ski-admin-hmac-v2`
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

function randomNonceHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function pruneRevokedSessions(now: number): void {
  if (revokedSessions.size === 0) return
  for (const [token, exp] of revokedSessions.entries()) {
    if (exp <= now) {
      revokedSessions.delete(token)
    }
  }
}

export async function createAdminSessionToken(
  user: string,
  password: string,
  ttlMs = ADMIN_SESSION_TTL_MS,
): Promise<string> {
  const expMs = Date.now() + ttlMs
  const nonce = randomNonceHex(16)
  const payload = `v2.${user}.${expMs}.${nonce}`
  const sigHex = await signPayload(payload, getSigningSecret(user, password))
  return `${expMs}.${nonce}.${sigHex}`
}

export const adminSessionToken = createAdminSessionToken

export function revokeAdminSession(session: string | undefined): void {
  if (!session) return
  const now = Date.now()
  pruneRevokedSessions(now)
  const parts = session.split('.')
  const expMs = Number(parts[0])
  const expiresAt = Number.isFinite(expMs) && expMs > now ? expMs : now + ADMIN_SESSION_TTL_MS
  revokedSessions.set(session, expiresAt)
}

export async function isValidAdminSession(session: string | undefined): Promise<boolean> {
  if (!session) return false
  const now = Date.now()
  pruneRevokedSessions(now)
  if (revokedSessions.has(session)) return false

  const user = process.env.BASIC_AUTH_USER
  const password = process.env.BASIC_AUTH_PASSWORD
  if (!user || !password) return false

  const parts = session.split('.')
  if (parts.length !== 3) return false
  const [expStr, nonce, sigHex] = parts
  if (!expStr || !nonce || !sigHex) return false

  const expMs = Number(expStr)
  if (!Number.isFinite(expMs) || expMs <= now) return false

  const payload = `v2.${user}.${expStr}.${nonce}`
  const expectedSig = await signPayload(payload, getSigningSecret(user, password))
  return constantTimeEqual(sigHex, expectedSig)
}

export function extractCookieFromHeader(
  cookieHeader: string | null,
  name: string,
): string | undefined {
  if (!cookieHeader) return undefined
  const parts = cookieHeader.split(';')
  for (const part of parts) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    if (key === name) {
      const rawVal = part.slice(idx + 1).trim()
      try {
        return decodeURIComponent(rawVal)
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

export async function requireAdminSession(request: Request): Promise<Response | null> {
  const token = extractCookieFromHeader(request.headers.get('cookie'), ADMIN_SESSION_COOKIE)
  if (!(await isValidAdminSession(token))) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
  }
  return null
}
