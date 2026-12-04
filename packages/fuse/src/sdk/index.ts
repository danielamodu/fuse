import { z } from 'zod';
import { verifyForensicChain, type Article12Bundle, type ChainVerificationResult } from '../core/forensics.js';
import { ConcordiumRegistryClient } from '../core/registry.js';
import type { CounterpartyVerificationResult, ExternalReference, PendingApprovalRequest } from '../core/types.js';

export interface FuseClientConfig {
  proxyUrl: string;
  fuseId: string;
  apiKey: string;
  registryUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface FuseStatusSnapshot {
  fuseId: string;
  status: 'ACTIVE' | 'TRIPPED' | 'KILLED' | 'EXPIRED' | 'EXHAUSTED';
  onChainStatus: string | null;
  spentAmount: string;
  reservedAmount: string;
  remainingBudget: string;
  maxTotalBudget: string;
  maxPerTxAmount: string;
  asset: string;
  network: string;
  txCount: number;
  tripCode?: string;
  tripReason?: string;
  latestAuditRoot: string;
  onChainTxHash?: string;
  expiresAt: string;
}

export class FuseClient {
  readonly proxyUrl: string;
  readonly fuseId: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly registry: ConcordiumRegistryClient;

  constructor(config: FuseClientConfig) {
    this.proxyUrl = config.proxyUrl.replace(/\/+$/, '');
    this.fuseId = config.fuseId;
    this.apiKey = config.apiKey;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.registry = new ConcordiumRegistryClient({
      mcpUrl: config.registryUrl,
      fetchImpl: this.fetchImpl,
    });
  }

