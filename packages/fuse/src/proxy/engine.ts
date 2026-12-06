import { getExplorerTxUrl } from '@x402/concordium';
import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from '@x402/core/http';
import type { PaymentRequired, PaymentRequirements } from '@x402/core/types';
import type { AlertDispatcher } from '../core/alerts.js';
import type { FuseContractClient } from '../contract/fuse-contract.js';
import {
  canonicalJson,
  sha256Hex,
  type ConcordiumAccountResolver,
} from '../core/crypto.js';
import type { ForensicLedger } from '../core/forensics.js';
import {
  evaluatePaymentQuote,
  evaluatePreRequest,
  matchOrigin,
  verifyFusePolicySignature,
} from '../core/policy.js';
import type { ConcordiumRegistryClient } from '../core/registry.js';
import type { FuseStateStore } from '../core/state-store.js';
import {
  CONCORDIUM_TESTNET_CAIP2,
  type CounterpartyVerificationResult,
  type ExternalReference,
  type FuseErrorCode,
  type FuseRuntimeState,
  type OperatorAuthEnvelope,
  type SignedFusePolicyV1,
} from '../core/types.js';
import type { FuseX402Signer } from '../x402/client-signer.js';

export interface FuseProxyEngineConfig {
  store: FuseStateStore;
  ledger: ForensicLedger;
  registry: ConcordiumRegistryClient;
  contractClient: FuseContractClient;
  x402Signer: FuseX402Signer;
  accountResolver?: ConcordiumAccountResolver;
  fetchImpl?: typeof fetch;
  requireOnChainSync?: boolean;
  alertDispatcher?: AlertDispatcher;
}

export interface ProxiedFetchInput {
  fuseId: string;
  apiKey: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  approvalId?: string;
  toolName?: string;
}

export interface TaskExecutionInput extends ProxiedFetchInput {
  taskId: string;
}

export interface ProxiedFetchOutput {
  status: number;
  headers: Record<string, string>;
  body: string;
  fuseOutcome:
    | 'ALLOWED_FREE'
    | 'SETTLED'
    | 'BLOCKED'
    | 'TRIPPED'
    | 'PENDING_HUMAN_APPROVAL'
    | 'UNAUTHORIZED'
    | 'ERROR';
  reasonCode?: FuseErrorCode;
  reason?: string;
  txHash?: string;
  explorerUrl?: string | null;
  approvalId?: string;
  eventHash?: string;
  taskId?: string;
  counterparty?: CounterpartyVerificationResult;
}

const STRIPPED_OUTBOUND_HEADERS = new Set([
  'authorization',
  'x-fuse-api-key',
  'x-fuse-id',
  'x-fuse-approval-id',
  'host',
  'content-length',
]);

export class FuseProxyEngine {
  readonly store: FuseStateStore;
  readonly ledger: ForensicLedger;
  readonly registry: ConcordiumRegistryClient;
  readonly contractClient: FuseContractClient;
  readonly x402Signer: FuseX402Signer;
  readonly alertDispatcher?: AlertDispatcher;
  private readonly accountResolver?: ConcordiumAccountResolver;
  private readonly fetchImpl: typeof fetch;
  private readonly requireOnChainSync: boolean;

  constructor(config: FuseProxyEngineConfig) {
    this.store = config.store;
    this.ledger = config.ledger;
    this.registry = config.registry;
    this.contractClient = config.contractClient;
    this.x402Signer = config.x402Signer;
    this.alertDispatcher = config.alertDispatcher;
    this.accountResolver = config.accountResolver;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.requireOnChainSync = config.requireOnChainSync ?? false;
  }

  async createFuse(
    signedPolicy: SignedFusePolicyV1,
    options?: { registerOnChain?: boolean; apiKey?: string },
  ): Promise<{ state: FuseRuntimeState; apiKey: string; onChainTxHash?: string }> {
    const valid = await verifyFusePolicySignature(signedPolicy, this.accountResolver);
    if (!valid) {
      throw new Error('POLICY_INVALID_SIGNATURE: FusePolicyV1 signature verification failed');
    }

    let onChainTxHash: string | undefined;
    if (options?.registerOnChain || this.requireOnChainSync) {
      const receipt = await this.contractClient.registerFuse({
        fuseIdHex: signedPolicy.payload.fuseId,
        cis8004TokenId: signedPolicy.payload.agentTokenAddress,
        policyHashHex: signedPolicy.policyHash,
        proxyAccount: this.x402Signer.senderAddress,
      });
      onChainTxHash = receipt.txHash;
    }

    const created = await this.store.createFuse(signedPolicy, {
      apiKey: options?.apiKey,
      onChainTxHash,
    });

    const evt = await this.ledger.append({
      fuseId: created.state.fuseId,
      kind: 'FUSE_CREATED',
      principalAccount: signedPolicy.payload.principalAccount,
      principalZkCommitment: signedPolicy.payload.principalZkCommitment,
      agentTokenAddress: signedPolicy.payload.agentTokenAddress,
      network: signedPolicy.payload.network,
      onChainBreakerTxHash: onChainTxHash,
      reason: 'Fuse registered and activated',
    });

    await this.store.updateOnChainAnchor(
      created.state.fuseId,
      evt.eventHash,
      evt.payload.sequence + 1,
      onChainTxHash,
      onChainTxHash ? 'Active' : undefined,
    );

    const latest = (await this.store.getFuse(created.state.fuseId))!;
    return { state: latest, apiKey: created.apiKey, onChainTxHash };
  }

