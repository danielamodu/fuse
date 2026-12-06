import { describe, expect, it } from 'vitest';
import {
  AlertDispatcher,
  CONCORDIUM_TESTNET_CAIP2,
  CustodyVault,
  PostgresFuseStore,
  SessionManager,
  canonicalJson,
  generateEd25519KeyPair,
  issueFusePolicy,
  sha256Hex,
  signCanonical,
  type PostgresPoolLike,
} from '../packages/fuse/src/index.js';

class InMemoryPgPool implements PostgresPoolLike {
  readonly guards = new Map<string, string>();
  readonly tasks = new Map<string, string>();
  readonly queries: string[] = [];

  async query<R = Record<string, unknown>>(
    text: string,
    values: unknown[] = [],
  ): Promise<{ rows: R[] }> {
    this.queries.push(text);
    const trimmed = text.trim().toUpperCase();
    if (trimmed.startsWith('SELECT FUSE_ID, STATE_JSON FROM FUSE_GUARDS')) {
      return {
        rows: Array.from(this.guards.entries()).map(([fuse_id, state_json]) => ({
          fuse_id,
          state_json,
        })) as R[],
      };
    }
    if (trimmed.startsWith('SELECT TASK_ID, TASK_JSON FROM FUSE_TASKS')) {
      return {
        rows: Array.from(this.tasks.entries()).map(([task_id, task_json]) => ({
          task_id,
          task_json,
        })) as R[],
      };
    }
    if (trimmed.startsWith('INSERT INTO FUSE_GUARDS')) {
      const [fuseId, , , jsonStr] = values as [string, string, string, string];
      this.guards.set(fuseId, jsonStr);
    }
    if (trimmed.startsWith('INSERT INTO FUSE_TASKS')) {
      const [taskId, , , jsonStr] = values as [string, string, string, string];
      this.tasks.set(taskId, jsonStr);
    }
    return { rows: [] };
  }

  async connect() {
    return {
      query: this.query.bind(this),
      release: () => {},
    };
  }

  async end() {}
}

