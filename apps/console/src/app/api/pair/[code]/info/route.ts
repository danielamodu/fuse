import { NextRequest, NextResponse } from 'next/server';
import { getPairingPublicInfo } from '@/lib/pairing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const info = getPairingPublicInfo(code);
  if (!info.found) {
    return NextResponse.json(
      { error: info.expired ? 'Pairing code expired' : 'Pairing code not found' },
      { status: info.expired ? 410 : 404 },
    );
  }
  return NextResponse.json({
    status: info.status,
    targets: info.targets ?? [],
    expiresAt: info.expiresAt,
  });
}
