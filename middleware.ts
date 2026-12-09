import { NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "@/i18n/routing";
import { ADMIN_SESSION_COOKIE, isValidAdminSession } from "@/lib/admin-session";

const intlMiddleware = createMiddleware(routing);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/admin')) {
    if (pathname === '/api/admin/login' || pathname === '/api/admin/logout') {
      return NextResponse.next();
    }
    const session = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    if (!(await isValidAdminSession(session))) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.next();
  }

  const isAdminPath = /^\/(ka|en|ru)\/admin(\/.*)?$|^\/admin(\/.*)?$/.test(pathname);
  const isLoginPath = /^\/(ka|en|ru)\/admin\/login\/?$/.test(pathname);

  if (pathname === '/' ) {
    const url = request.nextUrl.clone();
    url.pathname = '/en';
    return NextResponse.redirect(url);
  }

  if (isAdminPath && !isLoginPath) {
    const session = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;

    if (!(await isValidAdminSession(session))) {
      const url = request.nextUrl.clone();
      const locale = pathname.match(/^\/(ka|en|ru)(?=\/)/)?.[1] ?? 'en';
      url.pathname = `/${locale}/admin/login`;
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  return intlMiddleware(request);
}


export const config = {
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)', '/api/admin/:path*'],
};
