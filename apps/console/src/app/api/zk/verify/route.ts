import { NextRequest, NextResponse } from 'next/server';
import type { ZkStatementKind } from 'fuse-agent';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<Response> {
  const rt = await getFuseRuntime();
  try {
    const body = (await req.json()) as {
      statements?: ZkStatementKind[];
      verifiablePresentation?: Record<string, unknown>;
      ttlSeconds?: number;
    };

    const commitment = await rt.zkManager.createHumanZkCommitment({
      statements: body.statements?.length ? body.statements : ['humanity'],
      verifiablePresentation: body.verifiablePresentation,
      ttlSeconds: body.ttlSeconds ?? 24 * 3600,
    });

    return NextResponse.json(commitment);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'ZK commitment verification failed' },
      { status: 400 },
    );
  }
}
