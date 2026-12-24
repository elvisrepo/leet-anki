import { NextResponse, type NextRequest } from 'next/server';
import { hasAppAccess } from '@/lib/app-access';
import { hasTrustedHost, UNTRUSTED_HOST } from '@/lib/trusted-host';

export function proxy(request: NextRequest) {
  if (!hasTrustedHost(request)) return new NextResponse(UNTRUSTED_HOST, { status: 403 });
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
    // Never exempt by file extension: dynamic routes such as /notes/[[...id]] match "/notes/a.png" too.
    '/((?!api/import/?$|_next/static/|_next/image/?$|favicon\\.ico$).*)',
  ],
};
