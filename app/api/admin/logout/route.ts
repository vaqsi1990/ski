import { NextResponse } from 'next/server'
import {
  ADMIN_SESSION_COOKIE,
  extractCookieFromHeader,
  revokeAdminSession,
} from '@/lib/admin-session'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const token = extractCookieFromHeader(request.headers.get('cookie'), ADMIN_SESSION_COOKIE)
  revokeAdminSession(token)

  const response = NextResponse.json({ ok: true })
  response.cookies.set(ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
  return response
}
