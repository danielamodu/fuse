import { NextRequest, NextResponse } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listCache = new Map<number, { value: unknown; expiresAt: number }>();
const LIST_TTL_MS = 30_000;
const EDGE_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
};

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
      return NextResponse.json({ agent, badge }, { headers: EDGE_CACHE_HEADERS });
    }

    const now = Date.now();
    const cached = listCache.get(limit);
    if (cached && cached.expiresAt > now) {
      return NextResponse.json(cached.value, { headers: EDGE_CACHE_HEADERS });
    }

    const list = await rt.registry.listAgents('testnet', limit);
    listCache.set(limit, { value: list, expiresAt: now + LIST_TTL_MS });
    return NextResponse.json(list, { headers: EDGE_CACHE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Registry lookup failed' },
      { status: 502 },
    );
  }
}
