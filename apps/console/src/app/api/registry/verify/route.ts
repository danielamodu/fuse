import { NextRequest, NextResponse } from 'next/server';
import type { ExternalReference } from 'fuse-agent';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<Response> {
  const rt = await getFuseRuntime();
  try {
    const body = (await req.json()) as {
      payTo: string;
      agentTokenAddress?: string;
      expectedOrigin?: string;
      externalReference?: ExternalReference;
      bypassCache?: boolean;
    };

    const result = await rt.registry.verifyCounterparty({
      payTo: body.payTo,
      agentTokenAddress: body.agentTokenAddress,
      expectedOrigin: body.expectedOrigin,
      externalReference: body.externalReference,
      network: 'testnet',
      bypassCache: body.bypassCache ?? true,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Verification request failed' },
      { status: 400 },
    );
  }
}