  async killFuse(
    fuseId: string,
    envelope: OperatorAuthEnvelope,
  ): Promise<{ state: FuseRuntimeState; onChainTxHash?: string }> {
    const auth = await this.store.verifyAndRecordOperatorEnvelope(
      fuseId,
      envelope,
      'kill',
      { fuseId, action: 'kill' },
      this.accountResolver,
    );
    if (!auth.ok) {
      throw new FuseEngineError(auth.reasonCode ?? 'UNAUTHORIZED_OPERATOR', auth.reason ?? 'Unauthorized', 403);
    }

    const current = await this.store.getFuse(fuseId);
    if (!current) throw new FuseEngineError('FUSE_TRIPPED', 'Fuse not found', 404);

    const evt = await this.ledger.append({
      fuseId,
      kind: 'KILLED',
      principalAccount: current.signedPolicy.payload.principalAccount,
      principalZkCommitment: current.signedPolicy.payload.principalZkCommitment,
      agentTokenAddress: current.signedPolicy.payload.agentTokenAddress,
      network: current.signedPolicy.payload.network,
      reasonCode: 'FUSE_KILLED',
      reason: 'Emergency Kill Switch triggered by human operator',
    });

    let onChainTxHash: string | undefined;
    if (current.onChainStatus !== undefined || this.requireOnChainSync) {
      const receipt = await this.contractClient.killFuse({
        fuseIdHex: fuseId,
        auditRootHex: evt.eventHash,
        callerAccount: current.signedPolicy.payload.principalAccount,
      });
      onChainTxHash = receipt.txHash;
    }

    const updated = await this.store.killFuse(fuseId, {
      auditRoot: evt.eventHash,
      onChainTxHash,
    });

    const activeTasks = await this.store.listTasks(fuseId);
    for (const task of activeTasks) {
      if (task.status === 'EXECUTING' || task.status === 'PENDING') {
        await this.store.updateTask(task.taskId, { status: 'CANCELLED' });
      }
    }

    if (this.alertDispatcher) {
      await this.alertDispatcher
        .dispatch(
          {
            kind: 'FUSE_KILLED',
            fuseId,
            agentTokenAddress: current.signedPolicy.payload.agentTokenAddress,
            principalAccount: current.signedPolicy.payload.principalAccount,
            reason: 'Emergency Kill Switch triggered by operator',
            onChainTxHash,
          },
          current.signedPolicy.payload.alertWebhookUrl,
        )
        .catch(() => {});
    }

    return { state: updated, onChainTxHash };
  }

  async resetFuse(
    fuseId: string,
    newSignedPolicy: SignedFusePolicyV1,
    envelope: OperatorAuthEnvelope,
  ): Promise<{ state: FuseRuntimeState; onChainTxHash?: string }> {
    const auth = await this.store.verifyAndRecordOperatorEnvelope(
      fuseId,
      envelope,
      'reset',
      { fuseId, policyHash: newSignedPolicy.policyHash },
      this.accountResolver,
    );
    if (!auth.ok) {
      throw new FuseEngineError(auth.reasonCode ?? 'UNAUTHORIZED_OPERATOR', auth.reason ?? 'Unauthorized', 403);
    }

    const policyOk = await verifyFusePolicySignature(newSignedPolicy, this.accountResolver);
    if (!policyOk) {
      throw new FuseEngineError('POLICY_INVALID_SIGNATURE', 'Invalid replacement policy signature', 400);
    }

    const evt = await this.ledger.append({
      fuseId,
      kind: 'RESET',
      principalAccount: newSignedPolicy.payload.principalAccount,
      principalZkCommitment: newSignedPolicy.payload.principalZkCommitment,
      agentTokenAddress: newSignedPolicy.payload.agentTokenAddress,
      network: newSignedPolicy.payload.network,
      reason: 'Fuse reset by verified human operator',
    });

    let onChainTxHash: string | undefined;
    const current = await this.store.getFuse(fuseId);
    if (current?.onChainStatus !== undefined || this.requireOnChainSync) {
      const receipt = await this.contractClient.resetFuse({
        fuseIdHex: fuseId,
        newPolicyHashHex: newSignedPolicy.policyHash,
        auditRootHex: evt.eventHash,
        callerAccount: newSignedPolicy.payload.principalAccount,
      });
      onChainTxHash = receipt.txHash;
    }

    const updated = await this.store.resetFuse(fuseId, newSignedPolicy, {
      auditRoot: evt.eventHash,
      onChainTxHash,
    });
    return { state: updated, onChainTxHash };
  }

