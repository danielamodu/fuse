import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').toLowerCase().split(':')[0];
  const { pathname, search } = request.nextUrl;

  const isAppHost = host === 'app.fuse.rent' || host === 'app.fuse.rest';
  const isDocsHost = host === 'docs.fuse.rent' || host === 'docs.fuse.rest';
  const isRootHost =
    host === 'fuse.rent' ||
    host === 'www.fuse.rent' ||
    host === 'fuse.rest' ||
    host === 'www.fuse.rest';
  const rootDomain = host.replace(/^(app|docs|www)\./, '');

  if (isDocsHost) {
    if (pathname === '/') {
      const target = request.nextUrl.clone();
      target.pathname = '/docs';
      return NextResponse.rewrite(target);
    }
    if (pathname === '/console' || pathname === '/login') {
      return NextResponse.redirect(`https://app.${rootDomain}${pathname}${search}`);
    }
    if (pathname === '/changelog') {
      return NextResponse.redirect(`https://${rootDomain}${pathname}`, 308);
    }
    return NextResponse.next();
  }

  if (isAppHost) {
    if (pathname === '/') {
      if (request.cookies.get('fuse_logged_in')?.value === '1') {
        const target = request.nextUrl.clone();
        target.pathname = '/console';
        return NextResponse.redirect(target);
      }
      return NextResponse.redirect(`https://${rootDomain}`);
    }
    if (pathname === '/docs') {
      return NextResponse.redirect(`https://docs.${rootDomain}`);
    }
    if (pathname === '/changelog') {
      return NextResponse.redirect(`https://${rootDomain}${pathname}`, 308);
    }
    return NextResponse.next();
  }

  if (isRootHost) {
    if (pathname === '/console' || pathname === '/login') {
      return NextResponse.redirect(`https://app.${rootDomain}${pathname}${search}`);
    }
    if (pathname === '/docs') {
      return NextResponse.redirect(`https://docs.${rootDomain}`);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/console', '/login', '/docs', '/changelog'],
};
