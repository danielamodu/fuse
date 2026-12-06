import type { NextRequest } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function forwardToHono(req: NextRequest): Promise<Response> {
  const { honoApp, sessionManager } = await getFuseRuntime();
  const url = new URL(req.url);
  const strippedPath = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/';
  const targetUrl = new URL(`${strippedPath}${url.search}`, url.origin);

  if (
    req.method === 'GET' &&
    strippedPath === '/fuses' &&
    !targetUrl.searchParams.has('owner')
  ) {
    const cookieToken = req.cookies.get('fuse_session')?.value;
    const session = sessionManager.verifyToken(cookieToken);
    if (session && session.mode === 'wallet') {
      targetUrl.searchParams.set('owner', session.accountAddress);
    }
  }

  const headers = new Headers(req.headers);
  headers.delete('host');
  headers.delete('content-length');

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  const forwarded = new Request(targetUrl.toString(), {
    method: req.method,
    headers,
    body: body && body.byteLength > 0 ? body : undefined,
  });

  return honoApp.fetch(forwarded);
}

export async function GET(req: NextRequest): Promise<Response> {
  return forwardToHono(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return forwardToHono(req);
}

export async function PUT(req: NextRequest): Promise<Response> {
  return forwardToHono(req);
}

export async function PATCH(req: NextRequest): Promise<Response> {
  return forwardToHono(req);
}

export async function DELETE(req: NextRequest): Promise<Response> {
  return forwardToHono(req);
}

export async function OPTIONS(req: NextRequest): Promise<Response> {
  return forwardToHono(req);
}
