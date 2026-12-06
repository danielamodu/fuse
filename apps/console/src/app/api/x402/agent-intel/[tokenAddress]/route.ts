import { NextRequest, NextResponse } from 'next/server';
import {
  CONCORDIUM_TESTNET_CAIP2,
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
  type PaymentRequired,
  type PaymentRequirements,
} from 'fuse-agent';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeTokenAddress(raw: string): string {
  const trimmed = decodeURIComponent(raw).trim();
  const dashMatch = trimmed.match(/^(\d+)-(\d+)-(\d+)$/);
  if (dashMatch) {
    return `${dashMatch[1]},${dashMatch[2]}:${dashMatch[3]}`;
  }
  return trimmed;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ tokenAddress: string }> },
): Promise<Response> {
  const { tokenAddress: rawTokenAddress } = await context.params;
  const tokenAddress = normalizeTokenAddress(rawTokenAddress);
  const rt = await getFuseRuntime();
  const reqUrl = new URL(req.url);

  const requestedAmount = reqUrl.searchParams.get('amount') ?? '10000';
  const amount = /^\d+$/.test(requestedAmount) ? requestedAmount : '10000';

  const requirement: PaymentRequirements = {
    scheme: 'exact',
    network: CONCORDIUM_TESTNET_CAIP2,
    asset: 'CCD',
    amount,
    payTo: rt.sellerPayTo,
    maxTimeoutSeconds: 120,
    extra: {
      feePayer: rt.facilitator.sponsorAddress,
      sponsored: true,
      agentTokenAddress: rt.sellerTokenAddress,
    },
  };

  const paymentRequired: PaymentRequired = {
    x402Version: 2,
    error: 'Payment required to access CIS-8004 agent intelligence dossier',
    resource: {
      url: reqUrl.toString(),
      description: `CIS-8004 intelligence dossier for ${tokenAddress}`,
      mimeType: 'application/json',
    },
    accepts: [requirement],
  };

  const paymentSigHeader =
    req.headers.get('payment-signature') ?? req.headers.get('x-payment');

  if (!paymentSigHeader) {
    return NextResponse.json(paymentRequired, {
      status: 402,
      headers: {
        'PAYMENT-REQUIRED': encodePaymentRequiredHeader(paymentRequired),
        'X-Concordium-Agent': rt.sellerTokenAddress,
      },
    });
  }

  let settled;
  try {
    const payload = decodePaymentSignatureHeader(paymentSigHeader);
    const verifyRes = await rt.facilitator.verify(payload, requirement);
    if (!verifyRes.isValid) {
      return NextResponse.json(
        {
          ...paymentRequired,
          error: `Verification failed: ${verifyRes.invalidReason ?? 'invalid_payment'}`,
        },
        {
          status: 402,
          headers: {
            'PAYMENT-REQUIRED': encodePaymentRequiredHeader(paymentRequired),
            'X-Concordium-Agent': rt.sellerTokenAddress,
          },
        },
      );
    }

    settled = await rt.facilitator.settle(payload, requirement);
    if (!settled.success) {
      return NextResponse.json(
        {
          ...paymentRequired,
          error: `Settlement failed: ${settled.errorReason ?? 'settle_error'}`,
        },
        {
          status: 402,
          headers: {
            'PAYMENT-REQUIRED': encodePaymentRequiredHeader(paymentRequired),
            'X-Concordium-Agent': rt.sellerTokenAddress,
          },
        },
      );
    }
  } catch (err) {
    return NextResponse.json(
      {
        ...paymentRequired,
        error: err instanceof Error ? err.message : 'Invalid PAYMENT-SIGNATURE header',
      },
      {
        status: 402,
        headers: {
          'PAYMENT-REQUIRED': encodePaymentRequiredHeader(paymentRequired),
          'X-Concordium-Agent': rt.sellerTokenAddress,
        },
      },
    );
  }

  let registryRecord: Record<string, unknown> | null = null;
  let registryLookupNote = 'Queried live Concordium Testnet CIS-8004 registry';
  try {
    const agent = await rt.registry.agentByTokenAddress(tokenAddress, 'testnet');
    registryRecord = (agent as unknown as Record<string, unknown>) ?? null;
  } catch (err) {
    registryLookupNote = `Registry query note: ${err instanceof Error ? err.message : String(err)}`;
  }

  return NextResponse.json(
    {
      seller: {
        tokenAddress: rt.sellerTokenAddress,
        payTo: rt.sellerPayTo,
        agentCardUrl: `${reqUrl.origin}/api/well-known/agent-card/fuse-seller`,
      },
      settlement: {
        mode: settled.mode,
        txHash: settled.transaction,
        explorerUrl: settled.explorerUrl,
        network: settled.network,
        amount,
        asset: 'CCD',
      },
      dossier: {
        requestedTokenAddress: tokenAddress,
        note: registryLookupNote,
        agent: registryRecord,
      },
      retrievedAt: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'PAYMENT-RESPONSE': encodePaymentResponseHeader(settled),
      },
    },
  );
}
