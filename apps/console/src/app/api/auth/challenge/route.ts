import { NextRequest, NextResponse } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<Response> {
  const { sessionManager } = await getFuseRuntime();
  try {
    const body = (await req.json()) as { accountAddress?: string };
    if (!body.accountAddress) {
      return NextResponse.json({ error: 'accountAddress is required' }, { status: 400 });
    }
    const challenge = sessionManager.createChallenge(body.accountAddress);
    return NextResponse.json(challenge);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create challenge' },
      { status: 400 },
    );
  }
}
