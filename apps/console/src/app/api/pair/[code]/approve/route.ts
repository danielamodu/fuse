import { NextRequest, NextResponse } from 'next/server';
import { approvePairing } from '@/lib/pairing';
import { getFuseRuntime } from '@/lib/runtime';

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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    fuseId?: string;
    apiKey?: string;
  };
  const fuseId = body.fuseId?.trim() ?? '';
  const apiKey = body.apiKey?.trim() ?? '';

  if (!fuseId || !apiKey) {
    return NextResponse.json({ error: 'fuseId and apiKey are required' }, { status: 400 });
  }

  const runtime = await getFuseRuntime();
  const validKey = await runtime.store.authenticateApiKey(fuseId, apiKey);
  if (!validKey) {
    return NextResponse.json(
      { error: 'Invalid guard credentials — create a fresh guard or paste its API key.' },
      { status: 401 },
    );
  }

  const origin = resolvePublicOrigin(req);
  const approved = approvePairing(code, {
    fuseId,
    apiKey,
    proxyUrl: `${origin}/api`,
  });

  if (!approved) {
    return NextResponse.json(
      { error: 'Pairing code expired or not found. Re-run `npx fuse-agent`.' },
      { status: 410 },
    );
  }

  return NextResponse.json({ ok: true, pairCode: code.toUpperCase(), fuseId });
}
