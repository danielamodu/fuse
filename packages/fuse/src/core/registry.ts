import {
  CONCORDIUM_TESTNET_MCP_URL,
  type CounterpartyVerificationResult,
  type ExternalReference,
  type FuseErrorCode,
} from './types.js';

export interface McpAgentRecord {
  network?: string;
  token_address?: string;
  token_id?: string | number;
  token_id_u64?: number;
  owner_account?: string;
  agent_uri?: string | null;
  metadata_hash_hex?: string | null;
  agent_wallet?: string | null;
  status?: string;
  registered_at?: string;
  external_reference?: Record<string, unknown> | null;
}

export interface McpBadgeCheckAgent {
  token_id?: number;
  token_address?: string;
  agent_uri?: string | null;
  http_status?: number | null;
  card_sha256?: string | null;
  on_chain?: {
    owner_account?: string;
    status?: string;
    agent_uri?: string | null;
    metadata_hash_hex?: string | null;
  };
  checks?: {
    on_chain_agent_found?: boolean;
    status_active?: boolean;
    has_agent_uri?: boolean;
    card_fetched?: boolean;
    hash_matches_on_chain?: boolean;
    badge_present?: boolean;
    badge_well_formed?: boolean;
  };
  badge_valid?: boolean;
  issues?: Array<{ severity?: string; field?: string; message?: string }>;
}

export interface McpCheckBadgeResponse {
  network?: string;
  token_address?: string;
  account?: string;
  agent?: McpBadgeCheckAgent;
  agents?: McpBadgeCheckAgent[];
  badge_valid?: boolean;
  summary?: { valid?: number; invalid?: number };
}

export interface McpVerifyCardResponse {
  network?: string;
  token_id?: string | number;
  on_chain_uri?: string | null;
  on_chain_hash_hex?: string | null;
  computed_hash_hex?: string | null;
  match?: boolean | null;
  card?: Record<string, unknown>;
}

export interface RegistryClientOptions {
  mcpUrl?: string;
  cacheTtlMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  fetchImpl?: typeof fetch;
}

export interface VerifyCounterpartyInput {
  payTo: string;
  agentTokenAddress?: string;
  externalReference?: ExternalReference;
  expectedOrigin?: string;
  network?: 'testnet' | 'mainnet';
  bypassCache?: boolean;
  allowedPayTo?: string[];
  requireCardHashMatch?: boolean;
  requireBadgeValid?: boolean;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class ConcordiumRegistryClient {
  private readonly mcpUrl: string;
  private readonly cacheTtlMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(options: RegistryClientOptions = {}) {
    this.mcpUrl = options.mcpUrl ?? CONCORDIUM_TESTNET_MCP_URL;
    this.cacheTtlMs = options.cacheTtlMs ?? 15_000;
    this.maxRetries = options.maxRetries ?? 3;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 150;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  clearCache(): void {
    this.cache.clear();
  }

  async callTool<T = unknown>(
    name: string,
    args: Record<string, unknown>,
    options?: { bypassCache?: boolean },
  ): Promise<T> {
    const cacheKey = `${name}:${JSON.stringify(args)}`;
    const now = Date.now();
    if (!options?.bypassCache && this.cacheTtlMs > 0) {
      const hit = this.cache.get(cacheKey);
      if (hit && hit.expiresAt > now) {
        return hit.value as T;
      }
    }

    let lastError: Error | undefined;
    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const res = await this.fetchImpl(this.mcpUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: attempt + 1,
            method: 'tools/call',
            params: { name, arguments: args },
          }),
        });

