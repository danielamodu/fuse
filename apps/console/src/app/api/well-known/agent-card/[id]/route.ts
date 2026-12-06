import { NextResponse, type NextRequest } from 'next/server';
import { sha256Hex } from 'fuse-agent';
import sellerCardJson from '@/lib/seller-agent-card.json';
import { buildSellerAgentCard, getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CANONICAL_SELLER_CARD_RAW = JSON.stringify(sellerCardJson, null, 2);
const CANONICAL_SELLER_CARD_SHA256 = sha256Hex(CANONICAL_SELLER_CARD_RAW);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  if (id === 'fuse-seller') {
    return new NextResponse(CANONICAL_SELLER_CARD_RAW, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=60',
        'x-agent-card-sha256': CANONICAL_SELLER_CARD_SHA256,
      },
    });
  }

  const rt = await getFuseRuntime();
  const origin =
    process.env.FUSE_PUBLIC_URL?.replace(/\/$/, '') ||
    (req.headers.get('host')?.includes('localhost')
      ? new URL(req.url).origin
      : 'https://app.fuse.rent');

  const { card, sha256Hex: cardHash } = buildSellerAgentCard(
    origin,
    id,
    rt.sellerTokenAddress,
    rt.sellerPayTo,
  );

  return NextResponse.json(card, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=60',
      'X-Agent-Card-Sha256': cardHash,
    },
  });
}
