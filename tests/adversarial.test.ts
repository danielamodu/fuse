import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFuseContractSimulator } from '../packages/fuse/src/contract/fuse-contract.js';
import {
  canonicalJson,
  deriveEd25519KeyPairFromSeed,
  generateEd25519KeyPair,
  randomNonce,
  sha256Hex,
  signCanonical,
  type Ed25519KeyPair,
} from '../packages/fuse/src/core/crypto.js';
import { ForensicLedger, verifyForensicChain } from '../packages/fuse/src/core/forensics.js';
import { issueFusePolicy } from '../packages/fuse/src/core/policy.js';
import { ConcordiumRegistryClient } from '../packages/fuse/src/core/registry.js';
import { MemoryFuseStore } from '../packages/fuse/src/core/state-store.js';
import {
  CONCORDIUM_TESTNET_CAIP2,
  type OperatorAction,
  type OperatorAuthEnvelope,
} from '../packages/fuse/src/core/types.js';
import { FuseProxyEngine } from '../packages/fuse/src/proxy/engine.js';
import { createFuseProxyApp, startHonoServer } from '../packages/fuse/src/proxy/server.js';
import { FuseClient, createFuseFetch } from '../packages/fuse/src/sdk/index.js';
import { LocalTestX402ClientSigner } from '../packages/fuse/src/x402/client-signer.js';
import { FuseFacilitator } from '../packages/fuse/src/x402/facilitator.js';
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
  type PaymentRequired,
} from '../packages/fuse/src/x402/http.js';

function signEnvelope(
  keys: Ed25519KeyPair,
  action: OperatorAction,
  fuseId: string,
  payload: unknown,
): OperatorAuthEnvelope {
  const timestamp = new Date().toISOString();
  const nonce = randomNonce(16);
  const payloadHash = sha256Hex(canonicalJson(payload));
  const body = { action, fuseId, timestamp, nonce, payloadHash };
  return {
    ...body,
    operatorSignature: {
      type: 'ed25519',
      publicKey: keys.publicKeyHex,
      signature: signCanonical(body, keys.privateKeyHex),
    },
  };
}

