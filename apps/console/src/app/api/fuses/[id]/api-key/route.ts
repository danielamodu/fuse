import { NextRequest, NextResponse } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  const fuseId = decodeURIComponent(id).trim();
  if (!fuseId) {
    return NextResponse.json({ error: 'fuseId is required' }, { status: 400 });
  }

  const runtime = await getFuseRuntime();
  const guard = await runtime.store.getFuse(fuseId);
  if (!guard) {
    return NextResponse.json({ error: 'Guard not found' }, { status: 404 });
  }

  const cookieToken = req.cookies.get('fuse_session')?.value;
  const session = runtime.sessionManager.verifyToken(cookieToken);

  const isWalletOwner =
    session?.mode === 'wallet' &&
    session.accountAddress === guard.signedPolicy.payload.principalAccount;
  const isSandboxOwner =
    session?.mode === 'sandbox' &&
    guard.signedPolicy.payload.principalAccount === runtime.sandboxPrincipalAccount;

  if (!isWalletOwner && !isSandboxOwner) {
    return NextResponse.json(
      { error: 'Sign in with the guard owner Concordium Wallet to create or rotate an API key.' },
      { status: 401 },
    );
  }

  const apiKey = await runtime.store.rotateApiKey(fuseId);
  return NextResponse.json({ ok: true, fuseId, apiKey });
}