  async approveStepUp(
    fuseId: string,
    approvalId: string,
    envelope: OperatorAuthEnvelope,
  ) {
    const auth = await this.store.verifyAndRecordOperatorEnvelope(
      fuseId,
      envelope,
      'approve',
      { fuseId, approvalId, decision: 'approve' },
      this.accountResolver,
    );
    if (!auth.ok) {
      throw new FuseEngineError(auth.reasonCode ?? 'UNAUTHORIZED_OPERATOR', auth.reason ?? 'Unauthorized', 403);
    }
    const current = await this.store.getFuse(fuseId);
    if (!current) throw new FuseEngineError('FUSE_TRIPPED', 'Fuse not found', 404);
    const req = await this.store.approvePendingApproval(
      fuseId,
      approvalId,
      current.signedPolicy.payload.principalAccount,
    );
    await this.ledger.append({
      fuseId,
      kind: 'STEP_UP_APPROVED',
      principalAccount: current.signedPolicy.payload.principalAccount,
      principalZkCommitment: current.signedPolicy.payload.principalZkCommitment,
      agentTokenAddress: current.signedPolicy.payload.agentTokenAddress,
      network: current.signedPolicy.payload.network,
      amount: req.amount,
      asset: req.asset,
      counterpartyPayTo: req.payTo,
      reason: `Human approved step-up ${approvalId}`,
    });
    return req;
  }

  async denyStepUp(
    fuseId: string,
    approvalId: string,
    envelope: OperatorAuthEnvelope,
  ) {
    const auth = await this.store.verifyAndRecordOperatorEnvelope(
      fuseId,
      envelope,
      'deny',
      { fuseId, approvalId, decision: 'deny' },
      this.accountResolver,
    );
    if (!auth.ok) {
      throw new FuseEngineError(auth.reasonCode ?? 'UNAUTHORIZED_OPERATOR', auth.reason ?? 'Unauthorized', 403);
    }
    const current = await this.store.getFuse(fuseId);
    if (!current) throw new FuseEngineError('FUSE_TRIPPED', 'Fuse not found', 404);
    const req = await this.store.denyPendingApproval(
      fuseId,
      approvalId,
      current.signedPolicy.payload.principalAccount,
    );
    await this.ledger.append({
      fuseId,
      kind: 'STEP_UP_DENIED',
      principalAccount: current.signedPolicy.payload.principalAccount,
      principalZkCommitment: current.signedPolicy.payload.principalZkCommitment,
      agentTokenAddress: current.signedPolicy.payload.agentTokenAddress,
      network: current.signedPolicy.payload.network,
      amount: req.amount,
      asset: req.asset,
      counterpartyPayTo: req.payTo,
      reasonCode: 'STEP_UP_APPROVAL_DENIED',
      reason: `Human denied step-up ${approvalId}`,
    });
    return req;
  }

  async anchorAuditRoot(fuseId: string, envelope: OperatorAuthEnvelope) {
    const auth = await this.store.verifyAndRecordOperatorEnvelope(
      fuseId,
      envelope,
      'anchor',
      { fuseId, action: 'anchor' },
      this.accountResolver,
    );
    if (!auth.ok) {
      throw new FuseEngineError(auth.reasonCode ?? 'UNAUTHORIZED_OPERATOR', auth.reason ?? 'Unauthorized', 403);
    }
    const current = await this.store.getFuse(fuseId);
    if (!current) throw new FuseEngineError('FUSE_TRIPPED', 'Fuse not found', 404);

    const root = await this.ledger.getLatestRoot(fuseId);
    const events = await this.ledger.listEvents(fuseId);
    const receipt = await this.contractClient.anchorAuditRoot({
      fuseIdHex: fuseId,
      auditRootHex: root,
      eventCount: Math.max(current.eventCount + 1, events.length + 1),
      callerAccount: current.signedPolicy.payload.principalAccount,
    });
    const anchoredEvt = await this.ledger.append({
      fuseId,
      kind: 'AUDIT_ANCHORED',
      principalAccount: current.signedPolicy.payload.principalAccount,
      principalZkCommitment: current.signedPolicy.payload.principalZkCommitment,
      agentTokenAddress: current.signedPolicy.payload.agentTokenAddress,
      network: current.signedPolicy.payload.network,
      onChainBreakerTxHash: receipt.txHash,
      reason: 'Article 12 forensic root anchored on Concordium',
    });
    await this.store.updateOnChainAnchor(
      fuseId,
      anchoredEvt.eventHash,
      events.length + 1,
      receipt.txHash,
    );
    return { root, receipt };
  }