        if (res.status >= 500) {
          throw new Error(`Registry MCP HTTP ${res.status}`);
        }
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(`Registry MCP HTTP ${res.status}: ${text}`);
        }

        const json = (await res.json()) as {
          error?: { message?: string };
          result?: {
            isError?: boolean;
            content?: Array<{ type?: string; text?: string }>;
          };
        };

        if (json.error) {
          throw new Error(json.error.message ?? 'Registry MCP JSON-RPC error');
        }

        const text = json.result?.content?.[0]?.text ?? '';
        if (json.result?.isError) {
          throw new Error(text || `Registry MCP tool ${name} failed`);
        }

        let parsed: T;
        try {
          parsed = JSON.parse(text) as T;
        } catch {
          parsed = text as unknown as T;
        }

        if (this.cacheTtlMs > 0) {
          this.cache.set(cacheKey, {
            value: parsed,
            expiresAt: Date.now() + this.cacheTtlMs,
          });
        }
        return parsed;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt + 1 < this.maxRetries) {
          const delay = this.retryBaseDelayMs * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }

    throw lastError ?? new Error(`Registry MCP call ${name} failed`);
  }

  async contractInfo(network: 'testnet' | 'mainnet' = 'testnet'): Promise<Record<string, unknown>> {
    return this.callTool('contract_info', { network });
  }

  async listAgents(
    network: 'testnet' | 'mainnet' = 'testnet',
    limit = 20,
  ): Promise<{ total?: number; agents?: McpAgentRecord[] }> {
    return this.callTool('list_agents', { network, limit });
  }

  async agentByTokenAddress(
    tokenAddress: string,
    network: 'testnet' | 'mainnet' = 'testnet',
    bypassCache = false,
  ): Promise<McpAgentRecord | null> {
    return this.callTool<McpAgentRecord | null>(
      'agent_by_token_address',
      { token_address: tokenAddress, network },
      { bypassCache },
    );
  }

  async agentByExternalReference(
    externalRef: ExternalReference,
    network: 'testnet' | 'mainnet' = 'testnet',
    bypassCache = false,
  ): Promise<McpAgentRecord | null> {
    const cis8Index = network === 'mainnet' ? 10081 : 12801;
    const hex = externalRef.address.replace(/^0x/i, '');
    const isHex = /^[0-9a-fA-F]+$/.test(hex);
    return this.callTool<McpAgentRecord | null>(
      'agent_by_external_reference',
      {
        network,
        external_reference: {
          contract_address: { index: cis8Index, subindex: 0 },
          kind: 'Cis8',
          key: {
            namespace: externalRef.chain.toLowerCase(),
            key_type: 'address',
            public_key_hex: isHex ? hex : Buffer.from(externalRef.address, 'utf8').toString('hex'),
          },
        },
      },
      { bypassCache },
    );
  }

  async getAgentWallet(
    tokenId: number | string,
    network: 'testnet' | 'mainnet' = 'testnet',
    bypassCache = false,
  ): Promise<{ agent_wallet?: string | null }> {
    return this.callTool('get_agent_wallet', { token_id: tokenId, network }, { bypassCache });
  }

  async verifyAgentCard(
    tokenId: number | string,
    network: 'testnet' | 'mainnet' = 'testnet',
    fetchCard = true,
    bypassCache = false,
  ): Promise<McpVerifyCardResponse> {
    return this.callTool(
      'verify_agent_card',
      { token_id: tokenId, network, fetch: fetchCard },
      { bypassCache },
    );
  }

  async checkBadge(
    id: string,
    network: 'testnet' | 'mainnet' = 'testnet',
    bypassCache = false,
  ): Promise<McpCheckBadgeResponse> {
    return this.callTool('check_badge', { id, network }, { bypassCache });
  }

  async checkAccountBadges(
    ownerAccount: string,
    network: 'testnet' | 'mainnet' = 'testnet',
    bypassCache = false,
  ): Promise<McpCheckBadgeResponse> {
    return this.callTool(
      'check_account_badges',
      { owner_account: ownerAccount, network },
      { bypassCache },
    );
  }

  async verifyCounterparty(
    input: VerifyCounterpartyInput,
  ): Promise<CounterpartyVerificationResult> {
    const network = input.network ?? 'testnet';
    const checkedAt = new Date().toISOString();

    if (
      input.allowedPayTo &&
      input.allowedPayTo.some((addr) => addr.trim() === input.payTo.trim())
    ) {
      return {
        allowed: true,
        reason: 'Counterparty payTo explicitly allowlisted by human policy',
        network,
        payTo: input.payTo,
        agentTokenAddress: input.agentTokenAddress,
        cardHashMatch: null,
        badgeValid: true,
        active: true,
        allowlistBypass: true,
        checkedAt,
      };
    }

    const fail = (
      reasonCode: FuseErrorCode,
      reason: string,
      extra: Partial<CounterpartyVerificationResult> = {},
    ): CounterpartyVerificationResult => ({
      allowed: false,
      reasonCode,
      reason,
      network,
      payTo: input.payTo,
      cardHashMatch: null,
      badgeValid: false,
      active: false,
      checkedAt,
      ...extra,
    });

    let agent: McpAgentRecord | null = null;
    try {
      if (input.agentTokenAddress) {
        agent = await this.agentByTokenAddress(
          input.agentTokenAddress,
          network,
          input.bypassCache,
        );
      } else if (input.externalReference) {
        agent = await this.agentByExternalReference(
          input.externalReference,
          network,
          input.bypassCache,
        );
      } else {
        const badges = await this.checkAccountBadges(input.payTo, network, input.bypassCache);
        const match =
          badges.agents?.find((a) => a.badge_valid) ??
          badges.agents?.find((a) => a.on_chain?.status === 'Active') ??
          badges.agents?.[0];
        if (match?.token_address) {
          agent = await this.agentByTokenAddress(
            match.token_address,
            network,
            input.bypassCache,
          );
        }
      }
    } catch (err) {
      return fail(
        'COUNTERPARTY_REGISTRY_UNAVAILABLE',
        `Fail-closed: Concordium Agent Registry lookup failed (${err instanceof Error ? err.message : String(err)})`,
      );
    }

    if (!agent || !agent.token_address) {
      return fail(
        'COUNTERPARTY_UNVERIFIED',
        `Counterparty ${input.agentTokenAddress ?? input.payTo} is not registered on CIS-8004 (${network})`,
      );
    }

    const active = (agent.status ?? '').toLowerCase() === 'active';
    if (!active) {
      return fail(
        'COUNTERPARTY_REVOKED',
        `Counterparty agent ${agent.token_address} status is "${agent.status ?? 'Unknown'}"`,
        {
          agentTokenAddress: agent.token_address,
          tokenId: agent.token_id !== undefined ? String(agent.token_id) : undefined,
          ownerAccount: agent.owner_account,
          agentWallet: agent.agent_wallet ?? undefined,
          agentUri: agent.agent_uri ?? undefined,
          cardHashHex: agent.metadata_hash_hex ?? undefined,
          active: false,
        },
      );
    }

    const tokenId = agent.token_id_u64 ?? agent.token_id;
    let resolvedWallet = agent.agent_wallet ?? undefined;
    if (tokenId !== undefined) {
      try {
        const walletRes = await this.getAgentWallet(tokenId, network, input.bypassCache);
        if (walletRes.agent_wallet) {
          resolvedWallet = walletRes.agent_wallet;
        }
      } catch {
        // Keep agent_wallet from agent record if wallet lookup endpoint fails
      }
    }

    const boundWallets = [resolvedWallet, agent.owner_account].filter(
      (v): v is string => Boolean(v && v.length > 0),
    );
    if (!boundWallets.includes(input.payTo)) {
      return fail(
        'COUNTERPARTY_PAYTO_MISMATCH',
        `Payment payTo ${input.payTo} does not match on-chain CIS-8004 agent_wallet (${resolvedWallet ?? 'none'}) or owner (${agent.owner_account ?? 'none'})`,
        {
          agentTokenAddress: agent.token_address,
          tokenId: tokenId !== undefined ? String(tokenId) : undefined,
          ownerAccount: agent.owner_account,
          agentWallet: resolvedWallet,
          agentUri: agent.agent_uri ?? undefined,
          cardHashHex: agent.metadata_hash_hex ?? undefined,
          active: true,
        },
      );
    }

    let cardHashMatch: boolean | null = null;
    let badgeValid = true;
    let cardJson: Record<string, unknown> | undefined;

    if (agent.agent_uri && tokenId !== undefined) {
      try {
        const cardRes = await this.verifyAgentCard(tokenId, network, true, input.bypassCache);
        cardHashMatch = cardRes.match ?? null;
        cardJson = cardRes.card;
      } catch (err) {
        return fail(
          'COUNTERPARTY_REGISTRY_UNAVAILABLE',
          `Fail-closed: Agent Card verification error (${err instanceof Error ? err.message : String(err)})`,
          {
            agentTokenAddress: agent.token_address,
            tokenId: String(tokenId),
            ownerAccount: agent.owner_account,
            agentWallet: resolvedWallet,
            active: true,
          },
        );
      }

      if (input.requireCardHashMatch !== false && cardHashMatch === false) {
        return fail(
          'COUNTERPARTY_CARD_TAMPERED',
          `Agent Card SHA-256 mismatch for ${agent.token_address} (${agent.agent_uri})`,
          {
            agentTokenAddress: agent.token_address,
            tokenId: String(tokenId),
            ownerAccount: agent.owner_account,
            agentWallet: resolvedWallet,
            agentUri: agent.agent_uri,
            cardHashHex: agent.metadata_hash_hex ?? undefined,
            cardHashMatch: false,
            active: true,
          },
        );
      }
    }

    if (input.requireBadgeValid) {
      try {
        const badgeRes = await this.checkBadge(agent.token_address, network, input.bypassCache);
        const badgeEntry = badgeRes.agent ?? badgeRes.agents?.[0];
        badgeValid = Boolean(badgeRes.badge_valid ?? badgeEntry?.badge_valid);
        if (!badgeValid) {
          return fail(
            'COUNTERPARTY_UNVERIFIED',
            `Verified by Concordium badge check failed for ${agent.token_address}`,
            {
              agentTokenAddress: agent.token_address,
              tokenId: tokenId !== undefined ? String(tokenId) : undefined,
              ownerAccount: agent.owner_account,
              agentWallet: resolvedWallet,
              agentUri: agent.agent_uri ?? undefined,
              cardHashHex: agent.metadata_hash_hex ?? undefined,
              cardHashMatch,
              badgeValid: false,
              active: true,
            },
          );
        }
      } catch (err) {
        return fail(
          'COUNTERPARTY_REGISTRY_UNAVAILABLE',
          `Fail-closed: Badge check failed (${err instanceof Error ? err.message : String(err)})`,
        );
      }
    }

    if (input.expectedOrigin && agent.agent_uri) {
      const candidateOrigins = extractCardOrigins(agent.agent_uri, cardJson);
      const expectedNorm = new URL(input.expectedOrigin).origin.toLowerCase();
      if (candidateOrigins.length > 0 && !candidateOrigins.includes(expectedNorm)) {
        return fail(
          'COUNTERPARTY_ORIGIN_MISMATCH',
          `Requested origin ${expectedNorm} is not declared by agent ${agent.token_address} (${candidateOrigins.join(', ')})`,
          {
            agentTokenAddress: agent.token_address,
            tokenId: tokenId !== undefined ? String(tokenId) : undefined,
            ownerAccount: agent.owner_account,
            agentWallet: resolvedWallet,
            agentUri: agent.agent_uri,
            cardHashHex: agent.metadata_hash_hex ?? undefined,
            cardHashMatch,
            badgeValid,
            active: true,
          },
        );
      }
    }

    return {
      allowed: true,
      reason: 'Verified active CIS-8004 counterparty with bound payTo',
      network,
      payTo: input.payTo,
      agentTokenAddress: agent.token_address,
      tokenId: tokenId !== undefined ? String(tokenId) : undefined,
      ownerAccount: agent.owner_account,
      agentWallet: resolvedWallet,
      agentUri: agent.agent_uri ?? undefined,
      cardHashHex: agent.metadata_hash_hex ?? undefined,
      cardHashMatch,
      badgeValid,
      active: true,
      checkedAt,
    };
  }
}

function extractCardOrigins(agentUri: string, card?: Record<string, unknown>): string[] {
  const urls: string[] = [];
  if (typeof card?.url === 'string') urls.push(card.url);
  if (Array.isArray(card?.endpoints)) {
    for (const ep of card.endpoints) {
      if (typeof ep === 'string') urls.push(ep);
      else if (ep && typeof ep === 'object' && typeof (ep as { url?: string }).url === 'string') {
        urls.push((ep as { url: string }).url);
      }
    }
  }
  if (urls.length === 0) {
    urls.push(agentUri);
  }
  const origins = new Set<string>();
  for (const raw of urls) {
    try {
      origins.add(new URL(raw).origin.toLowerCase());
    } catch {
      // ignore malformed url
    }
  }
  return Array.from(origins);
}
