import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').toLowerCase().split(':')[0];
  const { pathname, search } = request.nextUrl;

  if (host === 'app.fuse.rest') {
    if (pathname === '/') {
      const target = request.nextUrl.clone();
      target.pathname = '/console';
      return NextResponse.redirect(target);
    }
    if (pathname === '/docs') {
      return NextResponse.redirect('https://fuse.rest/docs');
    }
    return NextResponse.next();
  }

  if (host === 'fuse.rest' || host === 'www.fuse.rest') {
    if (pathname === '/console' || pathname === '/login') {
      return NextResponse.redirect(`https://app.fuse.rest${pathname}${search}`);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/console', '/login', '/docs'],
};
