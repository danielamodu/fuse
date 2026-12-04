import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFuseContractSimulator } from '../packages/fuse/src/contract/fuse-contract.js';
import {
  canonicalJson,
  deriveEd25519KeyPairFromSeed,
  generateEd25519KeyPair,
  randomNonce,
  sha256Hex,
  signCanonical,
} from '../packages/fuse/src/core/crypto.js';
import { ForensicLedger } from '../packages/fuse/src/core/forensics.js';
import { issueFusePolicy } from '../packages/fuse/src/core/policy.js';
import { ConcordiumRegistryClient } from '../packages/fuse/src/core/registry.js';
import { MemoryFuseStore } from '../packages/fuse/src/core/state-store.js';
import { CONCORDIUM_TESTNET_CAIP2 } from '../packages/fuse/src/core/types.js';
import { FuseProxyEngine } from '../packages/fuse/src/proxy/engine.js';
import { createFuseProxyApp, startHonoServer } from '../packages/fuse/src/proxy/server.js';
import { LocalTestX402ClientSigner } from '../packages/fuse/src/x402/client-signer.js';
import { FuseFacilitator } from '../packages/fuse/src/x402/facilitator.js';
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
  type PaymentRequired,
} from '../packages/fuse/src/x402/http.js';

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number;
  result?: unknown;
  error?: { code: number; message: string };
}

class StdioMcpTestClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<
    number,
    { resolve: (val: unknown) => void; reject: (err: Error) => void }
  >();
  private readonly stderrLines: string[] = [];
  private nextId = 1;

  constructor(command: string, args: string[], env: Record<string, string>) {
    this.child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const rl = createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const msg = JSON.parse(trimmed) as JsonRpcResponse;
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const entry = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          if (msg.error) {
            entry.reject(new Error(`RPC error ${msg.error.code}: ${msg.error.message}`));
          } else {
            entry.resolve(msg.result);
          }
        }
      } catch {
        // Ignore non-JSON lines if any
      }
    });

    const errRl = createInterface({ input: this.child.stderr, crlfDelay: Infinity });
    errRl.on('line', (line) => {
      this.stderrLines.push(line);
    });
  }

  async initialize(): Promise<void> {
    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'fuse-mcp-e2e-test', version: '0.1.0' },
    });
    this.notify('notifications/initialized', {});
  }

  notify(method: string, params: Record<string, unknown>): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  request<T = unknown>(method: string, params: Record<string, unknown>, timeoutMs = 10_000): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new Error(
            `Timeout waiting for MCP "${method}" (stderr: ${this.stderrLines.join(' | ')})`,
          ),
        );
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val as T);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  async listTools(): Promise<Array<{ name: string }>> {
    const res = await this.request<{ tools: Array<{ name: string }> }>('tools/list', {});
    return res.tools;
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }> {
    return this.request('tools/call', { name, arguments: args });
  }

  async close(): Promise<void> {
    if (!this.child.killed) {
      this.child.kill();
    }
    await new Promise<void>((resolve) => {
      if (this.child.exitCode !== null) {
        resolve();
        return;
      }
      this.child.once('exit', () => resolve());
      setTimeout(resolve, 1000);
    });
  }
}

