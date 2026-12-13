import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  deriveEd25519KeyPairFromSeed,
  generateEd25519KeyPair,
  generateFuseApiKey,
  hashApiKey,
  sha256Hex,
  signCanonical,
  verifyCanonical,
} from '../packages/fuse/src/core/crypto.js';
import {
  evaluatePaymentQuote,
  evaluatePreRequest,
  issueFusePolicy,
  matchPathPattern,
  verifyFusePolicySignature,
} from '../packages/fuse/src/core/policy.js';
import {
  JsonFileFuseStore,
  MemoryFuseStore,
} from '../packages/fuse/src/core/state-store.js';
import { LocalFuseContractSimulator } from '../packages/fuse/src/contract/fuse-contract.js';
import {
  assertContainsZeroPii,
  ZkAnchorManager,
} from '../packages/fuse/src/core/zk-anchor.js';
import {
  ForensicLedger,
  verifyForensicChain,
} from '../packages/fuse/src/core/forensics.js';
import {
  CONCORDIUM_TESTNET_CAIP2,
  type CounterpartyVerificationResult,
  type OperatorAuthEnvelope,
} from '../packages/fuse/src/core/types.js';

function makeTestPolicy(
  principalKeys = deriveEd25519KeyPairFromSeed('human-operator-seed'),
  overrides: Partial<Parameters<typeof issueFusePolicy>[0]> = {},
) {
  return issueFusePolicy({
    principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
    principalPublicKey: principalKeys.publicKeyHex,
    principalPrivateKey: principalKeys.privateKeyHex,
    principalZkCommitment: sha256Hex('zk-human-commitment-test'),
    agentTokenAddress: 'JyP9TtQC3HCNrTYR3sc2T',
    agentAccount: '3whdieGHx43KKRwQYbC5pAUdmWZ61B7yreNRU9i36MtdCvajR8',
    network: CONCORDIUM_TESTNET_CAIP2,
    asset: 'CCD',
    maxPerTxAmount: '100000',
    maxTotalBudget: '250000',
    velocityWindow: {
      windowSeconds: 60,
      maxTxCount: 2,
      maxAmount: '200000',
    },
    allowedOrigins: ['https://api.verified-seller.test'],
    allowedPathPatterns: ['/api/x402/**'],
    allowedMethods: ['GET', 'POST'],
    tripOnScopeViolation: false,
    ttlSeconds: 3600,
    ...overrides,
  });
}

function makeVerifiedCounterparty(
  payTo = '3sellerAccountAddressForTest1234567890',
): CounterpartyVerificationResult {
  return {
    allowed: true,
    reason: 'Verified CIS-8004 counterparty',
    network: 'testnet',
    payTo,
    agentTokenAddress: 'JyP9TtQC3HCNrTYR3sc2T',
    cardHashMatch: true,
    badgeValid: true,
    active: true,
    checkedAt: new Date().toISOString(),
  };
}

function signOperatorEnvelope(
  action: OperatorAuthEnvelope['action'],
  fuseId: string,
  payload: unknown,
  keys: ReturnType<typeof deriveEd25519KeyPairFromSeed>,
  nonce = `nonce_${Math.random().toString(36).slice(2)}`,
): OperatorAuthEnvelope {
  const timestamp = new Date().toISOString();
  const payloadHash = sha256Hex(canonicalJson(payload));
  const body = { action, fuseId, timestamp, nonce, payloadHash };
  return {
    action,
    fuseId,
    timestamp,
    nonce,
    payloadHash,
    operatorSignature: {
      type: 'ed25519',
      publicKey: keys.publicKeyHex,
      signature: signCanonical(body, keys.privateKeyHex),
    },
  };
}

