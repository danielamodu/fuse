'use client';

import { useCallback, useEffect, useState } from 'react';
import type { WalletApi } from '@concordium/browser-wallet-api-helpers';
import { Fingerprint, Shield, TestTube2, Wallet } from 'lucide-react';
import type {
  AttackRunnerEntry,
  FuseDetailDto,
  FuseSummaryDto,
  RegistryAgentDto,
  SandboxInfoResponse,
} from '@/lib/types';
import {
  clientCanonicalJson,
  clientSha256Hex,
  connectConcordiumWallet,
  randomClientNonce,
  requestWalletHumanityProof,
  shortenHash,
  signWithConcordiumWallet,
} from '@/lib/wallet';
import { readSession } from '@/lib/session';
import { ActiveFusePanel } from './ActiveFusePanel';
import { AttackRunnerPanel } from './AttackRunnerPanel';
import { ContractRegistryPanel } from './ContractRegistryPanel';
import { ForensicLedgerPanel } from './ForensicLedgerPanel';
import { PolicyCreatorPanel } from './PolicyCreatorPanel';

export function FuseConsole() {
  const [sandboxInfo, setSandboxInfo] = useState<SandboxInfoResponse | null>(null);
  const [sessionMode, setSessionMode] = useState<'sandbox' | 'wallet'>('sandbox');
  const [walletProvider, setWalletProvider] = useState<WalletApi | null>(null);
  const [walletAccount, setWalletAccount] = useState<string | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [zkCommitmentId, setZkCommitmentId] = useState<string>('zk_unverified');
  const [zkVerifierMode, setZkVerifierMode] = useState<string>('pending');

  const [fuses, setFuses] = useState<FuseSummaryDto[]>([]);
  const [selectedFuseId, setSelectedFuseId] = useState<string | null>(null);
  const [activeFuse, setActiveFuse] = useState<FuseDetailDto | null>(null);
  const [apiKeysByFuse, setApiKeysByFuse] = useState<Record<string, string>>({});
  const [manualApiKey, setManualApiKey] = useState('');

  const [registryAgents, setRegistryAgents] = useState<RegistryAgentDto[]>([]);
  const [boundAgentToken, setBoundAgentToken] = useState('12802,0:1');
  const [runnerLogs, setRunnerLogs] = useState<AttackRunnerEntry[]>([]);

  const loadFuses = useCallback(async () => {
    const res = await fetch('/api/fuses');
    if (!res.ok) return;
    const data = (await res.json()) as { fuses: FuseSummaryDto[] };
    setFuses(data.fuses);
    if (!selectedFuseId && data.fuses.length > 0) {
      setSelectedFuseId(data.fuses[0]!.fuseId);
    }
  }, [selectedFuseId]);

  const loadActiveFuse = useCallback(async (fuseId: string) => {
    const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}`);
    if (!res.ok) return;
    const detail = (await res.json()) as FuseDetailDto;
    setActiveFuse(detail);
  }, []);

  const refreshRegistry = useCallback(async (tokenQuery?: string) => {
    const url = tokenQuery
      ? `/api/registry/agents?tokenAddress=${encodeURIComponent(tokenQuery)}`
      : '/api/registry/agents?limit=6';
    const res = await fetch(url);
    if (!res.ok) return;
    const data = (await res.json()) as {
      agent?: RegistryAgentDto | null;
      agents?: RegistryAgentDto[];
    };
    if (data.agent) {
      setRegistryAgents([data.agent]);
    } else if (Array.isArray(data.agents)) {
      setRegistryAgents(data.agents);
    }
  }, []);

  const ensureZkCommitment = useCallback(
    async (vp?: Record<string, unknown>) => {
      const res = await fetch('/api/zk/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          statements: ['humanity'],
          verifiablePresentation: vp,
        }),
      });
      if (!res.ok) return null;
      const commitment = (await res.json()) as {
        commitmentId: string;
        proofCommitment: string;
        verifierMode: string;
      };
      const bound = commitment.proofCommitment || commitment.commitmentId;
      setZkCommitmentId(bound);
      setZkVerifierMode(commitment.verifierMode);
      return bound;
    },
    [],
  );

  useEffect(() => {
    (async () => {
      const [infoRes] = await Promise.all([fetch('/api/sandbox'), loadFuses(), refreshRegistry()]);
      if (infoRes.ok) {
        const info = (await infoRes.json()) as SandboxInfoResponse;
        setSandboxInfo(info);
        setBoundAgentToken(info.agentDefault.tokenAddress);
      }
      await ensureZkCommitment();
    })();
  }, [ensureZkCommitment, loadFuses, refreshRegistry]);

  useEffect(() => {
    if (selectedFuseId) {
      loadActiveFuse(selectedFuseId);
    }
  }, [selectedFuseId, loadActiveFuse]);

  // First-time visitors pick a mode on /login; wallet sessions reconnect silently.
  useEffect(() => {
    const session = readSession();
    if (!session) {
      window.location.replace('/login');
      return;
    }
    if (session.mode === 'wallet') {
      void handleConnectWallet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnectWallet() {
    setWalletError(null);
    try {
      const { provider, accountAddress } = await connectConcordiumWallet();
      setWalletProvider(provider);
      setWalletAccount(accountAddress);
      setSessionMode('wallet');
      const vp = await requestWalletHumanityProof(provider);
      await ensureZkCommitment(vp);
    } catch (err) {
      setWalletError(
        err instanceof Error
          ? `${err.message}. Using Sandbox Operator Session fallback.`
          : 'Concordium Browser Wallet not detected. Using Sandbox Operator Session.',
      );
      setSessionMode('sandbox');
    }
  }

  async function signOperatorEnvelope(
    action: 'kill' | 'anchor' | 'reset' | 'approve' | 'deny',
    fuseId: string,
    payload: unknown,
  ) {
    if (sessionMode === 'wallet' && walletProvider && walletAccount) {
      const timestamp = new Date().toISOString();
      const nonce = randomClientNonce(16);
      const payloadHash = await clientSha256Hex(clientCanonicalJson(payload));
      const envelopeBody = { action, fuseId, timestamp, nonce, payloadHash };
      const operatorSignature = await signWithConcordiumWallet(
        walletProvider,
        walletAccount,
        envelopeBody,
      );
      return { ...envelopeBody, operatorSignature };
    }

    const res = await fetch('/api/sandbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'envelope', action, fuseId, payload }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error ?? 'Failed to sign sandbox envelope');
    }
    const json = (await res.json()) as { envelope: unknown };
    return json.envelope;
  }

  async function handleCreateFuse(form: {
    agentTokenAddress: string;
    asset: string;
    maxPerTxAmount: string;
    maxTotalBudget: string;
    stepUpThresholdAmount: string;
    maxTxCount: number;
    windowSeconds: number;
    allowedOrigin: string;
    tripOnScopeViolation: boolean;
  }) {
    let commitment = zkCommitmentId;
    if (commitment === 'zk_unverified') {
      commitment = (await ensureZkCommitment()) ?? 'zk_local_fallback_commitment_0001';
    }

    let signedPolicy: unknown;

    if (sessionMode === 'wallet' && walletProvider && walletAccount && sandboxInfo) {
      const issuedAt = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 3600_000).toISOString();
      const nonce = randomClientNonce(16);
      const fuseId = await clientSha256Hex(
        clientCanonicalJson({
          principalAccount: walletAccount,
          agentTokenAddress: form.agentTokenAddress,
          issuedAt,
          nonce,
        }),
      );
      const payload = {
        version: '1',
        fuseId,
        principalAccount: walletAccount,
        principalPublicKey: walletAccount.padEnd(32, '0'),
        principalZkCommitment: commitment,
        agentTokenAddress: form.agentTokenAddress,
        agentAccount: sandboxInfo.agentDefault.account,
        network: 'ccd:4221332d34e1694168c2a0c0b3fd0f27',
        asset: form.asset,
        maxPerTxAmount: form.maxPerTxAmount,
        maxTotalBudget: form.maxTotalBudget,
        stepUpThresholdAmount: form.stepUpThresholdAmount || undefined,
        velocityWindow: {
          windowSeconds: form.windowSeconds,
          maxTxCount: form.maxTxCount,
          maxAmount: form.maxTotalBudget,
        },
        allowedOrigins: [form.allowedOrigin],
        allowedPathPatterns: ['*'],
        allowedMethods: ['GET', 'POST'],
        tripOnScopeViolation: form.tripOnScopeViolation,
        requireVerifiedCounterparty: true,
        issuedAt,
        expiresAt,
        nonce,
      };
      const policyHash = await clientSha256Hex(clientCanonicalJson(payload));
      const operatorSignature = await signWithConcordiumWallet(
        walletProvider,
        walletAccount,
        payload,
      );
      signedPolicy = { payload, policyHash, operatorSignature };
    } else {
      const signRes = await fetch('/api/sandbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'policy',
          policy: {
            principalZkCommitment: commitment,
            agentTokenAddress: form.agentTokenAddress,
            asset: form.asset,
            maxPerTxAmount: form.maxPerTxAmount,
            maxTotalBudget: form.maxTotalBudget,
            stepUpThresholdAmount: form.stepUpThresholdAmount || undefined,
            velocityWindow: {
              windowSeconds: form.windowSeconds,
              maxTxCount: form.maxTxCount,
              maxAmount: form.maxTotalBudget,
            },
            allowedOrigins: [form.allowedOrigin],
            allowedPathPatterns: ['*'],
            allowedMethods: ['GET', 'POST'],
            tripOnScopeViolation: form.tripOnScopeViolation,
            requireVerifiedCounterparty: true,
          },
        }),
      });
      if (!signRes.ok) {
        const err = (await signRes.json()) as { error?: string };
        throw new Error(err.error ?? 'Failed to sign sandbox policy');
      }
      const signedJson = (await signRes.json()) as { signedPolicy: unknown };
      signedPolicy = signedJson.signedPolicy;
    }

    const createRes = await fetch('/api/fuses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signedPolicy,
        registerOnChain: true,
      }),
    });

    if (!createRes.ok) {
      const err = (await createRes.json()) as { error?: string };
      throw new Error(err.error ?? 'Failed to register fuse');
    }

    const created = (await createRes.json()) as {
      fuseId: string;
      apiKey: string;
      onChainTxHash?: string;
    };

    setApiKeysByFuse((prev) => ({ ...prev, [created.fuseId]: created.apiKey }));
    setManualApiKey(created.apiKey);
    setSelectedFuseId(created.fuseId);
    await Promise.all([loadFuses(), loadActiveFuse(created.fuseId)]);
    return created;
  }

  async function handleKillFuse(fuseId: string) {
    const envelope = await signOperatorEnvelope('kill', fuseId, {
      fuseId,
      action: 'kill',
    });
    const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}/kill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { message?: string; error?: string };
      throw new Error(err.message ?? err.error ?? 'Kill failed');
    }
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
  }

  async function handleAnchorAudit(fuseId: string) {
    const envelope = await signOperatorEnvelope('anchor', fuseId, {
      fuseId,
      action: 'anchor',
    });
    const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}/anchor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { message?: string; error?: string };
      throw new Error(err.message ?? err.error ?? 'Anchor failed');
    }
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
  }

  async function handleResetFuse(fuseId: string) {
    if (!activeFuse || !sandboxInfo) return;
    const oldPolicy = activeFuse.state.signedPolicy.payload;
    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    const nonce = randomClientNonce(16);

    let newSignedPolicy: { payload: typeof oldPolicy; policyHash: string; operatorSignature: unknown };

    if (sessionMode === 'wallet' && walletProvider && walletAccount) {
      const payload = {
        ...oldPolicy,
        fuseId,
        principalAccount: walletAccount,
        principalPublicKey: walletAccount.padEnd(32, '0'),
        issuedAt,
        expiresAt,
        nonce,
      };
      const policyHash = await clientSha256Hex(clientCanonicalJson(payload));
      const operatorSignature = await signWithConcordiumWallet(
        walletProvider,
        walletAccount,
        payload,
      );
      newSignedPolicy = { payload, policyHash, operatorSignature };
    } else {
      const signRes = await fetch('/api/sandbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'policy',
          policy: {
            fuseId,
            principalZkCommitment: oldPolicy.principalZkCommitment,
            agentTokenAddress: oldPolicy.agentTokenAddress,
            asset: oldPolicy.asset,
            maxPerTxAmount: oldPolicy.maxPerTxAmount,
            maxTotalBudget: oldPolicy.maxTotalBudget,
            stepUpThresholdAmount: oldPolicy.stepUpThresholdAmount,
            velocityWindow: oldPolicy.velocityWindow,
            allowedOrigins: oldPolicy.allowedOrigins,
            allowedPathPatterns: oldPolicy.allowedPathPatterns,
            allowedMethods: oldPolicy.allowedMethods,
            tripOnScopeViolation: oldPolicy.tripOnScopeViolation,
            requireVerifiedCounterparty: oldPolicy.requireVerifiedCounterparty,
          },
        }),
      });
      if (!signRes.ok) {
        throw new Error('Failed to sign replacement sandbox policy');
      }
      const signedJson = (await signRes.json()) as {
        signedPolicy: { payload: typeof oldPolicy; policyHash: string; operatorSignature: unknown };
      };
      newSignedPolicy = signedJson.signedPolicy;
    }

    const envelope = await signOperatorEnvelope('reset', fuseId, {
      fuseId,
      policyHash: newSignedPolicy.policyHash,
    });
    const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newSignedPolicy, envelope }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { message?: string; error?: string };
      throw new Error(err.message ?? err.error ?? 'Reset failed');
    }
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
  }

  async function handleApproveStepUp(fuseId: string, approvalId: string) {
    const envelope = await signOperatorEnvelope('approve', fuseId, {
      fuseId,
      approvalId,
      decision: 'approve',
    });
    const res = await fetch(
      `/api/fuses/${encodeURIComponent(fuseId)}/approve/${encodeURIComponent(approvalId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envelope }),
      },
    );
    if (!res.ok) {
      const err = (await res.json()) as { message?: string; error?: string };
      throw new Error(err.message ?? err.error ?? 'Approval failed');
    }
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
  }

  async function handleDenyStepUp(fuseId: string, approvalId: string) {
    const envelope = await signOperatorEnvelope('deny', fuseId, {
      fuseId,
      approvalId,
      decision: 'deny',
    });
    const res = await fetch(
      `/api/fuses/${encodeURIComponent(fuseId)}/deny/${encodeURIComponent(approvalId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envelope }),
      },
    );
    if (!res.ok) {
      const err = (await res.json()) as { message?: string; error?: string };
      throw new Error(err.message ?? err.error ?? 'Denial failed');
    }
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
  }

  const currentApiKey = (selectedFuseId && apiKeysByFuse[selectedFuseId]) || manualApiKey;

  async function handleRunProxyRequest(params: {
    label: string;
    url: string;
    method: 'GET' | 'POST';
    approvalId?: string;
  }): Promise<AttackRunnerEntry> {
    const fuseId = selectedFuseId!;
    const res = await fetch('/api/proxy/fetch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${currentApiKey}`,
        ...(params.approvalId ? { 'X-Fuse-Approval-Id': params.approvalId } : {}),
      },
      body: JSON.stringify({
        fuseId,
        url: params.url,
        method: params.method,
        approvalId: params.approvalId,
      }),
    });

    const rawText = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      // plain text body
    }

    const fuseOutcome =
      res.headers.get('x-fuse-outcome') ||
      (typeof parsed.fuseOutcome === 'string' ? parsed.fuseOutcome : res.ok ? 'SETTLED' : 'BLOCKED');
    const approvalId = res.headers.get('x-fuse-approval-id') ?? undefined;
    const settlementObj = parsed.settlement as
      | { txHash?: string; explorerUrl?: string | null }
      | undefined;

    const entry: AttackRunnerEntry = {
      id: `${Date.now()}-${Math.random()}`,
      label: params.label,
      timestamp: new Date().toLocaleTimeString(),
      httpStatus: res.status,
      fuseOutcome,
      reasonCode: typeof parsed.reasonCode === 'string' ? parsed.reasonCode : undefined,
      reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
      txHash:
        res.headers.get('x-fuse-tx-hash') ?? settlementObj?.txHash ?? undefined,
      explorerUrl: settlementObj?.explorerUrl ?? null,
      approvalId,
      bodyPreview: rawText.slice(0, 320),
    };

    setRunnerLogs((prev) => [entry, ...prev].slice(0, 20));
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
    return entry;
  }

  async function handleRunVelocityBurst() {
    const origin = window.location.origin;
    const token = encodeURIComponent(boundAgentToken || '12802,0:1');
    for (let i = 1; i <= 3; i++) {
      await handleRunProxyRequest({
        label: `Velocity Burst #${i}`,
        url: `${origin}/api/x402/agent-intel/${token}?amount=10000`,
        method: 'GET',
      });
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-5">
      {/* Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0f1520] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-300">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-wide text-white">FUSE CONTROL PLANE</h1>
              <span className="mono rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-300">
                Concordium Testnet
              </span>
            </div>
            <p className="text-xs text-slate-400">
              On-Chain Circuit Breaker &middot; CIS-8004/CIS-8 Firewall &middot; Sponsored x402 Proxy
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="mono flex items-center gap-1.5 rounded border border-slate-800 bg-[#080b10] px-2.5 py-1 text-[11px] text-slate-300">
            <Fingerprint className="h-3.5 w-3.5 text-emerald-400" />
            <span>ZK: {shortenHash(zkCommitmentId, 8, 6)}</span>
            <span className="text-slate-500">({zkVerifierMode})</span>
          </div>

          <button
            type="button"
            onClick={() => setSessionMode('sandbox')}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium ${
              sessionMode === 'sandbox'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            <TestTube2 className="h-3.5 w-3.5" />
            Sandbox Operator
          </button>

          <button
            type="button"
            onClick={handleConnectWallet}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium ${
              sessionMode === 'wallet' && walletAccount
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            {walletAccount ? shortenHash(walletAccount, 6, 4) : 'Connect Concordium Wallet'}
          </button>
        </div>
      </header>

      {walletError && (
        <div className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {walletError}
        </div>
      )}

      {/* Main Telemetry Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <ContractRegistryPanel
            sandboxInfo={sandboxInfo}
            activeFuse={activeFuse}
            registryAgents={registryAgents}
            onRefreshRegistry={refreshRegistry}
            onUseAgentToken={setBoundAgentToken}
          />
          <PolicyCreatorPanel
            sandboxInfo={sandboxInfo}
            boundAgentToken={boundAgentToken}
            zkCommitmentId={zkCommitmentId}
            sessionMode={sessionMode}
            onCreateFuse={handleCreateFuse}
          />
        </div>

        <div className="space-y-4 lg:col-span-7">
          <ActiveFusePanel
            fuses={fuses}
            selectedFuseId={selectedFuseId}
            activeFuse={activeFuse}
            onSelectFuse={setSelectedFuseId}
            onKillFuse={handleKillFuse}
            onAnchorAudit={handleAnchorAudit}
            onResetFuse={handleResetFuse}
            onApproveStepUp={handleApproveStepUp}
            onDenyStepUp={handleDenyStepUp}
          />
          <AttackRunnerPanel
            selectedFuseId={selectedFuseId}
            activeFuse={activeFuse}
            apiKey={currentApiKey}
            onApiKeyChange={setManualApiKey}
            runs={runnerLogs}
            onRunRequest={handleRunProxyRequest}
            onRunVelocityBurst={handleRunVelocityBurst}
          />
        </div>
      </div>

      <ForensicLedgerPanel activeFuse={activeFuse} />
    </div>
  );
}
