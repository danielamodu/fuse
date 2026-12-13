import { NextRequest, NextResponse } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json().catch(() => ({}))) as {
    apiKey?: string;
    targets?: string[];
  };
  const apiKey = body.apiKey?.trim() ?? '';

  if (!apiKey) {
    return NextResponse.json({ error: 'apiKey is required' }, { status: 400 });
  }
  if (/^[0-9a-f]{64}$/i.test(apiKey)) {
    return NextResponse.json(
      {
        error:
          'That looks like a Guard ID (64-char hex), not an API key. Copy the fuse_sk_... key from Connect AI -> Your Guard Key.',
      },
      { status: 400 },
    );
  }
  if (!apiKey.startsWith('fuse_sk_')) {
    return NextResponse.json(
      { error: 'Invalid API key format. Guard API keys start with fuse_sk_...' },
      { status: 400 },
    );
  }

  const runtime = await getFuseRuntime();
  const guard = await runtime.store.findFuseByApiKey(apiKey);
  if (!guard) {
    return NextResponse.json(
      { error: 'API key not recognized. Generate a fresh fuse_sk_... key in Fuse Console -> Connect AI.' },
      { status: 401 },
    );
  }

  const targets = Array.isArray(body.targets)
    ? body.targets.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8)
    : [];
  const updated =
    targets.length > 0
      ? await runtime.store.recordLinkedClients(guard.fuseId, targets, 'cli')
      : guard;

  return NextResponse.json({
    ok: true,
    fuseId: updated.fuseId,
    status: updated.status,
    agentTokenAddress: updated.signedPolicy.payload.agentTokenAddress,
    linkedClients: (updated.linkedClients ?? []).map(({ label, linkedAt, mode }) => ({
      label,
      linkedAt,
      mode,
    })),
  });
}