describe('M2-T1: Core crypto, policy, and atomic state store', () => {
  it('canonicalJson produces identical hashes regardless of key order', () => {
    const a = { z: 1, a: { c: true, b: [3, 2, 1] } };
    const b = { a: { b: [3, 2, 1], c: true }, z: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(sha256Hex(canonicalJson(a))).toBe(sha256Hex(canonicalJson(b)));
  });

  it('signs and verifies policies and rejects 1-byte policy tampering', async () => {
    const keys = generateEd25519KeyPair();
    const signed = makeTestPolicy(keys);
    expect(await verifyFusePolicySignature(signed)).toBe(true);

    const tampered = structuredClone(signed);
    tampered.payload.maxTotalBudget = '999999999';
    expect(await verifyFusePolicySignature(tampered)).toBe(false);
  });

  it('evaluates scope rules with BLOCKED default vs TRIPPED when tripOnScopeViolation=true', async () => {
    const store = new MemoryFuseStore();
    const policy = makeTestPolicy();
    const { state } = await store.createFuse(policy);

    expect(matchPathPattern('/api/x402/agent-intel/123', ['/api/x402/**'])).toBe(true);
    expect(matchPathPattern('/admin/steal', ['/api/x402/**'])).toBe(false);

    const ok = await evaluatePreRequest(state, {
      url: 'https://api.verified-seller.test/api/x402/agent-intel/1',
      method: 'GET',
    });
    expect(ok.allowed).toBe(true);

    const blocked = await evaluatePreRequest(state, {
      url: 'https://evil-attacker.test/api/x402/steal',
      method: 'GET',
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.action).toBe('BLOCK');
    expect(blocked.reasonCode).toBe('SCOPE_ORIGIN_DENIED');

    const strictPolicy = makeTestPolicy(undefined, { tripOnScopeViolation: true });
    const { state: strictState } = await store.createFuse(strictPolicy);
    const tripped = await evaluatePreRequest(strictState, {
      url: 'https://api.verified-seller.test/api/x402/agent-intel/1',
      method: 'DELETE',
    });
    expect(tripped.allowed).toBe(false);
    expect(tripped.action).toBe('TRIP');
    expect(tripped.reasonCode).toBe('SCOPE_METHOD_DENIED');
  });

  it('enforces rolling velocity window eviction and atomic concurrency bounds', async () => {
    const store = new MemoryFuseStore();
    const policy = makeTestPolicy(undefined, {
      maxPerTxAmount: '100000',
      maxTotalBudget: '1000000',
      velocityWindow: {
        windowSeconds: 10,
        maxTxCount: 2,
        maxAmount: '200000',
      },
    });
    const { state } = await store.createFuse(policy);

    const t0 = Date.now();
    const r1 = await store.reserveBudgetAndVelocity(state.fuseId, '100000', t0);
    const r2 = await store.reserveBudgetAndVelocity(state.fuseId, '100000', t0 + 1000);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);

    // 3rd request inside 10s window rejected
    const r3 = await store.reserveBudgetAndVelocity(state.fuseId, '50000', t0 + 2000);
    expect(r3.ok).toBe(false);
    expect(r3.reasonCode).toBe('VELOCITY_TX_LIMIT_EXCEEDED');

    // After 10s window expires, old entries evict cleanly
    const r4 = await store.reserveBudgetAndVelocity(state.fuseId, '50000', t0 + 11_000);
    expect(r4.ok).toBe(true);

    // 10-way concurrent race against a 1-tx remaining budget (100_000 out of 100_000)
    const racePolicy = makeTestPolicy(undefined, {
      maxPerTxAmount: '100000',
      maxTotalBudget: '100000',
      velocityWindow: { windowSeconds: 60, maxTxCount: 20, maxAmount: '1000000' },
    });
    const { state: raceState } = await store.createFuse(racePolicy);
    const attempts = await Promise.all(
      Array.from({ length: 10 }, () =>
        store.reserveBudgetAndVelocity(raceState.fuseId, '100000'),
      ),
    );
    const successes = attempts.filter((a) => a.ok);
    const failures = attempts.filter((a) => !a.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(9);
  });

  it('persists velocity history and state across JsonFileFuseStore restarts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fuse-store-'));
    const dbFile = join(dir, 'fuse-db.json');
    try {
      const store1 = await JsonFileFuseStore.open(dbFile);
      const policy = makeTestPolicy();
      const { state, apiKey } = await store1.createFuse(policy);
      expect(apiKey.startsWith('fuse_sk_')).toBe(true);
      expect(await store1.authenticateApiKey(state.fuseId, apiKey)).toBe(true);
      expect(await store1.authenticateApiKey(state.fuseId, 'fuse_sk_wrong')).toBe(false);

      const res = await store1.reserveBudgetAndVelocity(state.fuseId, '100000');
      expect(res.ok).toBe(true);
      await store1.markSettlementPending(state.fuseId, res.reservation!.reservationId);
      await store1.commitSettlement(state.fuseId, res.reservation!.reservationId, 'tx_abc123');

      // Reopen from disk as a fresh process instance
      const store2 = await JsonFileFuseStore.open(dbFile);
      const loaded = await store2.getFuse(state.fuseId);
      expect(loaded).toBeDefined();
      expect(loaded!.spentAmount).toBe('100000');
      expect(loaded!.velocityEntries).toHaveLength(1);
      expect(loaded!.apiKeyHash).toBe(hashApiKey(apiKey));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('enforces step-up approvals and operator signature replay protection', async () => {
    const humanKeys = deriveEd25519KeyPairFromSeed('human-op');
    const attackerKeys = deriveEd25519KeyPairFromSeed('attacker-op');
    const store = new MemoryFuseStore();
    const policy = makeTestPolicy(humanKeys, {
      stepUpThresholdAmount: '50000',
    });
    const { state } = await store.createFuse(policy);

    const quote = {
      url: 'https://api.verified-seller.test/api/x402/agent-intel/1',
      method: 'GET',
      asset: 'CCD',
      amount: '80000',
      payTo: '3sellerAccountAddressForTest1234567890',
    };
    const cp = makeVerifiedCounterparty(quote.payTo);

    // Requires step-up when > 50_000
    const stepUp = evaluatePaymentQuote(state, quote, cp);
    expect(stepUp.allowed).toBe(false);
    expect(stepUp.action).toBe('STEP_UP');

    const pending = await store.createPendingApproval(state.fuseId, {
      targetUrl: quote.url,
      method: quote.method,
      payTo: quote.payTo,
      asset: quote.asset,
      amount: quote.amount,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    // Attacker signature rejected
    const badEnv = signOperatorEnvelope('approve', state.fuseId, { approvalId: pending.approvalId }, attackerKeys);
    const badAuth = await store.verifyAndRecordOperatorEnvelope(
      state.fuseId,
      badEnv,
      'approve',
      { approvalId: pending.approvalId },
    );
    expect(badAuth.ok).toBe(false);
    expect(badAuth.reasonCode).toBe('UNAUTHORIZED_OPERATOR');

    // Legitimate human signature succeeds once, then replay rejected
    const goodEnv = signOperatorEnvelope('approve', state.fuseId, { approvalId: pending.approvalId }, humanKeys, 'fixed_nonce_1');
    const goodAuth = await store.verifyAndRecordOperatorEnvelope(
      state.fuseId,
      goodEnv,
      'approve',
      { approvalId: pending.approvalId },
    );
    expect(goodAuth.ok).toBe(true);

    const replay = await store.verifyAndRecordOperatorEnvelope(
      state.fuseId,
      goodEnv,
      'approve',
      { approvalId: pending.approvalId },
    );
    expect(replay.ok).toBe(false);
    expect(replay.reasonCode).toBe('OPERATOR_REPLAY_DETECTED');

    await store.approvePendingApproval(state.fuseId, pending.approvalId, humanKeys.publicKeyHex);
    const updatedState = (await store.getFuse(state.fuseId))!;
    const approvedEval = evaluatePaymentQuote(
      updatedState,
      { ...quote, approvalId: pending.approvalId },
      cp,
    );
    expect(approvedEval.allowed).toBe(true);
    expect(approvedEval.action).toBe('SETTLE');

    expect(await store.consumeApprovedApproval(state.fuseId, pending.approvalId)).toBe(true);
    expect(await store.consumeApprovedApproval(state.fuseId, pending.approvalId)).toBe(false);
  });

  it('LocalFuseContractSimulator enforces owner-only kill/reset and proxy trip invariants', async () => {
    const owner = '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB';
    const proxy = '3whdieGHx43KKRwQYbC5pAUdmWZ61B7yreNRU9i36MtdCvajR8';
    const attacker = '4attackerAccountAddress123456789012345678901234';
    const fuseIdHex = sha256Hex('sim-fuse-1');
    const policyHash = sha256Hex('policy-1');
    const sim = new LocalFuseContractSimulator(owner);

    expect(await sim.isActive(fuseIdHex)).toBe(false);
    await sim.registerFuse({
      fuseIdHex,
      cis8004TokenId: 'JyP9TtQC3HCNrTYR3sc2T',
      policyHashHex: policyHash,
      proxyAccount: proxy,
    });
    expect(await sim.isActive(fuseIdHex)).toBe(true);

    // Proxy cannot kill
    await expect(
      sim.killFuse({ fuseIdHex, auditRootHex: '1'.repeat(64), callerAccount: proxy }),
    ).rejects.toThrow('UnauthorizedOwnerOnly');

    // Attacker cannot trip
    await expect(
      sim.tripFuse({
        fuseIdHex,
        reasonCode: 'SPOOF',
        auditRootHex: '2'.repeat(64),
        callerAccount: attacker,
      }),
    ).rejects.toThrow('UnauthorizedOwnerOrProxy');

    // Proxy trips, then owner kills, then proxy cannot overwrite Killed
    await sim.tripFuse({
      fuseIdHex,
      reasonCode: 'COUNTERPARTY_UNVERIFIED',
      auditRootHex: '2'.repeat(64),
      callerAccount: proxy,
    });
    expect(await sim.isActive(fuseIdHex)).toBe(false);

    await sim.killFuse({ fuseIdHex, auditRootHex: '3'.repeat(64), callerAccount: owner });
    await expect(
      sim.tripFuse({
        fuseIdHex,
        reasonCode: 'RETRY',
        auditRootHex: '4'.repeat(64),
        callerAccount: proxy,
      }),
    ).rejects.toThrow('FuseAlreadyKilled');

    await sim.resetFuse({
      fuseIdHex,
      newPolicyHashHex: sha256Hex('policy-2'),
      auditRootHex: '5'.repeat(64),
      callerAccount: owner,
    });
    expect(await sim.isActive(fuseIdHex)).toBe(true);
  });

  it('M2-T3: ZkAnchorManager creates Zero-PII commitments and rejects PII fields', async () => {
    const zk = new ZkAnchorManager();
    const commitment = await zk.createHumanZkCommitment({
      statements: ['humanity', 'age_over_18'],
      verifiablePresentation: {
        type: ['VerifiablePresentation', 'ConcordiumWeb3Id'],
        proof: { created: '2026-12-04T00:00:00Z' },
      },
    });
    expect(commitment.verifierMode).toBe('concordium-wallet-vp');
    expect(zk.verifyCommitment(commitment).valid).toBe(true);
    expect(() => assertContainsZeroPii({ ...commitment, firstName: 'Alice' })).toThrow(
      'PII field "firstName"',
    );
  });

  it('M2-T3: ForensicLedger hash chain verifies cleanly and catches single-byte mutation', async () => {
    const issuerKeys = generateEd25519KeyPair();
    const ledger = new ForensicLedger(issuerKeys);
    const fuseId = sha256Hex('forensic-fuse-1');

    await ledger.append({
      fuseId,
      kind: 'FUSE_CREATED',
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalZkCommitment: sha256Hex('zk-commit'),
      agentTokenAddress: 'JyP9TtQC3HCNrTYR3sc2T',
      network: CONCORDIUM_TESTNET_CAIP2,
      reason: 'Fuse registered',
    });

    await ledger.append({
      fuseId,
      kind: 'SETTLED',
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalZkCommitment: sha256Hex('zk-commit'),
      agentTokenAddress: 'JyP9TtQC3HCNrTYR3sc2T',
      network: CONCORDIUM_TESTNET_CAIP2,
      amount: '10000',
      asset: 'CCD',
      settlementMode: 'local-test',
      paymentTxHash: 'local_tx_1',
    });

    await ledger.append({
      fuseId,
      kind: 'TRIPPED',
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalZkCommitment: sha256Hex('zk-commit'),
      agentTokenAddress: 'JyP9TtQC3HCNrTYR3sc2T',
      network: CONCORDIUM_TESTNET_CAIP2,
      reasonCode: 'COUNTERPARTY_UNVERIFIED',
      reason: 'Blocked spoofed payTo',
    });

    const bundle = await ledger.exportArticle12Bundle(fuseId);
    expect(bundle.standard).toBe('EU_AI_ACT_ARTICLE_12_AND_14');
    expect(bundle.chainVerification.valid).toBe(true);
    expect(bundle.chainVerification.totalEvents).toBe(3);

    // Mutate 1 byte in event #1 amount
    const tampered = structuredClone(bundle.events);
    tampered[1]!.payload.amount = '10001';
    const badCheck = verifyForensicChain(tampered, issuerKeys.publicKeyHex);
    expect(badCheck.valid).toBe(false);
    expect(badCheck.brokenIndex).toBe(1);
  });

  it('MemoryFuseStore records deduplicated linkedClients and preserves them across resetFuse', async () => {
    const store = new MemoryFuseStore();
    const policy = makeTestPolicy();
    const { state } = await store.createFuse(policy);

    await store.recordLinkedClients(state.fuseId, ['Antigravity', 'OpenCode'], 'cli');
    await store.recordLinkedClients(state.fuseId, ['Antigravity', 'Claude Desktop'], 'cli');

    const linked = (await store.getFuse(state.fuseId))!.linkedClients ?? [];
    expect(linked.map((c) => c.label)).toEqual(['Antigravity', 'OpenCode', 'Claude Desktop']);
    expect(linked.every((c) => c.mode === 'cli')).toBe(true);

    const replacement = makeTestPolicy(undefined, {
      fuseId: state.fuseId,
      maxTotalBudget: '1000000',
    });
    await store.resetFuse(state.fuseId, replacement);

    const afterReset = (await store.getFuse(state.fuseId))!.linkedClients ?? [];
    expect(afterReset.map((c) => c.label)).toEqual(['Antigravity', 'OpenCode', 'Claude Desktop']);
  });

  it('MemoryFuseStore issues independent per-client keys and resolves guards by API key', async () => {
    const store = new MemoryFuseStore();
    const policy = makeTestPolicy();
    const { state, apiKey: primaryKey } = await store.createFuse(policy);

    const { apiKey: antigravityKey } = await store.issueClientApiKey(state.fuseId, ['Antigravity'], 'cli');
    const { apiKey: opencodeKey } = await store.issueClientApiKey(state.fuseId, ['OpenCode'], 'cli');

    expect(antigravityKey).not.toBe(opencodeKey);
    expect(await store.authenticateApiKey(state.fuseId, primaryKey)).toBe(true);
    expect(await store.authenticateApiKey(state.fuseId, antigravityKey)).toBe(true);
    expect(await store.authenticateApiKey(state.fuseId, opencodeKey)).toBe(true);

    const resolved = await store.findFuseByApiKey(opencodeKey);
    expect(resolved?.fuseId).toBe(state.fuseId);
    expect(await store.findFuseByApiKey('fuse_sk_nonexistent')).toBeUndefined();
  });
});
