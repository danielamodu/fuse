import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ConcordiumFuseContractClient } from '../packages/fuse/src/contract/fuse-contract.js';
import { sha256Hex } from '../packages/fuse/src/core/crypto.js';
import { ConcordiumRegistryClient } from '../packages/fuse/src/core/registry.js';
import { CONCORDIUM_TESTNET_CAIP2 } from '../packages/fuse/src/core/types.js';
import { ConcordiumX402ClientSigner } from '../packages/fuse/src/x402/client-signer.js';
import { FuseFacilitator } from '../packages/fuse/src/x402/facilitator.js';

function loadDotEnv(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

describe('M5-T4: Live Concordium Testnet Proofs', () => {
  beforeAll(() => {
    loadDotEnv();
  });

  it('Proof 1: Deployed contracts/fuse-breaker (<13230,0>) full on-chain lifecycle on Testnet', {
    timeout: 120_000,
  }, async () => {
    const contractIndex = process.env.CONCORDIUM_FUSE_CONTRACT_INDEX;
    const operatorAddr = process.env.CONCORDIUM_OPERATOR_ADDRESS;
    const operatorKey = process.env.CONCORDIUM_OPERATOR_PRIVATE_KEY;

    expect(contractIndex, 'CONCORDIUM_FUSE_CONTRACT_INDEX required').toBeTruthy();
    expect(operatorAddr, 'CONCORDIUM_OPERATOR_ADDRESS required').toBeTruthy();
    expect(operatorKey, 'CONCORDIUM_OPERATOR_PRIVATE_KEY required').toBeTruthy();

    const client = new ConcordiumFuseContractClient({
      contractIndex: BigInt(contractIndex!),
      contractSubindex: BigInt(process.env.CONCORDIUM_FUSE_CONTRACT_SUBINDEX || '0'),
      signerAccount: operatorAddr!,
      signerPrivateKey: operatorKey!,
    });

    const fuseId = sha256Hex(`live-testnet-fuse-${Date.now()}`);
    const policyHash = sha256Hex(`live-testnet-policy-${Date.now()}`);
    const auditRoot1 = sha256Hex(`audit-root-1-${Date.now()}`);
    const auditRoot2 = sha256Hex(`audit-root-2-${Date.now()}`);
    const auditRoot3 = sha256Hex(`audit-root-3-${Date.now()}`);

    const reg = await client.registerFuse({
      fuseIdHex: fuseId,
      cis8004TokenId: '12802,0:1',
      policyHashHex: policyHash,
      proxyAccount: operatorAddr!,
    });
    expect(reg.txHash).toMatch(/^[0-9a-f]{64}$/i);
    expect(reg.explorerUrl).toBe(`https://ccdexplorer.io/testnet/transaction/${reg.txHash}`);
    expect(await client.isActive(fuseId)).toBe(true);

    const trip = await client.tripFuse({
      fuseIdHex: fuseId,
      reasonCode: 'COUNTERPARTY_UNVERIFIED',
      auditRootHex: auditRoot1,
    });
    expect(trip.txHash).toMatch(/^[0-9a-f]{64}$/i);
    expect(await client.isActive(fuseId)).toBe(false);

    const anchor = await client.anchorAuditRoot({
      fuseIdHex: fuseId,
      auditRootHex: auditRoot2,
      eventCount: 3,
    });
    expect(anchor.txHash).toMatch(/^[0-9a-f]{64}$/i);

    const kill = await client.killFuse({
      fuseIdHex: fuseId,
      auditRootHex: auditRoot3,
    });
    expect(kill.txHash).toMatch(/^[0-9a-f]{64}$/i);

    const state = await client.getFuseState(fuseId);
    expect(state?.status).toBe('Killed');
    expect(state?.latestAuditRoot).toBe(auditRoot3);
    expect(state?.policyHash).toBe(policyHash);

    console.log(
      '[PROOF 1 CONTRACT]',
      JSON.stringify({
        contract: `<${contractIndex},0>`,
        fuseId,
        register: reg.explorerUrl,
        trip: trip.explorerUrl,
        anchor: anchor.explorerUrl,
        kill: kill.explorerUrl,
      }),
    );
  });

  it('Proof 2: Live Concordium Testnet CIS-8004 Registry MCP query', {
    timeout: 30_000,
  }, async () => {
    const registry = new ConcordiumRegistryClient({ cacheTtlMs: 0 });
    const list = await registry.listAgents('testnet', 5);
    expect(list.total).toBeGreaterThan(100);
    expect(Array.isArray(list.agents)).toBe(true);
    expect(list.agents!.length).toBeGreaterThan(0);

    const first = list.agents![0]!;
    const walletRes = await registry.getAgentWallet(Number(first.token_id ?? 0), 'testnet');
    expect(walletRes).toBeTruthy();

    const cardRes = await registry.verifyAgentCard(Number(first.token_id ?? 0), 'testnet', false);
    expect(cardRes).toBeTruthy();

    const badgeRes = await registry.checkBadge(first.owner_account!, 'testnet');
    expect(badgeRes).toBeTruthy();

    console.log(
      '[PROOF 2 REGISTRY]',
      JSON.stringify({
        totalAgents: list.total,
        sampleCount: list.agents!.length,
        tokenId: first.token_id,
        ownerAccount: first.owner_account,
        agentWallet: walletRes.agent_wallet,
        cardUri: cardRes.on_chain_uri,
        badgeValid: badgeRes.badge_valid ?? badgeRes.agent?.badge_valid ?? null,
      }),
    );
  });

  it('Proof 3: Live gasless @x402/concordium sponsored settlement on Testnet', {
    timeout: 120_000,
  }, async () => {
    const agentAddr = process.env.CONCORDIUM_AGENT_ADDRESS;
    const agentKey = process.env.CONCORDIUM_AGENT_PRIVATE_KEY;
    const sponsorAddr = process.env.CONCORDIUM_SPONSOR_ADDRESS;
    const sponsorKey = process.env.CONCORDIUM_SPONSOR_PRIVATE_KEY;
    const sellerPayTo = process.env.FUSE_SELLER_PAY_TO;

    expect(agentAddr).toBeTruthy();
    expect(agentKey).toBeTruthy();
    expect(sponsorAddr).toBeTruthy();
    expect(sponsorKey).toBeTruthy();
    expect(sellerPayTo).toBeTruthy();

    const signer = new ConcordiumX402ClientSigner(agentAddr!, agentKey!);
    const facilitator = new FuseFacilitator({
      mode: 'testnet',
      network: CONCORDIUM_TESTNET_CAIP2,
      sponsorAddress: sponsorAddr!,
      sponsorPrivateKey: sponsorKey!,
      requireFinalization: true,
    });

    const requirements = {
      scheme: 'exact' as const,
      network: CONCORDIUM_TESTNET_CAIP2 as `${string}:${string}`,
      asset: 'CCD',
      amount: '10000', // 0.01 CCD
      payTo: sellerPayTo!,
      maxTimeoutSeconds: 120,
      extra: {
        feePayer: sponsorAddr!,
        sponsored: true,
      },
    };

    const paymentPayload = await signer.createPaymentPayload(requirements, {
      url: 'https://fuse.concordium.local/api/x402/agent-intel/12802,0:1',
      description: 'Live Testnet x402 sponsored proof',
      mimeType: 'application/json',
    });

    const verified = await facilitator.verify(paymentPayload, requirements);
    expect(verified.isValid, verified.invalidReason).toBe(true);

    const settled = await facilitator.settle(paymentPayload, requirements);
    expect(settled.success, settled.errorReason).toBe(true);
    expect(settled.mode).toBe('testnet');
    expect(settled.transaction).toMatch(/^[0-9a-f]{64}$/i);
    expect(settled.explorerUrl).toBe(
      `https://ccdexplorer.io/testnet/transaction/${settled.transaction}`,
    );

    console.log(
      '[PROOF 3 X402]',
      JSON.stringify({
        sender: agentAddr,
        sponsor: sponsorAddr,
        payTo: sellerPayTo,
        amount: requirements.amount,
        txHash: settled.transaction,
        explorerUrl: settled.explorerUrl,
      }),
    );
  });
});
