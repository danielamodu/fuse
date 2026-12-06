import { NextRequest, NextResponse } from 'next/server';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { AccountAddress } from '@concordium/web-sdk';
import {
  CONCORDIUM_TESTNET_GRPC_HOST,
  CONCORDIUM_TESTNET_GRPC_PORT,
  type OperatorSignature,
} from 'fuse-agent';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<Response> {
  const { sessionManager } = await getFuseRuntime();
  try {
    const body = (await req.json()) as {
      nonce?: string;
      accountAddress?: string;
      signature?: OperatorSignature;
    };
    if (!body.nonce || !body.accountAddress || !body.signature) {
      return NextResponse.json(
        { error: 'nonce, accountAddress, and signature are required' },
        { status: 400 },
      );
    }

    const host = process.env.CONCORDIUM_GRPC_HOST ?? CONCORDIUM_TESTNET_GRPC_HOST;
    const port = Number(process.env.CONCORDIUM_GRPC_PORT ?? CONCORDIUM_TESTNET_GRPC_PORT);
    const grpc = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl());

    const result = await sessionManager.verifyChallengeAndIssueToken({
      nonce: body.nonce,
      accountAddress: body.accountAddress,
      signature: body.signature,
      accountResolver: {
        async getAccountInfo(address: string) {
          return grpc.getAccountInfo(AccountAddress.fromBase58(address));
        },
      },
    });

    if (!result.ok || !result.token) {
      return NextResponse.json({ error: result.reason || 'Unauthorized' }, { status: 401 });
    }

    const res = NextResponse.json({
      ok: true,
      session: result.session,
    });
    res.cookies.set('fuse_session', result.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Verification failed' },
      { status: 400 },
    );
  }
}
