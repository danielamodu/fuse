import { NextRequest, NextResponse } from 'next/server';
import {
  canonicalJson,
  issueFusePolicy,
  randomNonce,
  sha256Hex,
  signCanonical,
  type OperatorAction,
  type OperatorAuthEnvelope,
} from 'fuse-agent';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const rt = await getFuseRuntime();
  return NextResponse.json({
    mode: {
      contract: rt.contractClient.mode,
      facilitator: rt.facilitator.mode,
      signer: rt.x402Signer.mode,
    },
    contractAddress: rt.contractIndex
      ? {
          index: rt.contractIndex,
          subindex: rt.contractSubindex,
          explorerUrl: `https://ccdexplorer.io/testnet/contract/${rt.contractIndex}/${rt.contractSubindex}`,
        }
      : null,
    seller: {
      tokenAddress: rt.sellerTokenAddress,
      payTo: rt.sellerPayTo,
    },
    agentDefault: {
      tokenAddress: process.env.FUSE_AGENT_TOKEN_ADDRESS || '12802,0:1',
      account: rt.x402Signer.senderAddress,
    },
    sandboxOperator: {
      principalAccount: rt.sandboxPrincipalAccount,
      publicKeyHex: rt.sandboxOperatorKeys.publicKeyHex,
    },
  }, {
    headers: {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
    },
  });
}

export async function POST(req: NextRequest): Promise<Response> {
  const rt = await getFuseRuntime();
  try {
    const body = (await req.json()) as
      | {
          kind: 'policy';
          policy: {
            fuseId?: string;
            principalZkCommitment: string;
            agentTokenAddress: string;
            asset: string;
            maxPerTxAmount: string;
            maxTotalBudget: string;
            stepUpThresholdAmount?: string;
            velocityWindow: {
              windowSeconds: number;
              maxTxCount: number;
              maxAmount: string;
            };
            allowedOrigins: string[];
            allowedPathPatterns: string[];
            allowedMethods: string[];
            tripOnScopeViolation?: boolean;
            requireVerifiedCounterparty?: boolean;
            alertWebhookUrl?: string;
            ttlSeconds?: number;
          };
        }
      | {
          kind: 'envelope';
          action: OperatorAction;
          fuseId: string;
          payload: unknown;
        };

    if (body.kind === 'policy') {
      const signedPolicy = issueFusePolicy({
        fuseId: body.policy.fuseId,
        principalAccount: rt.sandboxPrincipalAccount,
        principalPublicKey: rt.sandboxOperatorKeys.publicKeyHex,
        principalPrivateKey: rt.sandboxOperatorKeys.privateKeyHex,
        principalZkCommitment: body.policy.principalZkCommitment,
        agentTokenAddress: body.policy.agentTokenAddress,
        agentAccount: rt.x402Signer.senderAddress,
        network: 'ccd:4221332d34e1694168c2a0c0b3fd0f27',
        asset: body.policy.asset,
        maxPerTxAmount: body.policy.maxPerTxAmount,
        maxTotalBudget: body.policy.maxTotalBudget,
        stepUpThresholdAmount: body.policy.stepUpThresholdAmount,
        velocityWindow: body.policy.velocityWindow,
        allowedOrigins: body.policy.allowedOrigins,
        allowedPathPatterns: body.policy.allowedPathPatterns,
        allowedMethods: body.policy.allowedMethods,
        tripOnScopeViolation: body.policy.tripOnScopeViolation,
        requireVerifiedCounterparty: body.policy.requireVerifiedCounterparty,
        alertWebhookUrl: body.policy.alertWebhookUrl,
        ttlSeconds: body.policy.ttlSeconds ?? 24 * 30 * 3600,
      });

      return NextResponse.json({ signedPolicy });
    }

    const timestamp = new Date().toISOString();
    const nonce = randomNonce(16);
    const payloadHash = sha256Hex(canonicalJson(body.payload));
    const envelopeBody = {
      action: body.action,
      fuseId: body.fuseId,
      timestamp,
      nonce,
      payloadHash,
    };
    const sigHex = signCanonical(envelopeBody, rt.sandboxOperatorKeys.privateKeyHex);
    const envelope: OperatorAuthEnvelope = {
      ...envelopeBody,
      operatorSignature: {
        type: 'ed25519',
        publicKey: rt.sandboxOperatorKeys.publicKeyHex,
        signature: sigHex,
      },
    };

    return NextResponse.json({ envelope });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Sandbox signing failed' },
      { status: 400 },
    );
  }
}
