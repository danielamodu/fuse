import { NextRequest, NextResponse } from 'next/server';
import { approvePairing, getPairingPublicInfo } from '@/lib/pairing';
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
  let apiKey = body.apiKey?.trim() ?? '';

  if (!fuseId) {
    return NextResponse.json({ error: 'fuseId is required' }, { status: 400 });
  }

  const runtime = await getFuseRuntime();
  const info = getPairingPublicInfo(code);
  const targets = info.targets ?? [];
  let updatedState = await runtime.store.getFuse(fuseId);

  if (apiKey) {
    const validKey = await runtime.store.authenticateApiKey(fuseId, apiKey);
    if (!validKey) {
      return NextResponse.json(
        { error: 'Invalid guard API key — click Approve again without a manual key or create a fresh guard.' },
        { status: 401 },
      );
    }
    if (targets.length > 0) {
      updatedState = await runtime.store.recordLinkedClients(fuseId, targets, 'cli');
    }
  } else {
    if (!updatedState) {
      return NextResponse.json({ error: 'Guard not found' }, { status: 404 });
    }
    const cookieToken = req.cookies.get('fuse_session')?.value;
    const session = runtime.sessionManager.verifyToken(cookieToken);
    if (
      !session ||
      session.mode !== 'wallet' ||
      session.accountAddress !== updatedState.signedPolicy.payload.principalAccount
    ) {
      return NextResponse.json(
        { error: 'Connect your Concordium Wallet (or paste the guard API key) to link this guard.' },
        { status: 401 },
      );
    }
    const issued = await runtime.store.issueClientApiKey(fuseId, targets, 'cli');
    apiKey = issued.apiKey;
    updatedState = issued.state;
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

  return NextResponse.json({
    ok: true,
    pairCode: code.toUpperCase(),
    fuseId,
    apiKey,
    linkedClients: (updatedState?.linkedClients ?? []).map(({ label, linkedAt, mode }) => ({
      label,
      linkedAt,
      mode,
    })),
  });
}
