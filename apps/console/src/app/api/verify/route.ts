import { NextRequest, NextResponse } from 'next/server';
import { verifyForensicChain } from 'fuse-agent';
import { INJECTION_TRAP_ATTACKER_PAY_TO, getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sanitizeGuard(raw: Awaited<ReturnType<Awaited<ReturnType<typeof getFuseRuntime>>['store']['getFuse']>>) {
  if (!raw) return null;
  const payload = raw.signedPolicy.payload;
  return {
    fuseId: raw.fuseId,
    status: raw.status,
    principalAccount: payload.principalAccount,
    principalZkCommitment: payload.principalZkCommitment,
    agentTokenAddress: payload.agentTokenAddress,
    asset: payload.asset,
    spentAmount: raw.spentAmount,
    reservedAmount: raw.reservedAmount,
    maxPerTxAmount: payload.maxPerTxAmount,
    maxTotalBudget: payload.maxTotalBudget,
    txCount: raw.txCount,
    policyHash: raw.signedPolicy.policyHash,
    tripCode: raw.tripCode ?? null,
    tripReason: raw.tripReason ?? null,
    onChainTxHash: raw.onChainTxHash ?? null,
    onChainTxExplorerUrl: raw.onChainTxHash
      ? `https://ccdexplorer.io/testnet/transaction/${raw.onChainTxHash}`
      : null,
    updatedAt: raw.updatedAt,
    createdAt: raw.createdAt,
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const rt = await getFuseRuntime();
  const publicOrigin =
    process.env.FUSE_PUBLIC_URL?.trim().replace(/\/+$/, '') || new URL(req.url).origin;

  const contractIndex = rt.contractIndex ?? '13230';
  const contractSubindex = rt.contractSubindex ?? '0';
  const contractInfo = {
    index: contractIndex,
    subindex: contractSubindex,
    explorerUrl: `https://ccdexplorer.io/testnet/contract/${contractIndex}/${contractSubindex}`,
  };

  const sellerInfo = {
    tokenAddress: rt.sellerTokenAddress,
    payTo: rt.sellerPayTo,
    agentCardUrl: `${publicOrigin}/api/well-known/agent-card/fuse-seller`,
  };

  const allGuards = await rt.store.listFuses();
  const recentGuards = allGuards
    .slice()
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 6)
    .map((g) => sanitizeGuard(g))
    .filter((g): g is NonNullable<typeof g> => g !== null);

  const requestedFuseId = req.nextUrl.searchParams.get('fuseId')?.trim() || '';
  const autoSelect = req.nextUrl.searchParams.get('auto') === '1';
  const targetFuseId = requestedFuseId || (autoSelect ? recentGuards[0]?.fuseId ?? '' : '');
  const verifyHeaders = {
    'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=15',
  };

  if (!targetFuseId) {
    return NextResponse.json(
      {
        ok: true,
        contract: contractInfo,
        seller: sellerInfo,
        attackerPayTo: INJECTION_TRAP_ATTACKER_PAY_TO,
        recentGuards,
      },
      { headers: verifyHeaders },
    );
  }

  let onChainError: string | null = null;
  const [rawGuard, onChainState, events] = await Promise.all([
    rt.store.getFuse(targetFuseId),
    rt.contractClient.getFuseState(targetFuseId).catch((err) => {
      onChainError = err instanceof Error ? err.message : 'Unable to query Concordium node';
      return null;
    }),
    rt.ledger.listEvents(targetFuseId),
  ]);
  const guard = sanitizeGuard(rawGuard);
  const chainVerification = verifyForensicChain(events, rt.ledger.publicKeyHex);

  const zeroHash = '0'.repeat(64);
  const policyHashMatches = Boolean(
    guard?.policyHash &&
      onChainState?.policyHash &&
      guard.policyHash.toLowerCase() === onChainState.policyHash.toLowerCase(),
  );
  const rootMatchesOnChain = Boolean(
    onChainState?.latestAuditRoot &&
      onChainState.latestAuditRoot !== zeroHash &&
      chainVerification.latestRoot &&
      onChainState.latestAuditRoot.toLowerCase() === chainVerification.latestRoot.toLowerCase(),
  );

  return NextResponse.json(
    {
      ok: true,
      contract: contractInfo,
      seller: sellerInfo,
      attackerPayTo: INJECTION_TRAP_ATTACKER_PAY_TO,
      recentGuards,
      fuseId: targetFuseId,
      guard,
      onChainState,
      onChainError,
      events,
      chainVerification,
      policyHashMatches,
      rootMatchesOnChain,
      issuerPublicKey: rt.ledger.publicKeyHex,
    },
    { headers: verifyHeaders },
  );
}
