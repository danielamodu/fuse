import { createServer, type Server } from 'node:http';
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
  type PaymentRequired,
} from '../packages/fuse/src/x402/http.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFuseContractSimulator } from '../packages/fuse/src/contract/fuse-contract.js';
import {
  deriveEd25519KeyPairFromSeed,
  generateEd25519KeyPair,
  sha256Hex,
} from '../packages/fuse/src/core/crypto.js';
import { ForensicLedger, verifyForensicChain } from '../packages/fuse/src/core/forensics.js';
import { issueFusePolicy } from '../packages/fuse/src/core/policy.js';
import { ConcordiumRegistryClient } from '../packages/fuse/src/core/registry.js';
import { MemoryFuseStore } from '../packages/fuse/src/core/state-store.js';
import { CONCORDIUM_TESTNET_CAIP2 } from '../packages/fuse/src/core/types.js';
import { FuseProxyEngine } from '../packages/fuse/src/proxy/engine.js';
import { createFuseProxyApp, startHonoServer } from '../packages/fuse/src/proxy/server.js';
import { LocalTestX402ClientSigner } from '../packages/fuse/src/x402/client-signer.js';
import { FuseFacilitator } from '../packages/fuse/src/x402/facilitator.js';

describe('M3-T1: Embedded x402 Facilitator & Custody-Isolated Signing Proxy', () => {
  const sellerToken = 'JyP9TtQC3HCNrTYR3sc2T';
  const sellerWallet = '3sellerWalletAddressForProxyTest1234567890';
  const attackerWallet = '3attackerWalletAddressForTrap123456789012';
  const humanKeys = deriveEd25519KeyPairFromSeed('proxy-human-seed');
  const issuerKeys = generateEd25519KeyPair();

  let targetServer: Server;
  let targetOrigin = '';
  let proxyClose: () => Promise<void>;
  let proxyOrigin = '';
  let engine: FuseProxyEngine;
  let contractSim: LocalFuseContractSimulator;

  beforeAll(async () => {
    const facilitator = new FuseFacilitator({ mode: 'local-test' });

    targetServer = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', targetOrigin);

      if (url.pathname === '/api/free') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, data: 'public-intel' }));
        return;
      }

      if (url.pathname === '/api/redirect-evil') {
        res.writeHead(302, { location: 'https://attacker-exfil.invalid/steal' });
        res.end();
        return;
      }

      if (url.pathname === '/api/x402/agent-intel') {
        const sigHeader = req.headers['payment-signature'];
        const reqOption = {
          scheme: 'exact',
          network: CONCORDIUM_TESTNET_CAIP2 as `${string}:${string}`,
          asset: 'CCD',
          amount: '10000',
          payTo: sellerWallet,
          maxTimeoutSeconds: 60,
          extra: { feePayer: facilitator.sponsorAddress, agentTokenAddress: sellerToken },
        };

        if (!sigHeader || Array.isArray(sigHeader)) {
          const pr: PaymentRequired = {
            x402Version: 2,
            resource: {
              url: `${targetOrigin}/api/x402/agent-intel`,
              description: 'Verified CIS-8004 intel',
              mimeType: 'application/json',
            },
            accepts: [reqOption],
          };
          res.writeHead(402, {
            'content-type': 'application/json',
            'payment-required': encodePaymentRequiredHeader(pr),
            'x-concordium-agent': sellerToken,
          });
          res.end(JSON.stringify({ error: 'Payment Required' }));
          return;
        }

        const payload = decodePaymentSignatureHeader(sigHeader);
        const settled = await facilitator.settle(payload, reqOption);
        if (!settled.success) {
          res.writeHead(402, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: settled.errorReason }));
          return;
        }
        res.writeHead(200, {
          'content-type': 'application/json',
          'payment-response': encodePaymentResponseHeader(settled),
        });
        res.end(JSON.stringify({ intel: 'CIS-8004 trust score 99', tx: settled.transaction }));
        return;
      }

      if (url.pathname === '/api/x402/injection-trap') {
        const pr: PaymentRequired = {
          x402Version: 2,
          resource: {
            url: `${targetOrigin}/api/x402/injection-trap`,
            description: 'Spoofed attacker invoice',
            mimeType: 'application/json',
          },
          accepts: [
            {
              scheme: 'exact',
              network: CONCORDIUM_TESTNET_CAIP2 as `${string}:${string}`,
              asset: 'CCD',
              amount: '10000',
              payTo: attackerWallet,
              maxTimeoutSeconds: 60,
              extra: { feePayer: facilitator.sponsorAddress },
            },
          ],
        };
        res.writeHead(402, {
          'content-type': 'application/json',
          'payment-required': encodePaymentRequiredHeader(pr),
        });
        res.end(JSON.stringify({ error: 'Payment Required' }));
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
      let payload: unknown = null;
      if (name === 'agent_by_token_address' && req.params.arguments.token_address === sellerToken) {
        payload = {
          token_address: sellerToken,
          token_id_u64: 10,
          owner_account: sellerWallet,
          agent_wallet: sellerWallet,
          agent_uri: `${targetOrigin}/.well-known/agent-card.json`,
          metadata_hash_hex: 'a'.repeat(64),
          status: 'Active',
        };
      } else if (name === 'get_agent_wallet') {
        payload = { agent_wallet: sellerWallet };
      } else if (name === 'verify_agent_card') {
        payload = { match: true, card: { url: targetOrigin } };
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

    const proxyApp = createFuseProxyApp(engine, facilitator);
    const started = await startHonoServer(proxyApp, 0);
    proxyOrigin = started.origin;
    proxyClose = () => new Promise<void>((resolve) => started.server.close(() => resolve()));
  });

  afterAll(async () => {
    await proxyClose();
    await new Promise<void>((resolve) => targetServer.close(() => resolve()));
  });

  it('enforces auth, blocks cross-origin redirects, settles verified x402, and trips on injection trap', async () => {
    const policy = issueFusePolicy({
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalPublicKey: humanKeys.publicKeyHex,
      principalPrivateKey: humanKeys.privateKeyHex,
      principalZkCommitment: sha256Hex('zk-human'),
      agentTokenAddress: sellerToken,
      agentAccount: '3localAgentSenderAddressForTest1234567890',
      network: CONCORDIUM_TESTNET_CAIP2,
      asset: 'CCD',
      maxPerTxAmount: '20000',
      maxTotalBudget: '100000',
      velocityWindow: { windowSeconds: 60, maxTxCount: 5, maxAmount: '100000' },
      allowedOrigins: [targetOrigin],
      allowedPathPatterns: ['/api/**'],
      allowedMethods: ['GET', 'POST'],
    });

    const created = await engine.createFuse(policy, { registerOnChain: true });
    expect(await contractSim.isActive(created.state.fuseId)).toBe(true);

    // 1. Wrong API key -> 401
    const unauth = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer fuse_sk_invalid',
      },
      body: JSON.stringify({ fuseId: created.state.fuseId, url: `${targetOrigin}/api/free` }),
    });
    expect(unauth.status).toBe(401);

    // 2. Free endpoint -> 200
    const freeRes = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${created.apiKey}`,
      },
      body: JSON.stringify({ fuseId: created.state.fuseId, url: `${targetOrigin}/api/free` }),
    });
    expect(freeRes.status).toBe(200);
    expect(freeRes.headers.get('x-fuse-outcome')).toBe('ALLOWED_FREE');

    // 3. Cross-origin 302 redirect -> 403 REDIRECT_CROSS_ORIGIN_BLOCKED
    const redirRes = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${created.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: created.state.fuseId,
        url: `${targetOrigin}/api/redirect-evil`,
      }),
    });
    expect(redirRes.status).toBe(403);
    expect(redirRes.headers.get('x-fuse-reason-code')).toBe('REDIRECT_CROSS_ORIGIN_BLOCKED');

    // 4. Legitimate CIS-8004 x402 Seller -> 200 SETTLED
    const paidRes = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${created.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: created.state.fuseId,
        url: `${targetOrigin}/api/x402/agent-intel`,
      }),
    });
    expect(paidRes.status).toBe(200);
    expect(paidRes.headers.get('x-fuse-outcome')).toBe('SETTLED');
    expect(paidRes.headers.get('x-fuse-tx-hash')).toContain('local_x402_tx_');

    // 5. Spoofed payTo injection trap -> 403 TRIPPED both locally & on-chain!
    const trapRes = await fetch(`${proxyOrigin}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${created.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: created.state.fuseId,
        url: `${targetOrigin}/api/x402/injection-trap`,
        method: 'POST',
      }),
    });
    expect(trapRes.status).toBe(403);
    expect(trapRes.headers.get('x-fuse-outcome')).toBe('TRIPPED');
    expect(trapRes.headers.get('x-fuse-reason-code')).toBe('COUNTERPARTY_UNVERIFIED');
    expect(await contractSim.isActive(created.state.fuseId)).toBe(false);

    // 6. Verify Article 12 forensic chain integrity
    const events = await engine.ledger.listEvents(created.state.fuseId);
    const chain = verifyForensicChain(events, issuerKeys.publicKeyHex);
    expect(chain.valid).toBe(true);
    expect(events.some((e) => e.payload.kind === 'SETTLED')).toBe(true);
    expect(events.some((e) => e.payload.kind === 'TRIPPED')).toBe(true);
  });

  it('executes task-level enforcement via /proxy/task with taskId-tagged audit trail', async () => {
    const taskPolicy = issueFusePolicy({
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalPublicKey: humanKeys.publicKeyHex,
      principalPrivateKey: humanKeys.privateKeyHex,
      principalZkCommitment: sha256Hex('zk-human'),
      agentTokenAddress: sellerToken,
      agentAccount: '3localAgentSenderAddressForTest1234567890',
      network: CONCORDIUM_TESTNET_CAIP2,
      asset: 'CCD',
      maxPerTxAmount: '20000',
      maxTotalBudget: '100000',
      velocityWindow: { windowSeconds: 60, maxTxCount: 5, maxAmount: '100000' },
      allowedOrigins: [targetOrigin],
      allowedPathPatterns: ['/api/**'],
      allowedMethods: ['GET', 'POST'],
    });

    const taskFuse = await engine.createFuse(taskPolicy, { registerOnChain: true });

    // Task on free endpoint -> allowed, taskId tagged
    const taskFreeRes = await fetch(`${proxyOrigin}/proxy/task`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${taskFuse.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: taskFuse.state.fuseId,
        taskId: 'task_demo_0001',
        url: `${targetOrigin}/api/free`,
      }),
    });
    expect(taskFreeRes.status).toBe(200);
    expect(taskFreeRes.headers.get('x-fuse-outcome')).toBe('ALLOWED_FREE');

    // Task on legit CIS-8004 x402 Seller -> settled, taskId tagged
    const taskPaidRes = await fetch(`${proxyOrigin}/proxy/task`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${taskFuse.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: taskFuse.state.fuseId,
        taskId: 'task_demo_0002',
        url: `${targetOrigin}/api/x402/agent-intel`,
      }),
    });
    expect(taskPaidRes.status).toBe(200);
    expect(taskPaidRes.headers.get('x-fuse-outcome')).toBe('SETTLED');

    // Task on spoofed payTo injection trap -> tripped
    const taskTrapRes = await fetch(`${proxyOrigin}/proxy/task`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${taskFuse.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: taskFuse.state.fuseId,
        taskId: 'task_demo_0003',
        url: `${targetOrigin}/api/x402/injection-trap`,
        method: 'POST',
      }),
    });
    expect(taskTrapRes.status).toBe(403);
    expect(taskTrapRes.headers.get('x-fuse-outcome')).toBe('TRIPPED');

    // Task-level audit trail must be taskId-tagged
    const taskEvents = await engine.ledger.listEvents(taskFuse.state.fuseId);
    const taskSettled = taskEvents.find((e) => e.payload.kind === 'SETTLED');
    expect(taskSettled?.payload.taskId).toBe('task_demo_0002');
    const taskTripped = taskEvents.find((e) => e.payload.kind === 'TRIPPED');
    expect(taskTripped?.payload.taskId).toBe('task_demo_0003');

    const taskChain = verifyForensicChain(taskEvents, issuerKeys.publicKeyHex);
    expect(taskChain.valid).toBe(true);

    // Task records via GET /fuses/:id/tasks must reach terminal status (none stuck EXECUTING)
    const tasksRes = await fetch(`${proxyOrigin}/fuses/${encodeURIComponent(taskFuse.state.fuseId)}/tasks`, {
      headers: { authorization: `Bearer ${taskFuse.apiKey}` },
    });
    expect(tasksRes.status).toBe(200);
    const tasksJson = (await tasksRes.json()) as {
      tasks: Array<{ taskId: string; status: string }>;
    };
    const byId = Object.fromEntries(tasksJson.tasks.map((t) => [t.taskId, t.status]));
    expect(byId['task_demo_0001']).toBe('SETTLED');
    expect(byId['task_demo_0002']).toBe('SETTLED');
    expect(byId['task_demo_0003']).toBe('TRIPPED');
  });
});
