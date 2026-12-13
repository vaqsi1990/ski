import { NextResponse } from 'next/server'
import {
  ADMIN_SESSION_COOKIE,
  constantTimeEqual,
  createAdminSessionToken,
} from '@/lib/admin-session'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const rate = checkRateLimit(request, 'admin-login', 10, 15 * 60 * 1000)
  if (!rate.allowed) {
    return NextResponse.json(
      { message: 'Too many login attempts. Please wait and try again.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    )
  }

  const body = await request.json().catch(() => null)
  const username = typeof body?.username === 'string' ? body.username : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  const validUser = process.env.BASIC_AUTH_USER
  const validPassword = process.env.BASIC_AUTH_PASSWORD

  const userOk = Boolean(validUser) && constantTimeEqual(username, validUser!)
  const passOk = Boolean(validPassword) && constantTimeEqual(password, validPassword!)

  if (!userOk || !passOk) {
    return NextResponse.json({ message: 'Invalid username or password' }, { status: 401 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set(
    ADMIN_SESSION_COOKIE,
    await createAdminSessionToken(validUser!, validPassword!),
    {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 14,
    },
  )
  return response
}
