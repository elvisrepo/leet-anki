import { NextResponse, type NextRequest } from 'next/server';

const PASS_COOKIE = 'leet_anki_pass';

export function proxy(request: NextRequest) {
  const passcode = process.env.APP_PASSCODE;
  if (!passcode) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (pathname === '/login' || pathname === '/api/reminders/send') return NextResponse.next();

  if (request.cookies.get(PASS_COOKIE)?.value === passcode) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