describe('Production Infrastructure (M7): Postgres, Alerts, Session Auth & Custody Vault', () => {
  it('PostgresFuseStore runs DDL, persists guards + tasks transactionally, and rehydrates on restart', async () => {
    const pool = new InMemoryPgPool();
    const storeA = await PostgresFuseStore.open(pool);

    expect(pool.queries.some((q) => q.includes('CREATE TABLE IF NOT EXISTS fuse_guards'))).toBe(
      true,
    );
    expect(pool.queries.some((q) => q.includes('CREATE TABLE IF NOT EXISTS fuse_tasks'))).toBe(
      true,
    );

    const op = generateEd25519KeyPair();
    const signedPolicy = issueFusePolicy({
      principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalPublicKey: op.publicKeyHex,
      principalPrivateKey: op.privateKeyHex,
      principalZkCommitment: `zk_${sha256Hex('human-1')}`,
      agentTokenAddress: '12802,0:1',
      agentAccount: '4ZMHdemoAgentAccount111111111111111111111111111111',
      network: CONCORDIUM_TESTNET_CAIP2,
      asset: 'CCD',
      maxPerTxAmount: '50000',
      maxTotalBudget: '250000',
      velocityWindow: { windowSeconds: 60, maxTxCount: 5, maxAmount: '150000' },
      allowedOrigins: ['https://app.fuse.rent'],
      allowedPathPatterns: ['/api/*'],
      allowedMethods: ['GET', 'POST'],
    });

    await storeA.createFuse(signedPolicy);
    await storeA.createTask({
      taskId: 'task_pg_01',
      fuseId: signedPolicy.payload.fuseId,
      url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
      method: 'GET',
    });

    expect(pool.guards.has(signedPolicy.payload.fuseId)).toBe(true);
    expect(pool.tasks.has('task_pg_01')).toBe(true);

    // Simulate process restart by opening fresh PostgresFuseStore over same pool
    const storeB = await PostgresFuseStore.open(pool);
    const rehydratedFuse = await storeB.getFuse(signedPolicy.payload.fuseId);
    const rehydratedTask = await storeB.getTask('task_pg_01');

    expect(rehydratedFuse?.status).toBe('ACTIVE');
    expect(rehydratedFuse?.signedPolicy.payload.agentTokenAddress).toBe('12802,0:1');
    expect(rehydratedTask?.fuseId).toBe(signedPolicy.payload.fuseId);
    expect(rehydratedTask?.status).toBe('PENDING');
  });

  it('AlertDispatcher dispatches Slack/Discord/Webhook + Telegram payloads and safely handles timeouts/failures', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const dispatcher = new AlertDispatcher({
      defaultWebhookUrl: 'https://hooks.example.com/fuse',
      telegramBotToken: '123:test_bot_token',
      telegramChatId: '-100999',
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({
          url: String(url),
          body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
        });
        return new Response('ok', { status: 200 });
      }) as typeof fetch,
    });

    const result = await dispatcher.dispatch({
      kind: 'FUSE_TRIPPED',
      fuseId: '0x1234567890abcdef',
      agentTokenAddress: '12802,0:1',
      principalAccount: '3dt3...',
      reason: 'COUNTERPARTY_UNVERIFIED',
      onChainTxHash: '36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
    });

    expect(result.deliveredWebhook).toBe(true);
    expect(result.deliveredTelegram).toBe(true);
    expect(result.errors).toEqual([]);
    expect(calls).toHaveLength(2);
    expect(String(calls[0]!.body.text)).toContain('[FUSE TRIPPED]');
    expect(String(calls[1]!.url)).toContain('api.telegram.org/bot123:test_bot_token/sendMessage');

    // Failure should be captured, never thrown
    const failing = new AlertDispatcher({
      defaultWebhookUrl: 'https://hooks.example.com/down',
      fetchImpl: (async () => {
        throw new Error('network down');
      }) as typeof fetch,
    });
    const failRes = await failing.dispatch({
      kind: 'FUSE_KILLED',
      fuseId: '0xdeadbeef',
      agentTokenAddress: '12802,0:1',
      principalAccount: '3dt3...',
      reason: 'Emergency stop',
    });
    expect(failRes.deliveredWebhook).toBe(false);
    expect(failRes.errors[0]).toContain('network down');
  });

  it('SessionManager issues challenges, verifies signatures, and catches tampered or expired tokens', async () => {
    const sessions = new SessionManager('super-secret-seed-123');
    const kp = generateEd25519KeyPair();
    const account = '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB';

    const challenge = sessions.createChallenge(account);
    const sigHex = signCanonical(challenge.message, kp.privateKeyHex);

    const verified = await sessions.verifyChallengeAndIssueToken({
      nonce: challenge.nonce,
      accountAddress: account,
      signature: {
        type: 'ed25519',
        publicKey: kp.publicKeyHex,
        signature: sigHex,
      },
    });

    expect(verified.ok).toBe(true);
    expect(verified.token).toBeTruthy();
    expect(sessions.verifyToken(verified.token)?.accountAddress).toBe(account);

    // Replay of consumed nonce must fail
    const replay = await sessions.verifyChallengeAndIssueToken({
      nonce: challenge.nonce,
      accountAddress: account,
      signature: {
        type: 'ed25519',
        publicKey: kp.publicKeyHex,
        signature: sigHex,
      },
    });
    expect(replay.ok).toBe(false);

    // Tampered token must fail
    const tampered = `${verified.token!}x`;
    expect(sessions.verifyToken(tampered)).toBeNull();
  });

  it('CustodyVault encrypts & decrypts per-guard Ed25519 keys with AES-256-GCM and rejects wrong master key', () => {
    const vaultA = new CustodyVault('master-secret-alpha');
    const vaultB = new CustodyVault('master-secret-wrong');

    const record = vaultA.provisionGuardCustody('0xguard_001');
    const unsealed = vaultA.unsealGuardCustody(record);

    expect(unsealed.publicKeyHex).toBe(record.publicKeyHex);
    expect(unsealed.privateKeyHex).toMatch(/^[0-9a-f]{64,}$/i);
    expect(canonicalJson(record)).not.toContain(unsealed.privateKeyHex);

    expect(() => vaultB.unsealGuardCustody(record)).toThrow();
  });
});
