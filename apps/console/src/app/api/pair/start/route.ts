import { NextRequest, NextResponse } from 'next/server';
import { createPairing } from '@/lib/pairing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function resolvePublicOrigin(req: NextRequest): string {
  const envUrl = process.env.FUSE_PUBLIC_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const forwardedHost = req.headers.get('x-forwarded-host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
  if (forwardedHost) return `${forwardedProto}://${forwardedHost}`;
  return new URL(req.url).origin;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json().catch(() => ({}))) as { targets?: unknown };
  const targets = Array.isArray(body.targets)
    ? body.targets.map((v) => String(v)).filter(Boolean)
    : [];
  const rec = createPairing(targets);
  const origin = resolvePublicOrigin(req);

  return NextResponse.json({
    pairCode: rec.pairCode,
    pairSecret: rec.pairSecret,
    approveUrl: `${origin}/console?pair=${rec.pairCode}`,
    expiresAt: new Date(rec.expiresAtMs).toISOString(),
  });
}