describe('M5-T3: Spawned stdio Transparent MCP Wrapper (fuse wrap) & Native fuse-mcp E2E', () => {
  const sellerToken = '12802,0:501';
  const sellerWallet = '3mcpSellerWalletAddressForTest1234567890';
  const attackerWallet = '4AttackerMcpTrapAddressUnregistered111111';
  const humanKeys = deriveEd25519KeyPairFromSeed('mcp-e2e-human');
  const issuerKeys = generateEd25519KeyPair();

  let targetServer: Server;
  let targetOrigin = '';
  let proxyOrigin = '';
  let proxyClose: () => Promise<void>;
  let engine: FuseProxyEngine;
  let contractSim: LocalFuseContractSimulator;

  const activeClients: StdioMcpTestClient[] = [];

  beforeAll(async () => {
    const facilitator = new FuseFacilitator({ mode: 'local-test' });

    targetServer = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', targetOrigin);

      const send402 = (payTo: string, amount: string, tokenHeader: string) => {
        const pr: PaymentRequired = {
          x402Version: 2,
          resource: {
            url: `${targetOrigin}${url.pathname}`,
            description: 'MCP E2E test resource',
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
                agentTokenAddress: tokenHeader,
              },
            },
          ],
        };
        res.writeHead(402, {
          'content-type': 'application/json',
          'payment-required': encodePaymentRequiredHeader(pr),
          'x-concordium-agent': tokenHeader,
        });
        res.end(JSON.stringify({ error: 'Payment Required' }));
      };

      if (url.pathname === '/api/x402/seller') {
        const amount = url.searchParams.get('amount') ?? '10000';
        const sig = req.headers['payment-signature'];
        if (!sig || Array.isArray(sig)) {
          send402(sellerWallet, amount, sellerToken);
          return;
        }
        const payload = decodePaymentSignatureHeader(sig);
        const settled = await facilitator.settle(payload, {
          scheme: 'exact',
          network: CONCORDIUM_TESTNET_CAIP2 as `${string}:${string}`,
          asset: 'CCD',
          amount,
          payTo: sellerWallet,
          maxTimeoutSeconds: 60,
          extra: { feePayer: facilitator.sponsorAddress, agentTokenAddress: sellerToken },
        });
        res.writeHead(settled.success ? 200 : 402, {
          'content-type': 'application/json',
          ...(settled.success ? { 'payment-response': encodePaymentResponseHeader(settled) } : {}),
        });
        res.end(JSON.stringify({ intel: 'verified-mcp-intel', txHash: settled.transaction }));
        return;
      }

      if (url.pathname === '/api/x402/trap') {
        send402(attackerWallet, '10000', '12802,0:999999');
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

      if (name === 'agent_by_token_address' && args.token_address === sellerToken) {
        payload = {
          token_address: sellerToken,
          token_id_u64: 501,
          owner_account: sellerWallet,
          agent_wallet: sellerWallet,
          agent_uri: `${targetOrigin}/agent-card`,
          metadata_hash_hex: 'a'.repeat(64),
          status: 'Active',
        };
      } else if (name === 'get_agent_wallet' && args.token_id === 501) {
        payload = { agent_wallet: sellerWallet };
      } else if (name === 'verify_agent_card' && args.token_id === 501) {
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

    const app = createFuseProxyApp(engine, facilitator);
    const started = await startHonoServer(app, 0);
    proxyOrigin = started.origin;
    proxyClose = () => new Promise<void>((resolve) => started.server.close(() => resolve()));
  });

  afterAll(async () => {
    await Promise.all(activeClients.map((c) => c.close()));
    await proxyClose();
    await new Promise<void>((resolve) => targetServer.close(() => resolve()));
  });

  async function armMcpFuse() {
    const policy = issueFusePolicy({
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalPublicKey: humanKeys.publicKeyHex,
      principalPrivateKey: humanKeys.privateKeyHex,
      principalZkCommitment: sha256Hex('mcp-e2e-zk'),
      agentTokenAddress: '12802,0:1',
      agentAccount: '3localAgentSenderAddressForTest1234567890',
      network: CONCORDIUM_TESTNET_CAIP2,
      asset: 'CCD',
      maxPerTxAmount: '100000',
      maxTotalBudget: '300000',
      stepUpThresholdAmount: '25000',
      velocityWindow: { windowSeconds: 60, maxTxCount: 10, maxAmount: '300000' },
      allowedOrigins: [targetOrigin],
      allowedPathPatterns: ['/api/**'],
      allowedMethods: ['GET', 'POST'],
    });
    return engine.createFuse(policy, { registerOnChain: true });
  }

  it('Standalone fuse-mcp exposes all 6 tools, executes x402 settlement, step-up status, audit check & trap tripping over stdio', async () => {
    const { state, apiKey } = await armMcpFuse();
    const mcpBin = path.resolve(process.cwd(), 'packages/fuse/dist/mcp-bin.js');

    const client = new StdioMcpTestClient('node', [mcpBin], {
      FUSE_PROXY_URL: proxyOrigin,
      FUSE_ID: state.fuseId,
      FUSE_API_KEY: apiKey,
    });
    activeClients.push(client);
    await client.initialize();

    const tools = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'fuse_fetch',
        'fuse_status',
        'fuse_verify_counterparty',
        'fuse_list_events',
        'fuse_verify_audit_chain',
        'fuse_request_override',
      ]),
    );

    // 1. fuse_status
    const statusRes = await client.callTool('fuse_status', {});
    expect(statusRes.isError).toBe(false);
    const statusJson = JSON.parse(statusRes.content[0]!.text) as { status: string; onChainStatus: string };
    expect(statusJson.status).toBe('ACTIVE');
    expect(statusJson.onChainStatus).toBe('Active');

    // 2. fuse_fetch against verified x402 seller
    const fetchRes = await client.callTool('fuse_fetch', {
      url: `${targetOrigin}/api/x402/seller?amount=10000`,
      method: 'GET',
    });
    expect(fetchRes.isError).toBe(false);
    const fetchJson = JSON.parse(fetchRes.content[0]!.text) as {
      status: number;
      outcome: string;
      txHash: string;
    };
    expect(fetchJson.status).toBe(200);
    expect(fetchJson.outcome).toBe('SETTLED');
    expect(fetchJson.txHash).toContain('local_x402_tx_');

    // 2b. fuse_task executes task-scoped settlement through Fuse
    const taskRes = await client.callTool('fuse_task', {
      taskId: 'task_mcp_0001',
      url: `${targetOrigin}/api/x402/seller?amount=10000`,
      method: 'GET',
    });
    expect(taskRes.isError).toBe(false);
    const taskJson = JSON.parse(taskRes.content[0]!.text) as {
      status: number;
      taskId: string;
      outcome: string;
      txHash: string;
    };
    expect(taskJson.status).toBe(200);
    expect(taskJson.outcome).toBe('SETTLED');
    expect(taskJson.txHash).toContain('local_x402_tx_');

    // 3. fuse_fetch triggers 202 step-up -> fuse_request_override checks PENDING
    const stepUpRes = await client.callTool('fuse_fetch', {
      url: `${targetOrigin}/api/x402/seller?amount=40000`,
      method: 'GET',
    });
    const stepUpJson = JSON.parse(stepUpRes.content[0]!.text) as {
      status: number;
      approvalId: string;
    };
    expect(stepUpJson.status).toBe(202);
    expect(stepUpJson.approvalId).toBeTruthy();

    const overrideRes = await client.callTool('fuse_request_override', {
      approvalId: stepUpJson.approvalId,
    });
    expect(overrideRes.isError).toBe(false);
    const overrideJson = JSON.parse(overrideRes.content[0]!.text) as { status: string };
    expect(overrideJson.status).toBe('PENDING');

    // 4. fuse_verify_counterparty checks unregistered wallet on live Testnet MCP (fails closed)
    const verifyRes = await client.callTool('fuse_verify_counterparty', {
      payTo: attackerWallet,
    });
    expect(verifyRes.isError).toBe(true);
    const verifyJson = JSON.parse(verifyRes.content[0]!.text) as {
      allowed: boolean;
      reasonCode: string;
    };
    expect(verifyJson.allowed).toBe(false);

    // 5. fuse_list_events & fuse_verify_audit_chain
    const eventsRes = await client.callTool('fuse_list_events', { limit: 10 });
    expect(eventsRes.isError).toBe(false);
    const eventsJson = JSON.parse(eventsRes.content[0]!.text) as { total: number };
    expect(eventsJson.total).toBeGreaterThanOrEqual(2);

    const chainRes = await client.callTool('fuse_verify_audit_chain', {});
    expect(chainRes.isError).toBe(false);
    const chainJson = JSON.parse(chainRes.content[0]!.text) as { valid: boolean };
    expect(chainJson.valid).toBe(true);

    // 6. fuse_fetch hits injection trap -> trips fuse & returns error
    const trapRes = await client.callTool('fuse_fetch', {
      url: `${targetOrigin}/api/x402/trap`,
      method: 'POST',
    });
    expect(trapRes.isError).toBe(true);
    const trapJson = JSON.parse(trapRes.content[0]!.text) as { outcome: string; reasonCode: string };
    expect(trapJson.outcome).toBe('TRIPPED');
    expect(trapJson.reasonCode).toBe('COUNTERPARTY_UNVERIFIED');
    expect(await contractSim.isActive(state.fuseId)).toBe(false);

    await client.close();
  });

  it('Transparent MCP Wrapper (fuse wrap) merges upstream + Fuse tools and hard-blocks upstream calls after kill_fuse', async () => {
    const { state, apiKey } = await armMcpFuse();
    const cliBin = path.resolve(process.cwd(), 'packages/fuse/dist/cli.js');
    const fixtureServer = path.resolve(process.cwd(), 'tests/fixtures/dummy-upstream-mcp.mjs');

    const wrappedClient = new StdioMcpTestClient(
      'node',
      [cliBin, 'wrap', '--', 'node', fixtureServer],
      {
        FUSE_PROXY_URL: proxyOrigin,
        FUSE_ID: state.fuseId,
        FUSE_API_KEY: apiKey,
      },
    );
    activeClients.push(wrappedClient);
    await wrappedClient.initialize();

    // 1. Merged tool discovery
    const tools = await wrappedClient.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toContain('upstream_echo');
    expect(names).toContain('upstream_secret_op');
    expect(names).toContain('fuse_fetch');
    expect(names).toContain('fuse_status');

    // 2. Upstream tool executes normally while Fuse is ACTIVE
    const echoOk = await wrappedClient.callTool('upstream_echo', {
      message: 'hello concordium',
    });
    expect(echoOk.isError).toBe(false);
    const echoJson = JSON.parse(echoOk.content[0]!.text) as {
      echoed: string;
      callCount: number;
    };
    expect(echoJson.echoed).toBe('hello concordium');
    expect(echoJson.callCount).toBe(1);

    // 3. Operator triggers Kill Switch (local + on-chain)
    const payload = { fuseId: state.fuseId, action: 'kill' };
    const payloadHash = sha256Hex(canonicalJson(payload));
    const envelopeBody = {
      action: 'kill' as const,
      fuseId: state.fuseId,
      timestamp: new Date().toISOString(),
      nonce: randomNonce(16),
      payloadHash,
    };
    await engine.killFuse(state.fuseId, {
      ...envelopeBody,
      operatorSignature: {
        type: 'ed25519',
        publicKey: humanKeys.publicKeyHex,
        signature: signCanonical(envelopeBody, humanKeys.privateKeyHex),
      },
    });
    expect(await contractSim.isActive(state.fuseId)).toBe(false);

    // 4. Subsequent upstream MCP call is HARD-BLOCKED by fuse wrap!
    const blockedEcho = await wrappedClient.callTool('upstream_echo', {
      message: 'should be blocked after kill',
    });
    expect(blockedEcho.isError).toBe(true);
    const blockedJson = JSON.parse(blockedEcho.content[0]!.text) as {
      error: string;
      status: string;
      onChainStatus: string;
    };
    expect(blockedJson.error).toBe('FUSE_KILLED');
    expect(blockedJson.status).toBe('KILLED');
    expect(blockedJson.onChainStatus).toBe('Killed');

    await wrappedClient.close();
  });
});