  async proxiedFetch(
    url: string,
    init?: RequestInit & { approvalId?: string; toolName?: string },
  ): Promise<Response> {
    const headersRecord: Record<string, string> = {};
    if (init?.headers) {
      new Headers(init.headers).forEach((v, k) => {
        headersRecord[k] = v;
      });
    }
    const bodyText =
      typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? Buffer.from(init.body).toString('utf8')
          : undefined;

    return this.fetchImpl(`${this.proxyUrl}/proxy/fetch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: this.fuseId,
        url,
        method: init?.method ?? 'GET',
        headers: headersRecord,
        body: bodyText,
        approvalId: init?.approvalId,
        toolName: init?.toolName,
      }),
    });
  }

  async executeTask(input: {
    taskId: string;
    url: string;
    method?: string;
    body?: string;
    toolName?: string;
  }): Promise<Response> {
    const headersRecord: Record<string, string> = {};
    const bodyText = typeof input.body === 'string' ? input.body : undefined;
    return this.fetchImpl(`${this.proxyUrl}/proxy/task`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        fuseId: this.fuseId,
        taskId: input.taskId,
        url: input.url,
        method: input.method ?? 'GET',
        headers: headersRecord,
        body: bodyText,
        toolName: input.toolName,
      }),
    });
  }

  async getStatus(): Promise<FuseStatusSnapshot> {
    const res = await this.fetchImpl(`${this.proxyUrl}/fuses/${this.fuseId}/status`, {
      headers: { authorization: `Bearer ${this.apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`Fuse status HTTP ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as FuseStatusSnapshot;
  }

  async getAuditBundle(): Promise<Article12Bundle> {
    const res = await this.fetchImpl(`${this.proxyUrl}/fuses/${this.fuseId}/audit`, {
      headers: { authorization: `Bearer ${this.apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`Fuse audit HTTP ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as Article12Bundle;
  }

  async verifyAuditChain(): Promise<ChainVerificationResult> {
    const bundle = await this.getAuditBundle();
    return verifyForensicChain(bundle.events, bundle.issuerPublicKey);
  }

  async getApprovalStatus(approvalId: string): Promise<PendingApprovalRequest> {
    const res = await this.fetchImpl(
      `${this.proxyUrl}/fuses/${this.fuseId}/approvals/${approvalId}`,
      { headers: { authorization: `Bearer ${this.apiKey}` } },
    );
    if (!res.ok) {
      throw new Error(`Fuse approval lookup HTTP ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as PendingApprovalRequest;
  }

  async verifyCounterparty(input: {
    payTo: string;
    agentTokenAddress?: string;
    externalReference?: ExternalReference;
    expectedOrigin?: string;
    network?: 'testnet' | 'mainnet';
    requireBadgeValid?: boolean;
  }): Promise<CounterpartyVerificationResult> {
    return this.registry.verifyCounterparty({
      ...input,
      bypassCache: true,
    });
  }
}

/**
 * Drop-in standard `fetch` replacement routed through the custody-isolated Fuse Proxy.
 * Agent code holds only `fuse_sk_...` and never touches Concordium private keys.
 */
export function createFuseFetch(config: FuseClientConfig): typeof fetch {
  const client = new FuseClient(config);
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    return client.proxiedFetch(url, { ...init, method });
  }) as typeof fetch;
}

export const FuseFetchParamsSchema = z.object({
  url: z.string().url(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).default('GET'),
  body: z.string().optional(),
  approvalId: z.string().optional(),
});

export const FuseTaskParamsSchema = z.object({
  taskId: z.string().min(1),
  url: z.string().url(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).default('GET'),
  body: z.string().optional(),
  toolName: z.string().optional(),
});

export const FuseVerifyCounterpartyParamsSchema = z.object({
  payTo: z.string().min(10),
  agentTokenAddress: z.string().optional(),
  expectedOrigin: z.string().optional(),
  network: z.enum(['testnet', 'mainnet']).default('testnet'),
});

/**
 * Framework-agnostic tool definitions compatible with Vercel AI SDK, LangChain, and OpenAI Agents.
 */
export function createFuseToolDefinitions(client: FuseClient) {
  return {
    fuse_fetch: {
      name: 'fuse_fetch',
      description:
        'Execute an HTTP or x402 paid request through Fuse circuit breaker (CIS-8004 verified, spend-capped, gasless on Concordium).',
      parameters: FuseFetchParamsSchema,
      execute: async (args: z.infer<typeof FuseFetchParamsSchema>) => {
        const res = await client.proxiedFetch(args.url, {
          method: args.method,
          body: args.body,
          approvalId: args.approvalId,
          toolName: 'fuse_fetch',
        });
        return {
          status: res.status,
          outcome: res.headers.get('x-fuse-outcome'),
          reasonCode: res.headers.get('x-fuse-reason-code'),
          txHash: res.headers.get('x-fuse-tx-hash'),
          explorerUrl: res.headers.get('x-fuse-explorer-url'),
          approvalId: res.headers.get('x-fuse-approval-id'),
          body: await res.text(),
        };
      },
    },
    fuse_task: {
      name: 'fuse_task',
      description:
        'Execute an agent task through Fuse task-scoped circuit breaker (spend caps, velocity limits, CIS-8004 counterparty firewall, on-chain kill switch, Article 12 audit trail).',
      parameters: FuseTaskParamsSchema,
      execute: async (args: z.infer<typeof FuseTaskParamsSchema>) => {
        const res = await client.executeTask({
          taskId: args.taskId,
          url: args.url,
          method: args.method,
          body: args.body,
          toolName: args.toolName,
        });
        const text = await res.text();
        return {
          status: res.status,
          outcome: res.headers.get('x-fuse-outcome'),
          reasonCode: res.headers.get('x-fuse-reason-code'),
          txHash: res.headers.get('x-fuse-tx-hash'),
          explorerUrl: res.headers.get('x-fuse-explorer-url'),
          approvalId: res.headers.get('x-fuse-approval-id'),
          eventHash: res.headers.get('x-fuse-event-hash'),
          body: await res.text(),
        };
      },
    },
    fuse_status: {
      name: 'fuse_status',
      description: 'Inspect current Fuse active/tripped/killed status and remaining budget.',
      parameters: z.object({}),
      execute: async () => client.getStatus(),
    },
    fuse_verify_counterparty: {
      name: 'fuse_verify_counterparty',
      description:
        'Verify a seller or counterparty on Concordium CIS-8004 Agent Registry before paying.',
      parameters: FuseVerifyCounterpartyParamsSchema,
      execute: async (args: z.infer<typeof FuseVerifyCounterpartyParamsSchema>) =>
        client.verifyCounterparty(args),
    },
  };
}
