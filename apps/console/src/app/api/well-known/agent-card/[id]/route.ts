import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { buildSellerAgentCard, getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  const rt = await getFuseRuntime();
  const origin = new URL(req.url).origin;
  const { card, sha256Hex } = buildSellerAgentCard(
    origin,
    id,
    rt.sellerTokenAddress,
    rt.sellerPayTo,
  );

  return NextResponse.json(card, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=60',
      'X-Agent-Card-Sha256': sha256Hex,
    },
  });
}
