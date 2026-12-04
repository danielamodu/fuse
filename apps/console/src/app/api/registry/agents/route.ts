import { NextRequest, NextResponse } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest): Promise<Response> {
  const rt = await getFuseRuntime();
  const url = new URL(req.url);
  const tokenAddress = url.searchParams.get('tokenAddress')?.trim();
  const limitRaw = Number(url.searchParams.get('limit') ?? '6');
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 25) : 6;

  try {
    if (tokenAddress) {
      const agent = await rt.registry.agentByTokenAddress(tokenAddress, 'testnet');
      let badge: unknown = null;
      try {
        badge = await rt.registry.checkBadge(tokenAddress, 'testnet');
      } catch {
        // optional
      }
      return NextResponse.json({ agent, badge });
    }

    const list = await rt.registry.listAgents('testnet', limit);
    return NextResponse.json(list);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Registry lookup failed' },
      { status: 502 },
    );
  }
}