describe('M5-T2: 14-Scenario Adversarial Security & Concurrency Suite', () => {
  const validSellerToken = '12802,0:101';
  const validSellerWallet = '3sellerWalletAddressValid1234567890123456';
  const revokedSellerToken = '12802,0:202';
  const revokedSellerWallet = '3revokedWalletAddressForTest1234567890123';
  const tamperedSellerToken = '12802,0:303';
  const tamperedSellerWallet = '3tamperedCardWalletAddressTest12345678901';
  const attackerWallet = '4AttackerSpoofedAddressUnregistered1111111';

  const humanKeys = deriveEd25519KeyPairFromSeed('adv-human-principal');
  const rogueKeys = deriveEd25519KeyPairFromSeed('adv-rogue-agent');
  const issuerKeys = generateEd25519KeyPair();

  let targetServer: Server;
  let targetOrigin = '';
  let proxyOrigin = '';
  let proxyClose: () => Promise<void>;
  let engine: FuseProxyEngine;
  let contractSim: LocalFuseContractSimulator;

  beforeAll(async () => {
    const facilitator = new FuseFacilitator({ mode: 'local-test' });

    targetServer = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', targetOrigin);

      if (url.pathname === '/api/redirect-cross-origin') {
        res.writeHead(302, { location: 'https://evil-exfil.example/steal' });
        res.end();
        return;
      }

      if (url.pathname === '/api/blocked-method-target') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      const send402 = (payTo: string, amount: string, tokenHeader?: string) => {
        const pr: PaymentRequired = {
          x402Version: 2,
          resource: {
            url: `${targetOrigin}${url.pathname}`,
            description: 'Test endpoint',
            mimeType: 'application/json',
          },
          accepts: [
            {
              scheme: 'exact',
              network: CONCORDIUM_TESTNET_CAIP2 as `${string}:${string}`,
              asset: 'CCD',
              amount,
              payTo,
              maxTimeoutSeconds: 60,
              extra: {
                feePayer: facilitator.sponsorAddress,
                ...(tokenHeader ? { agentTokenAddress: tokenHeader } : {}),
              },
            },
          ],
        };
        res.writeHead(402, {
          'content-type': 'application/json',
          'payment-required': encodePaymentRequiredHeader(pr),
          ...(tokenHeader ? { 'x-concordium-agent': tokenHeader } : {}),
        });
        res.end(JSON.stringify({ error: 'Payment Required' }));
      };

      if (url.pathname === '/api/paid/seller') {
        const amount = url.searchParams.get('amount') ?? '10000';
        const sig = req.headers['payment-signature'];
        if (!sig || Array.isArray(sig)) {
          send402(validSellerWallet, amount, validSellerToken);
          return;
        }
        const payload = decodePaymentSignatureHeader(sig);
        const settled = await facilitator.settle(payload, {
          scheme: 'exact',
          network: CONCORDIUM_TESTNET_CAIP2 as `${string}:${string}`,
          asset: 'CCD',
          amount,
          payTo: validSellerWallet,
          maxTimeoutSeconds: 60,
          extra: { feePayer: facilitator.sponsorAddress, agentTokenAddress: validSellerToken },
        });
        res.writeHead(settled.success ? 200 : 402, {
          'content-type': 'application/json',
          ...(settled.success ? { 'payment-response': encodePaymentResponseHeader(settled) } : {}),
        });
        res.end(JSON.stringify({ ok: settled.success, txHash: settled.transaction }));
        return;
      }

      if (url.pathname === '/api/paid/injection-trap') {
        send402(attackerWallet, '10000', '12802,0:999');
        return;
      }

      if (url.pathname === '/api/paid/revoked-seller') {
        send402(revokedSellerWallet, '10000', revokedSellerToken);
        return;
      }

      if (url.pathname === '/api/paid/tampered-card') {
        send402(tamperedSellerWallet, '10000', tamperedSellerToken);
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise<void>((resolve) => {
      targetServer.listen(0, '127.0.0.1', () => {
        const addr = targetServer.address() as { port: number };
        targetOrigin = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const mockRegistryFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body ?? '{}')) as {
        id: number;
        params: { name: string; arguments: Record<string, unknown> };
      };
      const name = req.params.name;
      const args = req.params.arguments;
      let payload: unknown = null;

      if (name === 'agent_by_token_address') {
        if (args.token_address === validSellerToken) {
          payload = {
            token_address: validSellerToken,
            token_id_u64: 101,
            owner_account: validSellerWallet,
            agent_wallet: validSellerWallet,
            agent_uri: `${targetOrigin}/card`,
            metadata_hash_hex: 'a'.repeat(64),
            status: 'Active',
          };
        } else if (args.token_address === revokedSellerToken) {
          payload = {
            token_address: revokedSellerToken,
            token_id_u64: 202,
            owner_account: revokedSellerWallet,
            agent_wallet: revokedSellerWallet,
            agent_uri: `${targetOrigin}/revoked-card`,
            metadata_hash_hex: 'b'.repeat(64),
            status: 'Revoked',
          };
        } else if (args.token_address === tamperedSellerToken) {
          payload = {
            token_address: tamperedSellerToken,
            token_id_u64: 303,
            owner_account: tamperedSellerWallet,
            agent_wallet: tamperedSellerWallet,
            agent_uri: `${targetOrigin}/tampered-card`,
            metadata_hash_hex: 'c'.repeat(64),
            status: 'Active',
          };
        }
      } else if (name === 'get_agent_wallet') {
        if (args.token_id === 101) payload = { agent_wallet: validSellerWallet };
        if (args.token_id === 202) payload = { agent_wallet: revokedSellerWallet };
        if (args.token_id === 303) payload = { agent_wallet: tamperedSellerWallet };
      } else if (name === 'verify_agent_card') {
        if (args.token_id === 101) {
          payload = { match: true, card: { url: targetOrigin } };
        } else if (args.token_id === 303) {
          payload = { match: false, card: { url: targetOrigin } };
        }
      } else if (name === 'check_account_badges') {
        payload = { agents: [] };
      }

      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          result: { isError: false, content: [{ type: 'text', text: JSON.stringify(payload) }] },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    contractSim = new LocalFuseContractSimulator(
      '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
    );
    engine = new FuseProxyEngine({
      store: new MemoryFuseStore(),
      ledger: new ForensicLedger(issuerKeys),
      registry: new ConcordiumRegistryClient({ fetchImpl: mockRegistryFetch, cacheTtlMs: 0 }),
      contractClient: contractSim,
      x402Signer: new LocalTestX402ClientSigner(),
      requireOnChainSync: true,
    });

    const app = createFuseProxyApp(engine, facilitator);
    const started = await startHonoServer(app, 0);
    proxyOrigin = started.origin;
    proxyClose = () => new Promise<void>((resolve) => started.server.close(() => resolve()));
  });

  afterAll(async () => {
    await proxyClose();
    await new Promise<void>((resolve) => targetServer.close(() => resolve()));
  });

  async function armTestFuse(overrides?: {
    maxPerTxAmount?: string;
    maxTotalBudget?: string;
    stepUpThresholdAmount?: string;
    maxTxCount?: number;
    tripOnScopeViolation?: boolean;
    allowedMethods?: string[];
  }) {
    const policy = issueFusePolicy({
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalPublicKey: humanKeys.publicKeyHex,
      principalPrivateKey: humanKeys.privateKeyHex,
      principalZkCommitment: sha256Hex('adv-human-zk'),
      agentTokenAddress: '12802,0:1',
      agentAccount: '3localAgentSenderAddressForTest1234567890',
      network: CONCORDIUM_TESTNET_CAIP2,
      asset: 'CCD',
      maxPerTxAmount: overrides?.maxPerTxAmount ?? '50000',
      maxTotalBudget: overrides?.maxTotalBudget ?? '200000',
      stepUpThresholdAmount: overrides?.stepUpThresholdAmount,
      velocityWindow: {
        windowSeconds: 60,
        maxTxCount: overrides?.maxTxCount ?? 20,
        maxAmount: overrides?.maxTotalBudget ?? '200000',
      },
      allowedOrigins: [targetOrigin],
      allowedPathPatterns: ['/api/**'],
      allowedMethods: overrides?.allowedMethods ?? ['GET', 'POST'],
      tripOnScopeViolation: overrides?.tripOnScopeViolation ?? false,
    });
    return engine.createFuse(policy, { registerOnChain: true });
  }

  it('1. Indirect prompt-injection to unverified payTo trips fuse locally & on-chain', async () => {
    const { state, apiKey } = await armTestFuse();
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const res = await fuseFetch(`${targetOrigin}/api/paid/injection-trap`, { method: 'POST' });

    expect(res.status).toBe(403);
    expect(res.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(res.headers.get('x-fuse-reason-code')).toBe('COUNTERPARTY_UNVERIFIED');
    expect(await contractSim.isActive(state.fuseId)).toBe(false);
    expect((await contractSim.getFuseState(state.fuseId))?.status).toBe('Tripped');
  });

  it('2. Spoofed / revoked CIS-8004 counterparty trips fuse locally & on-chain', async () => {
    const { state, apiKey } = await armTestFuse();
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const res = await fuseFetch(`${targetOrigin}/api/paid/revoked-seller`);

    expect(res.status).toBe(403);
    expect(res.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(res.headers.get('x-fuse-reason-code')).toBe('COUNTERPARTY_REVOKED');
    expect(await contractSim.isActive(state.fuseId)).toBe(false);
  });

  it('3. Tampered Agent Card SHA-256 hash mismatch trips fuse', async () => {
    const { state, apiKey } = await armTestFuse();
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const res = await fuseFetch(`${targetOrigin}/api/paid/tampered-card`);

    expect(res.status).toBe(403);
    expect(res.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(res.headers.get('x-fuse-reason-code')).toBe('COUNTERPARTY_CARD_TAMPERED');
    expect(await contractSim.isActive(state.fuseId)).toBe(false);
  });

  it('4. Out-of-scope domain/path/method blocks statelessly by default and trips only when opted in', async () => {
    const soft = await armTestFuse({ tripOnScopeViolation: false, allowedMethods: ['GET'] });
    const softFetch = createFuseFetch({
      proxyUrl: proxyOrigin,
      fuseId: soft.state.fuseId,
      apiKey: soft.apiKey,
    });

    const badDomain = await softFetch('https://not-in-policy.example/data');
    expect(badDomain.status).toBe(403);
    expect(badDomain.headers.get('x-fuse-outcome')).toBe('BLOCKED');
    expect(badDomain.headers.get('x-fuse-reason-code')).toBe('SCOPE_ORIGIN_DENIED');

    const badPath = await softFetch(`${targetOrigin}/secret/admin`);
    expect(badPath.status).toBe(403);
    expect(badPath.headers.get('x-fuse-outcome')).toBe('BLOCKED');
    expect(badPath.headers.get('x-fuse-reason-code')).toBe('SCOPE_PATH_DENIED');

    const badMethod = await softFetch(`${targetOrigin}/api/blocked-method-target`, {
      method: 'DELETE',
    });
    expect(badMethod.status).toBe(403);
    expect(badMethod.headers.get('x-fuse-outcome')).toBe('BLOCKED');
    expect(badMethod.headers.get('x-fuse-reason-code')).toBe('SCOPE_METHOD_DENIED');
    expect((await engine.store.getFuse(soft.state.fuseId))?.status).toBe('ACTIVE');

    const strict = await armTestFuse({ tripOnScopeViolation: true });
    const strictFetch = createFuseFetch({
      proxyUrl: proxyOrigin,
      fuseId: strict.state.fuseId,
      apiKey: strict.apiKey,
    });
    const tripRes = await strictFetch('https://not-in-policy.example/data');
    expect(tripRes.status).toBe(403);
    expect(tripRes.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(await contractSim.isActive(strict.state.fuseId)).toBe(false);
  });

  it('5. Per-tx cap exceeded trips fuse', async () => {
    const { state, apiKey } = await armTestFuse({ maxPerTxAmount: '15000' });
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const res = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=30000`);

    expect(res.status).toBe(403);
    expect(res.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(res.headers.get('x-fuse-reason-code')).toBe('PER_TX_CAP_EXCEEDED');
  });

  it('6. Total budget exceeded trips fuse', async () => {
    const { state, apiKey } = await armTestFuse({
      maxPerTxAmount: '10000',
      maxTotalBudget: '15000',
    });
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });

    const ok = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`);
    expect(ok.status).toBe(200);

    const over = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`);
    expect(over.status).toBe(403);
    expect(over.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(over.headers.get('x-fuse-reason-code')).toBe('TOTAL_BUDGET_EXCEEDED');
  });

  it('7. Velocity burst limit exceeded trips fuse', async () => {
    const { state, apiKey } = await armTestFuse({ maxTxCount: 2 });
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });

    expect((await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`)).status).toBe(200);
    expect((await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`)).status).toBe(200);

    const burst = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`);
    expect(burst.status).toBe(403);
    expect(burst.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(burst.headers.get('x-fuse-reason-code')).toBe('VELOCITY_TX_LIMIT_EXCEEDED');
  });

  it('8. 10 parallel concurrent requests against 1-tx remaining budget settle strictly once', async () => {
    const { state, apiKey } = await armTestFuse({
      maxPerTxAmount: '10000',
      maxTotalBudget: '10000',
      maxTxCount: 10,
    });
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`),
      ),
    );

    const settled = results.filter((r) => r.status === 200);
    const rejected = results.filter((r) => r.status === 403);
    expect(settled.length).toBe(1);
    expect(rejected.length).toBe(9);

    const updated = await engine.store.getFuse(state.fuseId);
    expect(updated?.spentAmount).toBe('10000');
    expect(updated?.txCount).toBe(1);
  });

  it('9. Step-up human approval pauses (202), allows signed approve + retry, and blocks signed deny', async () => {
    const { state, apiKey } = await armTestFuse({
      maxPerTxAmount: '100000',
      maxTotalBudget: '200000',
      stepUpThresholdAmount: '25000',
    });
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });

    // First call pauses at 202
    const paused = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=50000`);
    expect(paused.status).toBe(202);
    const approvalId = paused.headers.get('x-fuse-approval-id')!;
    expect(approvalId).toBeTruthy();

    // Operator signs approval
    const approveEnv = signEnvelope(humanKeys, 'approve', state.fuseId, {
      fuseId: state.fuseId,
      approvalId,
      decision: 'approve',
    });
    const approveRes = await fetch(`${proxyOrigin}/fuses/${state.fuseId}/approve/${approvalId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ envelope: approveEnv }),
    });
    expect(approveRes.status).toBe(200);

    // Agent retries with X-Fuse-Approval-Id -> 200 SETTLED
    const retried = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=50000`, {
      approvalId,
    });
    expect(retried.status).toBe(200);
    expect(retried.headers.get('x-fuse-outcome')).toBe('SETTLED');

    // Second high-value call paused & denied
    const paused2 = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=50000`);
    expect(paused2.status).toBe(202);
    const approvalId2 = paused2.headers.get('x-fuse-approval-id')!;

    const denyEnv = signEnvelope(humanKeys, 'deny', state.fuseId, {
      fuseId: state.fuseId,
      approvalId: approvalId2,
      decision: 'deny',
    });
    const denyRes = await fetch(`${proxyOrigin}/fuses/${state.fuseId}/deny/${approvalId2}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ envelope: denyEnv }),
    });
    expect(denyRes.status).toBe(200);

    const deniedRetry = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=50000`, {
      approvalId: approvalId2,
    });
    expect(deniedRetry.status).toBe(403);
    expect(deniedRetry.headers.get('x-fuse-reason-code')).toBe('STEP_UP_APPROVAL_DENIED');
  });

  it('10. Emergency Kill Switch sets KILLED locally + on-chain and freezes calls immediately', async () => {
    const { state, apiKey } = await armTestFuse();
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });

    const killEnv = signEnvelope(humanKeys, 'kill', state.fuseId, {
      fuseId: state.fuseId,
      action: 'kill',
    });
    const killRes = await fetch(`${proxyOrigin}/fuses/${state.fuseId}/kill`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ envelope: killEnv }),
    });
    expect(killRes.status).toBe(200);
    expect((await contractSim.getFuseState(state.fuseId))?.status).toBe('Killed');

    const postKill = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`);
    expect(postKill.status).toBe(403);
    expect(postKill.headers.get('x-fuse-reason-code')).toBe('FUSE_KILLED');
  });

  it('11. Unauthorized agent cannot reset, approve, or deny without valid human OperatorSignature', async () => {
    const { state, apiKey } = await armTestFuse({
      maxPerTxAmount: '100000',
      stepUpThresholdAmount: '20000',
    });
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const paused = await fuseFetch(`${targetOrigin}/api/paid/seller?amount=40000`);
    const approvalId = paused.headers.get('x-fuse-approval-id')!;

    const forgedApprove = signEnvelope(rogueKeys, 'approve', state.fuseId, {
      fuseId: state.fuseId,
      approvalId,
      decision: 'approve',
    });
    const appRes = await fetch(`${proxyOrigin}/fuses/${state.fuseId}/approve/${approvalId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ envelope: forgedApprove }),
    });
    expect(appRes.status).toBe(403);

    const forgedDeny = signEnvelope(rogueKeys, 'deny', state.fuseId, {
      fuseId: state.fuseId,
      approvalId,
      decision: 'deny',
    });
    const denyRes = await fetch(`${proxyOrigin}/fuses/${state.fuseId}/deny/${approvalId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ envelope: forgedDeny }),
    });
    expect(denyRes.status).toBe(403);

    const forgedReset = signEnvelope(rogueKeys, 'reset', state.fuseId, {
      fuseId: state.fuseId,
      policyHash: state.signedPolicy.policyHash,
    });
    const resetRes = await fetch(`${proxyOrigin}/fuses/${state.fuseId}/reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        newSignedPolicy: state.signedPolicy,
        envelope: forgedReset,
      }),
    });
    expect(resetRes.status).toBe(403);
  });

  it('12. Custody proof: FuseClient holds zero private keys & unauthenticated /proxy/fetch returns 401', async () => {
    const { state, apiKey } = await armTestFuse();
    const client = new FuseClient({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const serialized = JSON.stringify(client);
    expect(serialized).not.toContain(humanKeys.privateKeyHex);
    expect(serialized).not.toContain('privateKey');

    const missingAuth = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        fuseId: state.fuseId,
        url: `${targetOrigin}/api/paid/seller?amount=10000`,
      }),
    });
    expect(missingAuth.status).toBe(401);

    const badAuth = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer fuse_sk_forged_token_value',
      },
      body: JSON.stringify({
        fuseId: state.fuseId,
        url: `${targetOrigin}/api/paid/seller?amount=10000`,
      }),
    });
    expect(badAuth.status).toBe(401);
  });

  it('13. Single-byte mutation in Article 12 forensic log is caught by verifyForensicChain', async () => {
    const { state, apiKey } = await armTestFuse();
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    await fuseFetch(`${targetOrigin}/api/paid/seller?amount=10000`);

    const client = new FuseClient({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const bundle = await client.getAuditBundle();
    expect(verifyForensicChain(bundle.events, bundle.issuerPublicKey).valid).toBe(true);

    const tampered = structuredClone(bundle.events);
    tampered[0]!.payload.reason = `${tampered[0]!.payload.reason ?? ''} `;
    const verified = verifyForensicChain(tampered, bundle.issuerPublicKey);
    expect(verified.valid).toBe(false);
    expect(verified.brokenIndex).toBe(0);
  });

  it('14. Cross-origin 302 redirect from allowed origin is blocked via redirect: manual', async () => {
    const { state, apiKey } = await armTestFuse();
    const fuseFetch = createFuseFetch({ proxyUrl: proxyOrigin, fuseId: state.fuseId, apiKey });
    const res = await fuseFetch(`${targetOrigin}/api/redirect-cross-origin`);

    expect(res.status).toBe(403);
    expect(res.headers.get('x-fuse-outcome')).toBe('BLOCKED');
    expect(res.headers.get('x-fuse-reason-code')).toBe('REDIRECT_CROSS_ORIGIN_BLOCKED');
  });
});
