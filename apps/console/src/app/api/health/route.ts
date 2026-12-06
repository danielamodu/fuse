import { NextResponse } from 'next/server';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const rt = await getFuseRuntime();
  return NextResponse.json({
    ok: true,
    storageMode: rt.storageMode,
    contractMode: rt.contractClient.mode,
    contractIndex: rt.contractIndex ?? '13230',
    contractSubindex: rt.contractSubindex,
    facilitatorMode: rt.facilitator.mode,
    signerMode: rt.x402Signer.mode,
    sellerMode: process.env.FUSE_SELLER_TOKEN_ADDRESS ? 'live-cis8004' : 'sandbox',
    alertsConfigured: rt.alertDispatcher.isConfigured(),
    timestamp: new Date().toISOString(),
  });
}
