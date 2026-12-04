import { describe, expect, it } from 'vitest';
import { ConcordiumRegistryClient } from '../packages/fuse/src/core/registry.js';

function makeMockMcpFetch(
  handlers: Record<string, (args: Record<string, unknown>) => unknown>,
): typeof fetch {
  return (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      id: number;
      params: { name: string; arguments: Record<string, unknown> };
    };
    const handler = handlers[body.params.name];
    if (!handler) {
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { message: 'Unknown tool' } }),
        { status: 200 },
      );
    }
    const result = handler(body.params.arguments);
    if (result instanceof Response) {
      return result;
    }
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          isError: false,
          content: [{ type: 'text', text: JSON.stringify(result) }],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
}

describe('M2-T2: CIS-8004 & CIS-8 Counterparty Firewall', () => {
  const sellerToken = 'JyP9TtQC3HCNrTYR3sc2T';
  const sellerWallet = '3sellerWalletAddressXYZ1234567890';
  const sellerOwner = '3sellerOwnerAddressXYZ1234567890';

  it('allows active CIS-8004 counterparty with matching Agent Card hash, origin, and payTo', async () => {
    const mockFetch = makeMockMcpFetch({
      agent_by_token_address: () => ({
        token_address: sellerToken,
        token_id_u64: 42,
        owner_account: sellerOwner,
        agent_wallet: sellerWallet,
        agent_uri: 'https://seller.fuse.test/.well-known/agent-card.json',
        metadata_hash_hex: 'a'.repeat(64),
        status: 'Active',
      }),
      get_agent_wallet: () => ({ agent_wallet: sellerWallet }),
      verify_agent_card: () => ({
        match: true,
        card: { url: 'https://seller.fuse.test/api/x402' },
      }),
      check_badge: () => ({ badge_valid: true }),
    });

    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({
      payTo: sellerWallet,
      agentTokenAddress: sellerToken,
      expectedOrigin: 'https://seller.fuse.test/api/x402/agent-intel/0',
      requireBadgeValid: true,
    });

    expect(verdict.allowed).toBe(true);
    expect(verdict.cardHashMatch).toBe(true);
    expect(verdict.badgeValid).toBe(true);
  });

  it('rejects unregistered counterparty (COUNTERPARTY_UNVERIFIED)', async () => {
    const mockFetch = makeMockMcpFetch({
      check_account_badges: () => ({ agents: [] }),
    });
    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({ payTo: '3evilAttackerWallet1234567890' });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe('COUNTERPARTY_UNVERIFIED');
  });

  it('rejects revoked counterparty (COUNTERPARTY_REVOKED)', async () => {
    const mockFetch = makeMockMcpFetch({
      agent_by_token_address: () => ({
        token_address: sellerToken,
        token_id_u64: 42,
        owner_account: sellerOwner,
        agent_wallet: sellerWallet,
        status: 'Revoked',
      }),
    });
    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({
      payTo: sellerWallet,
      agentTokenAddress: sellerToken,
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe('COUNTERPARTY_REVOKED');
  });

  it('rejects payTo substitution attack (COUNTERPARTY_PAYTO_MISMATCH)', async () => {
    const mockFetch = makeMockMcpFetch({
      agent_by_token_address: () => ({
        token_address: sellerToken,
        token_id_u64: 42,
        owner_account: sellerOwner,
        agent_wallet: sellerWallet,
        status: 'Active',
      }),
      get_agent_wallet: () => ({ agent_wallet: sellerWallet }),
    });
    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({
      payTo: '3attackerInjectedPayToAddress123456',
      agentTokenAddress: sellerToken,
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe('COUNTERPARTY_PAYTO_MISMATCH');
  });

  it('rejects tampered Agent Card SHA-256 (COUNTERPARTY_CARD_TAMPERED)', async () => {
    const mockFetch = makeMockMcpFetch({
      agent_by_token_address: () => ({
        token_address: sellerToken,
        token_id_u64: 42,
        owner_account: sellerOwner,
        agent_wallet: sellerWallet,
        agent_uri: 'https://seller.fuse.test/.well-known/agent-card.json',
        metadata_hash_hex: 'a'.repeat(64),
        status: 'Active',
      }),
      get_agent_wallet: () => ({ agent_wallet: sellerWallet }),
      verify_agent_card: () => ({ match: false }),
    });
    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({
      payTo: sellerWallet,
      agentTokenAddress: sellerToken,
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe('COUNTERPARTY_CARD_TAMPERED');
  });

  it('rejects origin mismatch between HTTP target and Agent Card (COUNTERPARTY_ORIGIN_MISMATCH)', async () => {
    const mockFetch = makeMockMcpFetch({
      agent_by_token_address: () => ({
        token_address: sellerToken,
        token_id_u64: 42,
        owner_account: sellerOwner,
        agent_wallet: sellerWallet,
        agent_uri: 'https://seller.fuse.test/.well-known/agent-card.json',
        status: 'Active',
      }),
      get_agent_wallet: () => ({ agent_wallet: sellerWallet }),
      verify_agent_card: () => ({
        match: true,
        card: { url: 'https://legit-seller.concordium.com/api' },
      }),
    });
    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({
      payTo: sellerWallet,
      agentTokenAddress: sellerToken,
      expectedOrigin: 'https://phishing-clone.evil/api',
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe('COUNTERPARTY_ORIGIN_MISMATCH');
  });

  it('resolves cross-chain EVM agent via CIS-8 external reference', async () => {
    let capturedArgs: Record<string, unknown> | undefined;
    const mockFetch = makeMockMcpFetch({
      agent_by_external_reference: (args) => {
        capturedArgs = args;
        return {
          token_address: sellerToken,
          token_id_u64: 99,
          owner_account: sellerOwner,
          agent_wallet: sellerWallet,
          status: 'Active',
        };
      },
      get_agent_wallet: () => ({ agent_wallet: sellerWallet }),
    });
    const client = new ConcordiumRegistryClient({ fetchImpl: mockFetch, cacheTtlMs: 0 });
    const verdict = await client.verifyCounterparty({
      payTo: sellerWallet,
      externalReference: {
        chain: 'eip155:1',
        address: '0x1234567890abcdef1234567890abcdef12345678',
      },
    });
    expect(verdict.allowed).toBe(true);
    expect((capturedArgs?.external_reference as { kind?: string })?.kind).toBe('Cis8');
  });

  it('retries transient HTTP 500s and fails closed when registry remains down', async () => {
    let calls = 0;
    const failingFetch = (async () => {
      calls += 1;
      return new Response('down', { status: 503 });
    }) as typeof fetch;

    const client = new ConcordiumRegistryClient({
      fetchImpl: failingFetch,
      maxRetries: 3,
      retryBaseDelayMs: 5,
      cacheTtlMs: 0,
    });
    const verdict = await client.verifyCounterparty({
      payTo: sellerWallet,
      agentTokenAddress: sellerToken,
    });
    expect(calls).toBe(3);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasonCode).toBe('COUNTERPARTY_REGISTRY_UNAVAILABLE');
  });

  it('queries live Concordium Testnet Agent Registry MCP cleanly', async () => {
    const client = new ConcordiumRegistryClient();
    const info = await client.contractInfo('testnet');
    expect((info.cis8004_contract as { index?: number })?.index).toBe(12802);

    const agents = await client.listAgents('testnet', 2);
    expect(agents.agents?.length ?? 0).toBeGreaterThan(0);
  });
});
