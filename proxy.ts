import { NextResponse, type NextRequest } from 'next/server';
import { hasAppAccess } from '@/lib/app-access';

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === '/login' || pathname === '/api/desktop/health') return NextResponse.next();

  if (hasAppAccess(request)) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // This endpoint authenticates itself so Next does not clone/buffer its upload.
    '/((?!api/import(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