  async listTasks(fuseId: string) {
    return this.store.listTasks(fuseId);
  }

  async executeProxiedFetch(input: ProxiedFetchInput): Promise<ProxiedFetchOutput> {
    return this.executeCore(input, undefined);
  }

  async executeTask(input: TaskExecutionInput): Promise<ProxiedFetchOutput> {
    const result = await this.executeCore(input, input.taskId);
    return { ...result, taskId: input.taskId };
  }

  private async executeCore(input: ProxiedFetchInput, taskId?: string): Promise<ProxiedFetchOutput> {
    const method = (input.method ?? 'GET').toUpperCase();
    const keyOk = await this.store.authenticateApiKey(input.fuseId, input.apiKey);
    if (!keyOk) {
      return {
        status: 401,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          error: 'UNAUTHORIZED_AGENT_KEY',
          message: 'Missing or invalid fuse_sk_... API key',
        }),
        fuseOutcome: 'UNAUTHORIZED',
        reasonCode: 'UNAUTHORIZED_AGENT_KEY',
        reason: 'Invalid fuse_sk_... key',
      };
    }

    const state = await this.store.getFuse(input.fuseId);
    if (!state) {
      return {
        status: 404,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ error: 'FUSE_NOT_FOUND' }),
        fuseOutcome: 'BLOCKED',
      };
    }

    const policy = state.signedPolicy.payload;

    // On-chain breaker authoritative check when registered on-chain
    if (state.onChainStatus !== undefined || this.requireOnChainSync) {
      const onChainActive = await this.contractClient.isActive(input.fuseId);
      if (!onChainActive) {
        const onChainRec = await this.contractClient.getFuseState(input.fuseId);
        const mappedStatus =
          onChainRec?.status === 'Killed' ? 'Killed' : onChainRec?.status ?? 'Tripped';
        await this.store.updateOnChainAnchor(
          input.fuseId,
          state.latestAuditRoot,
          state.eventCount,
          state.onChainTxHash,
          mappedStatus,
        );
        const reasonCode: FuseErrorCode =
          mappedStatus === 'Killed' ? 'FUSE_KILLED' : 'ONCHAIN_BREAKER_INACTIVE';
        return this.blockResponse(
          403,
          'BLOCKED',
          reasonCode,
          `On-chain fuse-breaker contract reports status "${mappedStatus}"`,
        );
      }
    }

    if (taskId) {
      await this.store.createTask({
        taskId,
        fuseId: state.fuseId,
        principalAccount: policy.principalAccount,
        principalZkCommitment: policy.principalZkCommitment,
        agentTokenAddress: policy.agentTokenAddress,
      });
      await this.store.updateTask(taskId, { status: 'EXECUTING' });
    }

    const preCheck = await evaluatePreRequest(
      state,
      { url: input.url, method, toolName: input.toolName },
      { accountResolver: this.accountResolver },
    );

    if (!preCheck.allowed) {
      const code = preCheck.reasonCode ?? 'SCOPE_ORIGIN_DENIED';
      const reason = preCheck.reason ?? 'Request denied by Fuse policy';
      if (preCheck.action === 'TRIP') {
        const evt = await this.tripWithContractAndLog(state, code, reason, input, undefined, taskId);
        return this.blockResponse(403, 'TRIPPED', code, reason, evt.eventHash);
      }
      const evt = await this.ledger.append({
        fuseId: state.fuseId,
        taskId,
        kind: 'BLOCKED',
        principalAccount: policy.principalAccount,
        principalZkCommitment: policy.principalZkCommitment,
        agentTokenAddress: policy.agentTokenAddress,
        targetOrigin: safeOrigin(input.url),
        method,
        path: safePath(input.url),
        toolName: input.toolName,
        requestDigest: sha256Hex(canonicalJson({ url: input.url, method, body: input.body ?? '' })),
        network: policy.network,
        reasonCode: code,
        reason,
      });
      if (taskId) {
        await this.store.updateTask(taskId, { status: 'BLOCKED' });
      }
      return this.blockResponse(403, 'BLOCKED', code, reason, evt.eventHash);
    }

    const outboundHeaders = sanitizeOutboundHeaders(input.headers);
    const firstRes = await this.fetchImpl(input.url, {
      method,
      headers: outboundHeaders,
      body: method !== 'GET' && method !== 'HEAD' ? input.body : undefined,
      redirect: 'manual',
    });

    if (firstRes.status >= 300 && firstRes.status < 400) {
      const location = firstRes.headers.get('location') ?? '';
      let resolvedRedirect = location;
      try {
        resolvedRedirect = new URL(location, input.url).toString();
      } catch {
        // leave malformed
      }
      if (!matchOrigin(resolvedRedirect, policy.allowedOrigins)) {
        const reason = `Blocked cross-origin 3xx redirect to ${resolvedRedirect}`;
        const evt = await this.ledger.append({
          fuseId: state.fuseId,
          taskId,
          kind: 'BLOCKED',
          principalAccount: policy.principalAccount,
          principalZkCommitment: policy.principalZkCommitment,
          agentTokenAddress: policy.agentTokenAddress,
          targetOrigin: safeOrigin(input.url),
          method,
          path: safePath(input.url),
          network: policy.network,
          reasonCode: 'REDIRECT_CROSS_ORIGIN_BLOCKED',
          reason,
        });
        if (taskId) {
          await this.store.updateTask(taskId, { status: 'BLOCKED', reason });
        }
        return this.blockResponse(
          403,
          'BLOCKED',
          'REDIRECT_CROSS_ORIGIN_BLOCKED',
          reason,
          evt.eventHash,
        );
      }
    }

    if (firstRes.status !== 402) {
      const bodyText = await firstRes.text();
      const freeReason = `Upstream returned HTTP ${firstRes.status} (no payment required)`;
      const evt = await this.ledger.append({
        fuseId: state.fuseId,
        taskId,
        kind: 'ALLOWED_FREE',
        principalAccount: policy.principalAccount,
        principalZkCommitment: policy.principalZkCommitment,
        agentTokenAddress: policy.agentTokenAddress,
        targetOrigin: safeOrigin(input.url),
        method,
        path: safePath(input.url),
        toolName: input.toolName,
        requestDigest: sha256Hex(canonicalJson({ url: input.url, method, body: input.body ?? '' })),
        responseDigest: sha256Hex(bodyText),
        network: policy.network,
        reason: freeReason,
      });
      if (taskId) {
        await this.store.updateTask(taskId, { status: 'SETTLED', reason: freeReason });
      }
      return {
        status: firstRes.status,
        headers: headersToRecord(firstRes.headers, {
          'x-fuse-id': state.fuseId,
          'x-fuse-outcome': 'ALLOWED_FREE',
          'x-fuse-event-hash': evt.eventHash,
        }),
        body: bodyText,
        fuseOutcome: 'ALLOWED_FREE',
        eventHash: evt.eventHash,
      };
    }

    // Handle HTTP 402 Payment Required
    const paymentRequiredRaw =
      firstRes.headers.get('payment-required') ?? firstRes.headers.get('x-payment-required');
    let paymentRequired: PaymentRequired;
    try {
      if (paymentRequiredRaw) {
        paymentRequired = decodePaymentRequiredHeader(paymentRequiredRaw);
      } else {
        const fallbackBody = (await firstRes.json()) as PaymentRequired;
        paymentRequired = fallbackBody;
      }
    } catch (err) {
      return this.blockResponse(
        502,
        'ERROR',
        'SETTLEMENT_FAILED',
        `Malformed 402 PAYMENT-REQUIRED payload: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const reqOpt = selectPaymentRequirement(paymentRequired, policy.network, policy.asset);
    if (!reqOpt) {
      const reason = `No accepted Concordium ${policy.network} payment option in 402 response`;
      const evt = await this.tripWithContractAndLog(state, 'ASSET_MISMATCH', reason, input, undefined, taskId);
      return this.blockResponse(403, 'TRIPPED', 'ASSET_MISMATCH', reason, evt.eventHash);
    }
    if (taskId) {
      await this.store.updateTask(taskId, { amount: reqOpt.amount });
    }

    const counterpartyTokenHeader =
      firstRes.headers.get('x-concordium-agent') ??
      (typeof reqOpt.extra?.agentTokenAddress === 'string'
        ? reqOpt.extra.agentTokenAddress
        : undefined);
    const externalRefHeader = parseExternalRefHeader(
      firstRes.headers.get('x-concordium-external-ref'),
    );

    const networkKind = policy.network === CONCORDIUM_TESTNET_CAIP2 ? 'testnet' : 'mainnet';
    const counterparty = await this.registry.verifyCounterparty({
      payTo: reqOpt.payTo,
      agentTokenAddress: counterpartyTokenHeader,
      externalReference: externalRefHeader,
      expectedOrigin: input.url,
      network: networkKind,
      allowedPayTo: policy.allowedPayTo,
    });

    const latestState = (await this.store.getFuse(state.fuseId)) ?? state;
    const quoteEval = evaluatePaymentQuote(
      latestState,
      {
        url: input.url,
        method,
        asset: reqOpt.asset,
        amount: reqOpt.amount,
        payTo: reqOpt.payTo,
        approvalId: input.approvalId,
      },
      counterparty,
    );

    if (quoteEval.action === 'STEP_UP') {
      const pending = await this.store.createPendingApproval(state.fuseId, {
        targetUrl: input.url,
        method,
        payTo: reqOpt.payTo,
        asset: reqOpt.asset,
        amount: reqOpt.amount,
        counterpartyTokenAddress: counterparty.agentTokenAddress,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      });
      const stepUpReason = `Paused for human approval ${pending.approvalId}`;
      const evt = await this.ledger.append({
        fuseId: state.fuseId,
        taskId,
        kind: 'STEP_UP_REQUESTED',
        principalAccount: policy.principalAccount,
        principalZkCommitment: policy.principalZkCommitment,
        agentTokenAddress: policy.agentTokenAddress,
        targetOrigin: safeOrigin(input.url),
        method,
        path: safePath(input.url),
        counterpartyTokenAddress: counterparty.agentTokenAddress,
        counterpartyPayTo: reqOpt.payTo,
        amount: reqOpt.amount,
        asset: reqOpt.asset,
        network: policy.network,
        reasonCode: 'STEP_UP_APPROVAL_REQUIRED',
        reason: stepUpReason,
      });
      if (taskId) {
        await this.store.updateTask(taskId, { status: 'PENDING', reason: stepUpReason });
      }
      if (this.alertDispatcher) {
        await this.alertDispatcher
          .dispatch(
            {
              kind: 'STEP_UP_REQUIRED',
              fuseId: state.fuseId,
              agentTokenAddress: policy.agentTokenAddress,
              principalAccount: policy.principalAccount,
              reason: quoteEval.reason ?? stepUpReason,
              amount: reqOpt.amount,
              asset: reqOpt.asset,
              targetUrl: input.url,
              approvalId: pending.approvalId,
            },
            policy.alertWebhookUrl,
          )
          .catch(() => {});
      }
      return {
        status: 202,
        headers: {
          'content-type': 'application/json',
          'x-fuse-id': state.fuseId,
          'x-fuse-approval-id': pending.approvalId,
          'x-fuse-event-hash': evt.eventHash,
        },
        body: JSON.stringify({
          status: 'PENDING_HUMAN_APPROVAL',
          approvalId: pending.approvalId,
          fuseId: state.fuseId,
          amount: reqOpt.amount,
          asset: reqOpt.asset,
          payTo: reqOpt.payTo,
          expiresAt: pending.expiresAt,
        }),
        fuseOutcome: 'PENDING_HUMAN_APPROVAL',
        reasonCode: 'STEP_UP_APPROVAL_REQUIRED',
        reason: quoteEval.reason,
        approvalId: pending.approvalId,
        eventHash: evt.eventHash,
        counterparty,
      };
    }

    if (quoteEval.action === 'BLOCK') {
      const code = quoteEval.reasonCode ?? 'STEP_UP_APPROVAL_DENIED';
      const reason = quoteEval.reason ?? 'Payment quote blocked by human override policy';
      const evt = await this.ledger.append({
        fuseId: state.fuseId,
        taskId,
        kind: 'BLOCKED',
        principalAccount: policy.principalAccount,
        principalZkCommitment: policy.principalZkCommitment,
        agentTokenAddress: policy.agentTokenAddress,
        targetOrigin: safeOrigin(input.url),
        method,
        path: safePath(input.url),
        toolName: input.toolName,
        counterpartyTokenAddress: counterparty.agentTokenAddress,
        counterpartyPayTo: reqOpt.payTo,
        amount: reqOpt.amount,
        asset: reqOpt.asset,
        network: policy.network,
        reasonCode: code,
        reason,
      });
      if (taskId) {
        await this.store.updateTask(taskId, { status: 'BLOCKED', reason });
      }
      return this.blockResponse(403, 'BLOCKED', code, reason, evt.eventHash, counterparty);
    }

    if (!quoteEval.allowed) {
      const code = quoteEval.reasonCode ?? 'COUNTERPARTY_UNVERIFIED';
      const reason = quoteEval.reason ?? 'Quote rejected by Fuse circuit breaker';
      const evt = await this.tripWithContractAndLog(
        latestState,
        code,
        reason,
        input,
        {
          payTo: reqOpt.payTo,
          amount: reqOpt.amount,
          asset: reqOpt.asset,
          counterparty,
        },
        taskId,
      );
      return this.blockResponse(403, 'TRIPPED', code, reason, evt.eventHash, counterparty);
    }

    if (input.approvalId) {
      const consumed = await this.store.consumeApprovedApproval(state.fuseId, input.approvalId);
      if (!consumed) {
        return this.blockResponse(
          403,
          'BLOCKED',
          'STEP_UP_APPROVAL_REQUIRED',
          `Approval ${input.approvalId} could not be consumed`,
        );
      }
    }

    const reservation = await this.store.reserveBudgetAndVelocity(state.fuseId, reqOpt.amount);
    if (!reservation.ok || !reservation.reservation) {
      const code = reservation.reasonCode ?? 'TOTAL_BUDGET_EXCEEDED';
      const reason = reservation.reason ?? 'Budget/velocity reservation failed';
      const evt = await this.tripWithContractAndLog(latestState, code, reason, input, {
        payTo: reqOpt.payTo,
        amount: reqOpt.amount,
        asset: reqOpt.asset,
        counterparty,
      }, taskId);
      return this.blockResponse(403, 'TRIPPED', code, reason, evt.eventHash, counterparty);
    }

    const reservationId = reservation.reservation.reservationId;
    try {
      await this.store.markSettlementPending(state.fuseId, reservationId);
      const paymentPayload = await this.x402Signer.createPaymentPayload(
        reqOpt,
        paymentRequired.resource,
      );
      const paymentSigHeader = encodePaymentSignatureHeader(paymentPayload);

      const paidRes = await this.fetchImpl(input.url, {
        method,
        headers: {
          ...outboundHeaders,
          'payment-signature': paymentSigHeader,
        },
        body: method !== 'GET' && method !== 'HEAD' ? input.body : undefined,
        redirect: 'manual',
      });

      const paidBody = await paidRes.text();
      if (!paidRes.ok) {
        await this.store.rollbackReservation(state.fuseId, reservationId);
        return {
          status: paidRes.status,
          headers: headersToRecord(paidRes.headers, {
            'x-fuse-id': state.fuseId,
            'x-fuse-outcome': 'ERROR',
          }),
          body: paidBody,
          fuseOutcome: 'ERROR',
          reasonCode: 'SETTLEMENT_FAILED',
          reason: `Upstream returned HTTP ${paidRes.status} after payment signature`,
          counterparty,
        };
      }

      let txHash = `settled_${reservationId}`;
      let settlementMode: 'testnet' | 'local-test' = this.x402Signer.mode;
      let explorerUrl: string | null = null;

      const paymentResponseRaw =
        paidRes.headers.get('payment-response') ?? paidRes.headers.get('x-payment-response');
      if (paymentResponseRaw) {
        try {
          const decoded = decodePaymentResponseHeader(paymentResponseRaw) as {
            transaction?: string;
            network?: string;
            mode?: 'testnet' | 'local-test';
            explorerUrl?: string | null;
          };
          if (decoded.transaction) {
            txHash = decoded.transaction;
          }
          if (decoded.mode) {
            settlementMode = decoded.mode;
          }
          if (decoded.explorerUrl !== undefined) {
            explorerUrl = decoded.explorerUrl;
          } else if (settlementMode === 'testnet' && txHash && !txHash.startsWith('local_')) {
            explorerUrl = getExplorerTxUrl(policy.network as `${string}:${string}`, txHash) ?? null;
          }
        } catch {
          // ignore non-standard payment-response
        }
      }

      const evt = await this.ledger.append({
        fuseId: state.fuseId,
        taskId,
        kind: 'SETTLED',
        principalAccount: policy.principalAccount,
        principalZkCommitment: policy.principalZkCommitment,
        agentTokenAddress: policy.agentTokenAddress,
        targetOrigin: safeOrigin(input.url),
        method,
        path: safePath(input.url),
        toolName: input.toolName,
        requestDigest: sha256Hex(canonicalJson({ url: input.url, method, body: input.body ?? '' })),
        responseDigest: sha256Hex(paidBody),
        counterpartyTokenAddress: counterparty.agentTokenAddress,
        counterpartyPayTo: reqOpt.payTo,
        counterpartyCardHash: counterparty.cardHashHex,
        amount: reqOpt.amount,
        asset: reqOpt.asset,
        network: policy.network,
        settlementMode,
        paymentTxHash: txHash,
        ccdExplorerUrl: explorerUrl,
        reason: 'In-policy x402 settlement completed',
      });

      await this.store.commitSettlement(state.fuseId, reservationId, txHash, evt.eventHash);

      if (taskId) {
        await this.store.updateTask(taskId, {
          status: 'SETTLED',
          settledTxHash: txHash,
          amount: reqOpt.amount,
        });
      }

      return {
        status: paidRes.status,
        headers: headersToRecord(paidRes.headers, {
          'x-fuse-id': state.fuseId,
          'x-fuse-outcome': 'SETTLED',
          'x-fuse-tx-hash': txHash,
          'x-fuse-event-hash': evt.eventHash,
          ...(explorerUrl ? { 'x-fuse-explorer-url': explorerUrl } : {}),
        }),
        body: paidBody,
        fuseOutcome: 'SETTLED',
        txHash,
        explorerUrl,
        eventHash: evt.eventHash,
        counterparty,
      };
    } catch (err) {
      await this.store.rollbackReservation(state.fuseId, reservationId);
      return this.blockResponse(
        502,
        'ERROR',
        'SETTLEMENT_FAILED',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  private async tripWithContractAndLog(
    state: FuseRuntimeState,
    code: FuseErrorCode,
    reason: string,
    input: ProxiedFetchInput,
    quoteInfo?: {
      payTo?: string;
      amount?: string;
      asset?: string;
      counterparty?: CounterpartyVerificationResult;
    },
    taskId?: string,
  ) {
    const policy = state.signedPolicy.payload;
    const evt = await this.ledger.append({
      fuseId: state.fuseId,
      taskId,
      kind: 'TRIPPED',
      principalAccount: policy.principalAccount,
      principalZkCommitment: policy.principalZkCommitment,
      agentTokenAddress: policy.agentTokenAddress,
      targetOrigin: safeOrigin(input.url),
      method: (input.method ?? 'GET').toUpperCase(),
      path: safePath(input.url),
      toolName: input.toolName,
      requestDigest: sha256Hex(
        canonicalJson({ url: input.url, method: input.method ?? 'GET', body: input.body ?? '' }),
      ),
      counterpartyTokenAddress: quoteInfo?.counterparty?.agentTokenAddress,
      counterpartyPayTo: quoteInfo?.payTo,
      counterpartyCardHash: quoteInfo?.counterparty?.cardHashHex,
      amount: quoteInfo?.amount,
      asset: quoteInfo?.asset,
      network: policy.network,
      reasonCode: code,
      reason,
    });

    let onChainTxHash: string | undefined;
    if (state.onChainStatus !== undefined || this.requireOnChainSync) {
      try {
        const receipt = await this.contractClient.tripFuse({
          fuseIdHex: state.fuseId,
          reasonCode: code,
          auditRootHex: evt.eventHash,
          callerAccount: this.x402Signer.senderAddress,
        });
        onChainTxHash = receipt.txHash;
      } catch {
        // Local trip still enforces fail-closed freeze immediately
      }
    }

    await this.store.tripFuse(state.fuseId, code, reason, {
      auditRoot: evt.eventHash,
      onChainTxHash,
    });
    if (taskId) {
      await this.store.updateTask(taskId, { status: 'TRIPPED', tripCode: code, reason, amount: quoteInfo?.amount });
    }
    if (this.alertDispatcher) {
      await this.alertDispatcher
        .dispatch(
          {
            kind: 'FUSE_TRIPPED',
            fuseId: state.fuseId,
            agentTokenAddress: policy.agentTokenAddress,
            principalAccount: policy.principalAccount,
            reason: `${code}: ${reason}`,
            amount: quoteInfo?.amount,
            asset: quoteInfo?.asset,
            targetUrl: input.url,
            onChainTxHash,
          },
          policy.alertWebhookUrl,
        )
        .catch(() => {});
    }
    return evt;
  }

  private blockResponse(
    status: number,
    fuseOutcome: 'BLOCKED' | 'TRIPPED' | 'ERROR',
    reasonCode: FuseErrorCode,
    reason: string,
    eventHash?: string,
    counterparty?: CounterpartyVerificationResult,
  ): ProxiedFetchOutput {
    return {
      status,
      headers: {
        'content-type': 'application/json',
        'x-fuse-outcome': fuseOutcome,
        'x-fuse-reason-code': reasonCode,
        ...(eventHash ? { 'x-fuse-event-hash': eventHash } : {}),
      },
      body: JSON.stringify({
        error: reasonCode,
        fuseOutcome,
        reason,
        eventHash,
        counterparty,
      }),
      fuseOutcome,
      reasonCode,
      reason,
      eventHash,
      counterparty,
    };
  }
}

export class FuseEngineError extends Error {
  readonly code: FuseErrorCode;
  readonly httpStatus: number;

  constructor(code: FuseErrorCode, message: string, httpStatus = 400) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function sanitizeOutboundHeaders(input?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input) return out;
  for (const [k, v] of Object.entries(input)) {
    if (!STRIPPED_OUTBOUND_HEADERS.has(k.toLowerCase())) {
      out[k] = v;
    }
  }
  return out;
}

function headersToRecord(
  headers: Headers,
  extra: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return { ...out, ...extra };
}

function selectPaymentRequirement(
  pr: PaymentRequired,
  network: string,
  asset: string,
): PaymentRequirements | undefined {
  return (
    pr.accepts.find(
      (opt) =>
        opt.scheme === 'exact' &&
        opt.network === network &&
        opt.asset.toUpperCase() === asset.toUpperCase(),
    ) ??
    pr.accepts.find((opt) => opt.scheme === 'exact' && opt.network === network)
  );
}

function parseExternalRefHeader(raw: string | null): ExternalReference | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { chain?: string; address?: string };
    if (parsed.chain && parsed.address) {
      return { chain: parsed.chain, address: parsed.address };
    }
  } catch {
    // ignore malformed
  }
  return undefined;
}

function safeOrigin(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

function safePath(url: string): string | undefined {
  try {
    return new URL(url).pathname;
  } catch {
    return undefined;
  }
}
