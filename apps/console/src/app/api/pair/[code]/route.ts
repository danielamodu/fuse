import { NextRequest, NextResponse } from 'next/server';
import { consumeApprovedPairing, getPairingStatus } from '@/lib/pairing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const secret = req.nextUrl.searchParams.get('secret') ?? '';
  const check = getPairingStatus(code, secret);

  if (!check.found || !check.record) {
    return NextResponse.json(
      { error: check.expired ? 'Pairing code expired' : 'Invalid or unknown pairing code' },
      { status: check.expired ? 410 : 404 },
    );
  }

  const rec = check.record;
  if (rec.status === 'APPROVED') {
    const payload = {
      status: 'APPROVED' as const,
      fuseId: rec.fuseId,
      apiKey: rec.apiKey,
      proxyUrl: rec.proxyUrl,
    };
    consumeApprovedPairing(code);
    return NextResponse.json(payload);
  }

  return NextResponse.json({
    status: 'PENDING',
    expiresAt: new Date(rec.expiresAtMs).toISOString(),
  });
}
