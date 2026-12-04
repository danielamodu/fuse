'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { WalletApi } from '@concordium/browser-wallet-api-helpers';
import {
  Anchor,
  ArrowRight,
  BellRing,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Fingerprint,
  FlaskConical,
  LayoutGrid,
  Loader2,
  LogOut,
  OctagonAlert,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Terminal,
  Wallet,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AttackRunnerEntry,
  FuseDetailDto,
  FuseSummaryDto,
  RegistryAgentDto,
  SandboxInfoResponse,
} from '@/lib/types';
import { clearSession, readSession } from '@/lib/session';
import {
  clientCanonicalJson,
  clientSha256Hex,
  connectConcordiumWallet,
  formatMicroUnits,
  randomClientNonce,
  requestWalletHumanityProof,
  shortenHash,
  signWithConcordiumWallet,
} from '@/lib/wallet';

type ConsoleTab = 'overview' | 'create' | 'connect' | 'approvals' | 'attacks' | 'receipts';
type PolicyPreset = 'agent' | 'human';
type ConnectSnippetTab = 'wrap' | 'claude' | 'sdk';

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
  const [registryQuery, setRegistryQuery] = useState('');
  const [boundAgentToken, setBoundAgentToken] = useState('12802,0:1');
  const [runnerLogs, setRunnerLogs] = useState<AttackRunnerEntry[]>([]);

  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New Fuse Form State
  const [preset, setPreset] = useState<PolicyPreset>('agent');
  const [formAsset, setFormAsset] = useState('CCD');
  const [formMaxPerTx, setFormMaxPerTx] = useState('50000');
  const [formMaxTotal, setFormMaxTotal] = useState('250000');
  const [formStepUp, setFormStepUp] = useState('20000');
  const [formMaxTxCount, setFormMaxTxCount] = useState(5);
  const [formWindowSec, setFormWindowSec] = useState(60);
  const [formAllowedOrigin, setFormAllowedOrigin] = useState('');
  const [formTripOnScope, setFormTripOnScope] = useState(false);

  // Connect & MCP snippet switcher
  const [snippetTab, setSnippetTab] = useState<ConnectSnippetTab>('wrap');

  useEffect(() => {
    setFormAllowedOrigin(window.location.origin);
  }, []);

  function applyPreset(next: PolicyPreset) {
    setPreset(next);
    if (next === 'agent') {
      setFormMaxPerTx('50000');
      setFormMaxTotal('250000');
      setFormStepUp('20000');
      setFormMaxTxCount(5);
      setFormWindowSec(60);
    } else {
      setFormMaxPerTx('20000');
      setFormMaxTotal('100000');
      setFormStepUp('5000');
      setFormMaxTxCount(3);
      setFormWindowSec(120);
    }
  }

  async function copyText(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  }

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
    const url = tokenQuery?.trim()
      ? `/api/registry/agents?tokenAddress=${encodeURIComponent(tokenQuery.trim())}`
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
    } else {
      setRegistryAgents([]);
    }
  }, []);

  const ensureZkCommitment = useCallback(async (vp?: Record<string, unknown>) => {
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
  }, []);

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

  // Wallet sessions saved on /login reconnect silently (AuthGate handles first-timers).
  useEffect(() => {
    const session = readSession();
    if (session?.mode === 'wallet') {
      void handleConnectWallet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSignOut() {
    clearSession();
    window.location.replace('/login');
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

  async function runBusy(name: string, fn: () => Promise<void>) {
    setBusyAction(name);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateFuse(e: React.FormEvent) {
    e.preventDefault();
    await runBusy('create', async () => {
      let commitment = zkCommitmentId;
      if (commitment === 'zk_unverified') {
        commitment = (await ensureZkCommitment()) ?? 'zk_local_fallback_commitment_0001';
      }

      const allowedOrigin = formAllowedOrigin || window.location.origin;
      let signedPolicy: unknown;

      if (sessionMode === 'wallet' && walletProvider && walletAccount && sandboxInfo) {
        const issuedAt = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 3600_000).toISOString();
        const nonce = randomClientNonce(16);
        const fuseId = await clientSha256Hex(
          clientCanonicalJson({
            principalAccount: walletAccount,
            agentTokenAddress: boundAgentToken,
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
          agentTokenAddress: boundAgentToken,
          agentAccount: sandboxInfo.agentDefault.account,
          network: 'ccd:4221332d34e1694168c2a0c0b3fd0f27',
          asset: formAsset,
          maxPerTxAmount: formMaxPerTx,
          maxTotalBudget: formMaxTotal,
          stepUpThresholdAmount: formStepUp || undefined,
          velocityWindow: {
            windowSeconds: formWindowSec,
            maxTxCount: formMaxTxCount,
            maxAmount: formMaxTotal,
          },
          allowedOrigins: [allowedOrigin],
          allowedPathPatterns: ['*'],
          allowedMethods: ['GET', 'POST'],
          tripOnScopeViolation: formTripOnScope,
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
              agentTokenAddress: boundAgentToken,
              asset: formAsset,
              maxPerTxAmount: formMaxPerTx,
              maxTotalBudget: formMaxTotal,
              stepUpThresholdAmount: formStepUp || undefined,
              velocityWindow: {
                windowSeconds: formWindowSec,
                maxTxCount: formMaxTxCount,
                maxAmount: formMaxTotal,
              },
              allowedOrigins: [allowedOrigin],
              allowedPathPatterns: ['*'],
              allowedMethods: ['GET', 'POST'],
              tripOnScopeViolation: formTripOnScope,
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
      setActiveTab('connect');
    });
  }

  async function handleKillFuse(fuseId: string) {
    await runBusy('kill', async () => {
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
    });
  }

  async function handleAnchorAudit(fuseId: string) {
    await runBusy('anchor', async () => {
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
    });
  }

  async function handleResetFuse(fuseId: string) {
    await runBusy('reset', async () => {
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
    });
  }

  async function handleApproveStepUp(fuseId: string, approvalId: string) {
    await runBusy(`approve:${approvalId}`, async () => {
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
    });
  }

  async function handleDenyStepUp(fuseId: string, approvalId: string) {
    await runBusy(`deny:${approvalId}`, async () => {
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
    });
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
      txHash: res.headers.get('x-fuse-tx-hash') ?? settlementObj?.txHash ?? undefined,
      explorerUrl: settlementObj?.explorerUrl ?? null,
      approvalId,
      bodyPreview: rawText.slice(0, 320),
    };

    setRunnerLogs((prev) => [entry, ...prev].slice(0, 20));
    await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
    return entry;
  }

  async function handleRunVelocityBurst() {
    await runBusy('attack:burst', async () => {
      const origin = window.location.origin;
      const token = encodeURIComponent(boundAgentToken || '12802,0:1');
      for (let i = 1; i <= 3; i++) {
        await handleRunProxyRequest({
          label: `Velocity Burst #${i}`,
          url: `${origin}/api/x402/agent-intel/${token}?amount=10000`,
          method: 'GET',
        });
      }
    });
  }

  function handleExportAudit() {
    if (!activeFuse) return;
    const blob = new Blob([JSON.stringify(activeFuse, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fuse-audit-${activeFuse.state.fuseId.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Derived Telemetry
  const state = activeFuse?.state;
  const policy = state?.signedPolicy.payload;
  const allApprovals = state ? Object.values(state.pendingApprovals) : [];
  const pendingApprovals = allApprovals.filter((a) => a.status === 'PENDING');
  const resolvedApprovals = allApprovals.filter((a) => a.status !== 'PENDING');

  const spentBig = state ? BigInt(state.spentAmount) : 0n;
  const reservedBig = state ? BigInt(state.reservedAmount) : 0n;
  const maxBig = policy ? BigInt(policy.maxTotalBudget) : 1n;
  const usedPct =
    maxBig > 0n ? Math.min(100, Number(((spentBig + reservedBig) * 100n) / maxBig)) : 0;
  const activeSegments = Math.min(10, Math.max(0, Math.round(usedPct / 10)));

  const nowMs = Date.now();
  const windowSec = policy?.velocityWindow.windowSeconds ?? 60;
  const maxTxCount = policy?.velocityWindow.maxTxCount ?? 5;
  const recentTxCount = state
    ? state.velocityHistory.filter((v) => nowMs - v.timestampMs <= windowSec * 1000).length
    : 0;

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://app.fuse.rest';
  const snippetFuseId = selectedFuseId ?? '<FUSE_ID>';
  const snippetApiKey = currentApiKey || '<FUSE_API_KEY>';

  const wrapSnippet = `FUSE_PROXY_URL=${originUrl} \\\nFUSE_ID=${snippetFuseId} \\\nFUSE_API_KEY=${snippetApiKey} \\\nnpx fuse wrap -- npx -y @modelcontextprotocol/server-filesystem .`;

  const claudeSnippet = JSON.stringify(
    {
      mcpServers: {
        'guarded-tools': {
          command: 'npx',
          args: ['fuse', 'wrap', '--', 'npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
          env: {
            FUSE_PROXY_URL: originUrl,
            FUSE_ID: snippetFuseId,
            FUSE_API_KEY: snippetApiKey,
          },
        },
      },
    },
    null,
    2,
  );

  const sdkSnippet = `import { createFuseFetch } from 'fuse';\n\nconst fetchWithFuse = createFuseFetch({\n  proxyUrl: '${originUrl}',\n  fuseId: '${snippetFuseId}',\n  apiKey: '${snippetApiKey}',\n});\n\nconst res = await fetchWithFuse('${originUrl}/api/x402/agent-intel/${encodeURIComponent(boundAgentToken || '12802,0:1')}');`;

  const navItems: Array<{
    id: ConsoleTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'create', label: 'New Fuse', icon: PlusCircle },
    { id: 'connect', label: 'Connect & MCP', icon: Terminal },
    { id: 'approvals', label: 'Approvals', icon: BellRing, badge: pendingApprovals.length },
    { id: 'attacks', label: 'Attack Lab', icon: Zap },
    { id: 'receipts', label: 'Receipts', icon: FileCheck2 },
  ];

  const statusTone =
    state?.status === 'KILLED'
      ? { bg: 'bg-[#FFE4E1]', border: 'border-[#C23B3B]', text: 'text-[#912727]', dot: 'bg-[#C23B3B]', headline: 'KILLED ON-CHAIN — LOCKED' }
      : state?.status === 'TRIPPED'
        ? { bg: 'bg-[#FFE7C7]', border: 'border-[#E0A23A]', text: 'text-[#6F4A03]', dot: 'bg-[#E0A23A]', headline: 'TRIPPED — FROZEN' }
        : { bg: 'bg-[#DEF2DB]', border: 'border-[#6E8A6A]', text: 'text-[#2E402C]', dot: 'bg-[#6E8A6A]', headline: 'ARMED & GUARDING' };

  return (
    <div className="blueprint-grid relative min-h-screen bg-[#F3F1EC] pb-24 text-[#1F1E1C] md:pb-12">
      {/* Dim classical architectural backdrop */}
      <img
        src="/art/console-arch.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-[0.16] mix-blend-multiply"
      />
      {/* EXPANDABLE LEFT DOCK (Desktop) */}
      <aside
        className={`fixed top-5 bottom-5 left-5 z-40 hidden flex-col justify-between border border-[#1F1E1C] bg-[#FFFFFF] py-3.5 shadow-[3px_3px_0px_#DAD6CD] transition-all duration-300 ease-out md:flex ${
          sidebarOpen ? 'w-56 items-stretch px-3' : 'w-14 items-center'
        }`}
      >
        <div className={`flex flex-col gap-3 ${sidebarOpen ? 'items-stretch' : 'items-center'}`}>
          {sidebarOpen ? (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Collapse sidebar"
              className="flex items-center justify-between px-1.5 py-1 transition-colors hover:bg-[#EFEBE2]"
            >
              <span className="flex items-center gap-2.5">
                <img src="/logo.png" alt="Fuse" className="h-8 w-8 object-cover" />
                <span className="font-display text-base font-semibold tracking-[-0.02em] text-[#1F1E1C]">
                  Fuse
                </span>
              </span>
              <PanelLeftClose className="h-4 w-4 text-[#6B6F76]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="Expand sidebar"
              className="group relative flex h-9 w-9 items-center justify-center transition-transform hover:scale-105"
            >
              <img src="/logo.png" alt="Expand sidebar" className="h-8 w-8 object-cover" />
              <span className="pointer-events-none absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center border border-[#1F1E1C] bg-[#FFFFFF] text-[#1F1E1C] opacity-0 transition-opacity group-hover:opacity-100">
                <PanelLeftOpen className="h-2.5 w-2.5" />
              </span>
              <span className="mono pointer-events-none absolute left-13 z-50 hidden whitespace-nowrap border border-[#1F1E1C] bg-[#1F1E1C] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white opacity-0 shadow-[3px_3px_0px_#3A4FD1] transition-opacity group-hover:opacity-100 md:block">
                Expand sidebar
              </span>
            </button>
          )}

          <div className={`h-px bg-[#DAD6CD] ${sidebarOpen ? 'w-full' : 'w-7'}`} />

          <nav className={`flex flex-col gap-1.5 ${sidebarOpen ? 'items-stretch' : 'items-center'}`}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={sidebarOpen ? undefined : item.label}
                  className={`group relative flex h-10 items-center transition-all ${
                    sidebarOpen ? 'w-full justify-between px-3' : 'w-10 justify-center'
                  } ${
                    active
                      ? 'bg-[#3A4FD1] text-white'
                      : 'text-[#6B6F76] hover:bg-[#EFEBE2] hover:text-[#1F1E1C]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    {sidebarOpen && (
                      <span className="truncate text-xs font-medium">{item.label}</span>
                    )}
                  </span>
                  {item.badge && item.badge > 0 ? (
                    sidebarOpen ? (
                      <span className="mono flex h-5 min-w-5 items-center justify-center bg-[#E0A23A] px-1.5 text-[10px] font-bold text-[#1F1E1C]">
                        {item.badge}
                      </span>
                    ) : (
                      <span className="mono absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center bg-[#E0A23A] px-1 text-[9px] font-bold text-[#1F1E1C]">
                        {item.badge}
                      </span>
                    )
                  ) : null}
                  {!sidebarOpen && (
                    <span className="mono pointer-events-none absolute left-13 z-50 hidden whitespace-nowrap border border-[#1F1E1C] bg-[#1F1E1C] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white opacity-0 shadow-[3px_3px_0px_#3A4FD1] transition-opacity group-hover:opacity-100 md:block">
                      {item.label}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          title={sidebarOpen ? undefined : 'Sign out'}
          className={`group relative flex h-10 items-center text-[#6B6F76] transition-colors hover:bg-[#FFE4E1] hover:text-[#C23B3B] ${
            sidebarOpen ? 'w-full gap-3 px-3' : 'w-10 justify-center'
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {sidebarOpen && <span className="text-xs font-medium">Sign out</span>}
          {!sidebarOpen && (
            <span className="mono pointer-events-none absolute left-13 z-50 hidden whitespace-nowrap border border-[#1F1E1C] bg-[#1F1E1C] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white opacity-0 shadow-[3px_3px_0px_#C23B3B] transition-opacity group-hover:opacity-100 md:block">
              Sign out
            </span>
          )}
        </button>
      </aside>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-between border border-[#1F1E1C] bg-[#FFFFFF] p-1.5 shadow-[3px_3px_0px_#DAD6CD] md:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                active ? 'bg-[#3A4FD1] text-white' : 'text-[#6B6F76]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label.split(' ')[0]}</span>
              {item.badge && item.badge > 0 ? (
                <span className="mono absolute top-1 right-2 h-2 w-2 bg-[#E0A23A]" />
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleSignOut}
          title="Sign out"
          className="flex flex-col items-center gap-0.5 px-2.5 py-2 text-[10px] font-medium text-[#C23B3B]"
        >
          <LogOut className="h-4 w-4" />
          <span>Exit</span>
        </button>
      </nav>

      {/* MAIN CONTENT SHELL */}
      <div
        className={`relative z-10 mx-auto max-w-[1440px] px-4 pt-5 transition-[padding] duration-300 ease-out sm:px-8 ${
          sidebarOpen ? 'md:pl-68' : 'md:pl-24'
        }`}
      >
        {/* TOP TACTILE PILL BAR */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CD] pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/" className="mr-1 flex items-center gap-2 md:hidden">
              <img src="/logo.png" alt="Fuse" className="h-7 w-7 object-cover" />
            </Link>

            {fuses.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] p-1">
                {fuses.map((f) => {
                  const selected = f.fuseId === selectedFuseId;
                  const dotColor =
                    f.status === 'ACTIVE'
                      ? 'bg-[#6E8A6A]'
                      : f.status === 'TRIPPED'
                        ? 'bg-[#E0A23A]'
                        : 'bg-[#C23B3B]';
                  return (
                    <button
                      key={f.fuseId}
                      type="button"
                      onClick={() => setSelectedFuseId(f.fuseId)}
                      className={`mono inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
                        selected
                          ? 'bg-[#1F1E1C] text-white'
                          : 'text-[#54524E] hover:bg-[#EFEBE2]'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                      <span>{f.agentTokenAddress}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="mono rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-3.5 py-1.5 text-xs text-[#6B6F76]">
                No Fuses armed yet
              </span>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#3A4FD1] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#3245AC]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Fuse
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {sandboxInfo?.contractAddress && (
              <a
                href={sandboxInfo.contractAddress.explorerUrl ?? 'https://ccdexplorer.io/testnet/contract/13230/0'}
                target="_blank"
                rel="noreferrer"
                className="mono inline-flex items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-3 py-1.5 text-[11px] font-semibold text-[#1F1E1C] transition-colors hover:border-[#3A4FD1] hover:text-[#3A4FD1]"
              >
                <span className="h-2 w-2 rounded-full bg-[#6E8A6A]" />
                &lt;{sandboxInfo.contractAddress.index},{sandboxInfo.contractAddress.subindex}&gt;
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            <button
              type="button"
              onClick={handleConnectWallet}
              className={`mono inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                sessionMode === 'wallet' && walletAccount
                  ? 'border-[#6E8A6A] bg-[#DEF2DB] text-[#2E402C]'
                  : 'border-[#DAD6CD] bg-[#FFFFFF] text-[#1F1E1C] hover:border-[#3A4FD1]'
              }`}
            >
              {sessionMode === 'wallet' && walletAccount ? (
                <>
                  <Wallet className="h-3.5 w-3.5" />
                  {shortenHash(walletAccount, 5, 4)}
                </>
              ) : (
                <>
                  <FlaskConical className="h-3.5 w-3.5 text-[#E0A23A]" />
                  Sandbox Operator
                </>
              )}
            </button>

            <Link
              href="/docs"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F1E1C] transition-colors hover:border-[#3A4FD1] hover:text-[#3A4FD1]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Docs
            </Link>
          </div>
        </header>

        {(walletError || actionError) && (
          <div className="mt-5 flex items-center justify-between gap-3 border border-[#C23B3B] bg-[#FFE4E1] px-4 py-3 text-xs text-[#912727]">
            <span>{actionError ?? walletError}</span>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setWalletError(null);
              }}
              className="mono text-[10px] font-bold uppercase underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB CONTENT */}
        <div key={activeTab} className="animate-panel-enter mt-6 space-y-6">
          {/* ================= OVERVIEW COCKPIT ================= */}
          {activeTab === 'overview' && (
            <>
              {!state || !policy ? (
                <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF] shadow-[3px_3px_0px_#3A4FD1]">
                  <div className="corner-ticks-bottom grid grid-cols-1 lg:grid-cols-12">
                    <div className="flex flex-col justify-between p-8 sm:p-12 lg:col-span-7 lg:border-r lg:border-[#DAD6CD]">
                      <div>
                        <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                          ZERO-KEY AGENT GUARD
                        </span>
                        <h2 className="font-display mt-5 text-3xl leading-[1.12] font-medium tracking-[-0.035em] sm:text-4xl">
                          Guard your first AI agent in 10 seconds.
                        </h2>
                        <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#6B6F76] sm:text-base">
                          Lock down spend limits, verify every seller against CIS-8004, and wire a
                          1-click on-chain kill switch without ever handing private keys to the AI.
                        </p>

                        <div className="mt-8 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                          {[
                            ['01', 'Set Caps', 'Max per payment, total budget & speed limits'],
                            ['02', 'Wrap MCP', 'Pre-filled fuse_sk_... & fuse wrap command'],
                            ['03', '1-Click Kill', 'Instant freeze recorded on Concordium'],
                          ].map(([num, title, desc]) => (
                            <div key={num} className="bg-[#FBF6ED] p-4">
                              <div className="mono text-[10px] font-bold text-[#3A4FD1]">{num}</div>
                              <div className="font-display mt-1 text-sm font-semibold text-[#1F1E1C]">
                                {title}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[#6B6F76]">{desc}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-8 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveTab('create')}
                          className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1F1E1C] px-7 text-sm font-medium text-white transition-colors hover:bg-[#3A4FD1]"
                        >
                          <Plus className="h-4 w-4" />
                          Create your first Fuse
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('receipts')}
                          className="inline-flex h-11 items-center gap-2 rounded-full border border-[#DAD6CD] bg-[#FBF6ED] px-5 text-xs font-semibold text-[#1F1E1C] transition-colors hover:border-[#1F1E1C]"
                        >
                          Browse CIS-8004 Directory
                        </button>
                      </div>
                    </div>

                    <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden bg-[#1F1E1C] p-8 text-[#F3F1EC] lg:col-span-5">
                      <img
                        src="/art/athena-guard.jpg"
                        alt="Classical halftone guard artwork"
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-45"
                      />
                      <div
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1F1E1C]/90 via-[#1F1E1C]/35 to-[#1F1E1C]/20"
                        aria-hidden="true"
                      />
                      <div className="relative z-10 flex items-center justify-between">
                        <span className="mono border border-white/25 bg-[#1F1E1C]/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-white">
                          CONCORDIUM TESTNET
                        </span>
                        <span className="mono text-xs font-semibold text-[#C9D6FE]">
                          &lt;{sandboxInfo?.contractAddress?.index ?? '13230'}, {sandboxInfo?.contractAddress?.subindex ?? '0'}&gt;
                        </span>
                      </div>
                      <div className="relative z-10 mt-16 border border-white/20 bg-[#1F1E1C]/90 p-5">
                        <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#DEF2DB]">
                          HARDWARE VAULT READY
                        </div>
                        <div className="font-display mt-1.5 text-lg font-medium text-white">
                          Keys never enter the prompt or MCP context.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* PHYSICAL CIRCUIT BREAKER BAR */}
                  <div className="corner-ticks border border-[#1F1E1C] bg-[#FFFFFF]">
                    <div className="corner-ticks-bottom">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#FBF6ED] px-5 py-2.5">
                        <span className="mono text-[10px] font-semibold uppercase tracking-widest text-[#6B6F76]">
                          CIRCUIT BREAKER · FUSE {shortenHash(state.fuseId, 8, 6)}
                        </span>
                        {state.onChainStatus && (
                          <span className="mono bg-[#EFEBE2] px-2 py-0.5 text-[10px] font-semibold text-[#54524E]">
                            Chain: {state.onChainStatus}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-4">
                          <div
                            className={`flex h-12 w-12 shrink-0 items-center justify-center border ${statusTone.bg} ${statusTone.border}`}
                          >
                            <span className={`h-3.5 w-3.5 ${statusTone.dot}`} />
                          </div>
                          <div>
                            <div className={`mono text-xs font-bold uppercase tracking-wider ${statusTone.text}`}>
                              {statusTone.headline}
                            </div>
                            <p className="mt-1 text-sm text-[#6B6F76]">
                              Guarding agent{' '}
                              <span className="mono font-semibold text-[#1F1E1C]">
                                {policy.agentTokenAddress}
                              </span>
                              {state.tripReason ? ` · ${state.tripReason}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={busyAction !== null || state.status === 'KILLED'}
                            onClick={() => handleKillFuse(state.fuseId)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#C23B3B] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#912727] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {busyAction === 'kill' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <OctagonAlert className="h-3.5 w-3.5" />
                            )}
                            Kill Switch
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleAnchorAudit(state.fuseId)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-4 text-xs font-semibold text-[#3A4FD1] transition-colors hover:bg-[#3A4FD1] hover:text-white disabled:opacity-50"
                          >
                            {busyAction === 'anchor' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Anchor className="h-3.5 w-3.5" />
                            )}
                            Anchor Root
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleResetFuse(state.fuseId)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FBF6ED] px-4 text-xs font-semibold text-[#1F1E1C] transition-colors hover:border-[#1F1E1C] disabled:opacity-50"
                          >
                            {busyAction === 'reset' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                            Reset
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3 SEGMENTED METRIC TILES (hairline bento grid) */}
                  <div className="grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] md:grid-cols-3">
                    {/* Tile 1: Budget Used */}
                    <div className="bg-[#FFFFFF] p-6">
                      <div className="mono flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                        <span>Budget Used</span>
                        <span>{usedPct}%</span>
                      </div>
                      <div className="font-display mt-3 flex items-baseline gap-2 text-3xl font-semibold tracking-tight tabular-nums">
                        <span>{formatMicroUnits(spentBig.toString(), policy.asset)}</span>
                        <span className="text-sm font-medium text-[#6B6F76]">
                          / {formatMicroUnits(maxBig.toString(), policy.asset)}
                        </span>
                      </div>
                      <div className="mt-5 grid grid-cols-10 gap-1.5">
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const filled = idx < activeSegments;
                          const tone =
                            usedPct >= 90
                              ? 'bg-[#C23B3B]'
                              : usedPct >= 70
                                ? 'bg-[#E2664B]'
                                : 'bg-[#3A4FD1]';
                          return (
                            <div
                              key={idx}
                              className={`h-3 transition-colors ${filled ? tone : 'bg-[#EFEBE2]'}`}
                            />
                          );
                        })}
                      </div>
                      <p className="mt-3 text-xs text-[#6B6F76]">
                        Max {formatMicroUnits(policy.maxPerTxAmount, policy.asset)} per tx
                      </p>
                    </div>

                    {/* Tile 2: Velocity Window */}
                    <div className="bg-[#FFFFFF] p-6">
                      <div className="mono flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                        <span>Velocity Window</span>
                        <span>{windowSec}s burst</span>
                      </div>
                      <div className="font-display mt-3 flex items-baseline gap-2 text-3xl font-semibold tracking-tight tabular-nums">
                        <span>{recentTxCount}</span>
                        <span className="text-sm font-medium text-[#6B6F76]">
                          / {maxTxCount} tx allowed
                        </span>
                      </div>
                      <div className="mt-5 flex gap-1.5">
                        {Array.from({ length: Math.min(10, Math.max(3, maxTxCount)) }).map((_, idx) => (
                          <div
                            key={idx}
                            className={`h-3 flex-1 ${
                              idx < recentTxCount
                                ? recentTxCount >= maxTxCount
                                  ? 'bg-[#E0A23A]'
                                  : 'bg-[#6E8A6A]'
                                : 'bg-[#EFEBE2]'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="mt-3 text-xs text-[#6B6F76]">
                        Total settled: {state.txCount} transaction{state.txCount === 1 ? '' : 's'}
                      </p>
                    </div>

                    {/* Tile 3: Identity & ZK Guard */}
                    <div className="bg-[#FFFFFF] p-6">
                      <div className="mono flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                        <span>Human Proof</span>
                        <Fingerprint className="h-4 w-4 text-[#3A4FD1]" />
                      </div>
                      <div className="font-display mt-3 text-2xl font-semibold tracking-tight">
                        Verified Zero-Key
                      </div>
                      <div className="mono mt-4 flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-[11px] text-[#54524E]">
                        <span>{shortenHash(zkCommitmentId, 8, 6)}</span>
                        <span className="text-[#3A4FD1]">{zkVerifierMode}</span>
                      </div>
                      <p className="mt-3 text-xs text-[#6B6F76]">
                        {pendingApprovals.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab('approvals')}
                            className="font-semibold text-[#6F4A03] underline"
                          >
                            {pendingApprovals.length} approval waiting →
                          </button>
                        ) : (
                          'No pending approvals'
                        )}
                      </p>
                    </div>
                  </div>

                  {/* 2-COLUMN SPLIT: GUARDED SCOPE + LIVE GRAPHITE LOGS */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* Left: Services & Guardrails */}
                    <div className="flex flex-col justify-between border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-5">
                      <div>
                        <div className="flex items-center justify-between border-b border-[#DAD6CD] pb-3">
                          <h3 className="font-display text-base font-semibold">Guarded Scope</h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab('connect')}
                            className="mono text-[11px] font-semibold text-[#3A4FD1] hover:underline"
                          >
                            Connect MCP →
                          </button>
                        </div>

                        <div className="mt-4 space-y-2.5">
                          <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-3">
                            <div className="flex items-center gap-3">
                              <span className={`h-2.5 w-2.5 ${statusTone.dot}`} />
                              <div>
                                <div className="text-xs font-semibold">MCP Wrapper &amp; Proxy</div>
                                <div className="mono text-[11px] text-[#6B6F76]">
                                  {policy.allowedOrigins.join(', ')}
                                </div>
                              </div>
                            </div>
                            <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                              {state.status}
                            </span>
                          </div>

                          <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-3">
                            <div className="flex items-center gap-3">
                              <span className="h-2.5 w-2.5 bg-[#3A4FD1]" />
                              <div>
                                <div className="text-xs font-semibold">CIS-8004 Firewall</div>
                                <div className="mono text-[11px] text-[#6B6F76]">
                                  Agent {policy.agentTokenAddress}
                                </div>
                              </div>
                            </div>
                            <span className="mono text-[10px] font-bold uppercase text-[#3A4FD1]">
                              Strict
                            </span>
                          </div>

                          <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-3">
                            <div className="flex items-center gap-3">
                              <span className="h-2.5 w-2.5 bg-[#E0A23A]" />
                              <div>
                                <div className="text-xs font-semibold">Ask Human Above</div>
                                <div className="mono text-[11px] text-[#6B6F76]">
                                  {policy.stepUpThresholdAmount
                                    ? formatMicroUnits(policy.stepUpThresholdAmount, policy.asset)
                                    : 'No step-up threshold'}
                                </div>
                              </div>
                            </div>
                            <span className="mono text-[10px] font-bold uppercase text-[#6F4A03]">
                              202 Pause
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 flex gap-2 border-t border-[#DAD6CD] pt-4">
                        <button
                          type="button"
                          onClick={() => setActiveTab('attacks')}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1F1E1C] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#3A4FD1]"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          Run Attack Test
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('receipts')}
                          className="inline-flex items-center justify-center rounded-full border border-[#DAD6CD] px-4 py-2 text-xs font-medium text-[#1F1E1C] transition-colors hover:border-[#1F1E1C]"
                        >
                          Audit Log
                        </button>
                      </div>
                    </div>

                    {/* Right: Graphite Live Logs Terminal */}
                    <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-7">
                      <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                        <div className="mono flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
                          <span className="h-2 w-2 bg-[#6E8A6A]" />
                          Live Logs ({activeFuse.events.length} events)
                        </div>
                        {state.onChainTxHash && (
                          <a
                            href={`https://ccdexplorer.io/testnet/transaction/${state.onChainTxHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mono inline-flex items-center gap-1 text-[11px] text-[#C9D6FE] hover:underline"
                          >
                            On-Chain {shortenHash(state.onChainTxHash, 6, 4)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      <div className="mono max-h-64 space-y-2 overflow-y-auto pr-1 text-[11px] leading-relaxed">
                        {activeFuse.events.length === 0 ? (
                          <div className="py-10 text-center text-white/45">
                            No activity yet — run a test in Attack Lab or connect your agent via `fuse wrap`.
                          </div>
                        ) : (
                          [...activeFuse.events].reverse().slice(0, 14).map((ev) => {
                            const kind = ev.payload.kind;
                            const badgeTone =
                              kind.includes('SETTLED') || kind.includes('ACTIVE') || kind.includes('ANCHORED')
                                ? 'text-[#DEF2DB]'
                                : kind.includes('TRIP') || kind.includes('KILL') || kind.includes('DENY')
                                  ? 'text-[#FFE4E1]'
                                  : 'text-[#FFE7C7]';
                            return (
                              <div key={ev.eventHash} className="flex items-start gap-3 border-b border-white/5 pb-1.5">
                                <span className="shrink-0 text-white/40">
                                  #{String(ev.payload.sequence).padStart(2, '0')}
                                </span>
                                <span className={`w-36 shrink-0 font-semibold ${badgeTone}`}>{kind}</span>
                                <span className="min-w-0 flex-1 truncate text-white/75">
                                  {ev.payload.reason ?? ev.payload.path ?? ev.payload.targetOrigin ?? 'Verified event'}
                                </span>
                                {ev.payload.txHash && (
                                  <a
                                    href={`https://ccdexplorer.io/testnet/transaction/${ev.payload.txHash}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="shrink-0 text-[#4C93C9] hover:underline"
                                  >
                                    {shortenHash(ev.payload.txHash, 4, 4)}
                                  </a>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* ================= NEW FUSE CREATOR (12-COL POLICY STUDIO) ================= */}
          {activeTab === 'create' && (
            <form onSubmit={handleCreateFuse} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left 7 cols: Controls & Quick-Pick Presets */}
              <div className="space-y-6 border border-[#1F1E1C] bg-[#FFFFFF] p-6 sm:p-8 lg:col-span-7">
                <div className="border-b border-[#DAD6CD] pb-5">
                  <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    POLICY STUDIO
                  </span>
                  <h2 className="font-display mt-1.5 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
                    Set up a new Fuse
                  </h2>
                  <p className="mt-1.5 text-sm text-[#6B6F76]">
                    Choose a guardrail profile and spend caps. You&apos;ll get your{' '}
                    <span className="mono font-semibold text-[#1F1E1C]">fuse_sk_...</span> key right after signing.
                  </p>
                </div>

                {/* 2 Mode Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('agent')}
                    className={`border p-4 text-left transition-all ${
                      preset === 'agent'
                        ? 'border-[#1F1E1C] bg-[#FBF6ED] shadow-[3px_3px_0px_#3A4FD1]'
                        : 'border-[#DAD6CD] bg-[#FFFFFF] hover:border-[#1F1E1C]'
                    }`}
                  >
                    <div className="mono flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span className="text-[#3A4FD1]">AI Agent</span>
                      {preset === 'agent' && <span className="bg-[#3A4FD1] px-1.5 py-0.5 text-white">SELECTED</span>}
                    </div>
                    <div className="font-display mt-1.5 text-base font-semibold">Autonomous within caps</div>
                    <p className="mt-1 text-xs text-[#6B6F76]">0.05 max/tx · 0.25 total · 5 tx / 60s</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPreset('human')}
                    className={`border p-4 text-left transition-all ${
                      preset === 'human'
                        ? 'border-[#1F1E1C] bg-[#FBF6ED] shadow-[3px_3px_0px_#E0A23A]'
                        : 'border-[#DAD6CD] bg-[#FFFFFF] hover:border-[#1F1E1C]'
                    }`}
                  >
                    <div className="mono flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span className="text-[#6F4A03]">Human-Supervised</span>
                      {preset === 'human' && <span className="bg-[#1F1E1C] px-1.5 py-0.5 text-white">SELECTED</span>}
                    </div>
                    <div className="font-display mt-1.5 text-base font-semibold">Ask human early</div>
                    <p className="mt-1 text-xs text-[#6B6F76]">0.02 max/tx · pause above 0.005 CCD</p>
                  </button>
                </div>

                {/* Identity & Origin Row */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="block">
                    <span className="mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      Agent Token (CIS-8004)
                    </span>
                    <input
                      type="text"
                      required
                      value={boundAgentToken}
                      onChange={(e) => setBoundAgentToken(e.target.value)}
                      className="mono mt-1.5 w-full border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                    />
                  </label>

                  <label className="block">
                    <span className="mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      Asset
                    </span>
                    <select
                      value={formAsset}
                      onChange={(e) => setFormAsset(e.target.value)}
                      className="mono mt-1.5 w-full border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                    >
                      <option value="CCD">CCD (Testnet)</option>
                      <option value="USDR">USDR (PLT)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      Allowed Origin
                    </span>
                    <input
                      type="url"
                      required
                      value={formAllowedOrigin}
                      onChange={(e) => setFormAllowedOrigin(e.target.value)}
                      className="mono mt-1.5 w-full border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                    />
                  </label>
                </div>

                {/* Tactile Spend Caps + Quick-Pick Chips */}
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                    <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      <span>Max Per Payment</span>
                      <span className="font-bold text-[#3A4FD1]">{formatMicroUnits(formMaxPerTx || '0', formAsset)}</span>
                    </div>
                    <input
                      type="text"
                      required
                      value={formMaxPerTx}
                      onChange={(e) => setFormMaxPerTx(e.target.value)}
                      className="mono mt-2 w-full border border-[#DAD6CD] bg-[#FFFFFF] px-3 py-2 text-sm outline-none focus:border-[#3A4FD1]"
                    />
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {[
                        ['10000', '0.01'],
                        ['50000', '0.05'],
                        ['100000', '0.1'],
                        ['500000', '0.5'],
                      ].map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setFormMaxPerTx(val!)}
                          className={`mono rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                            formMaxPerTx === val
                              ? 'border-[#3A4FD1] bg-[#3A4FD1] text-white'
                              : 'border-[#DAD6CD] bg-[#FFFFFF] text-[#54524E] hover:border-[#1F1E1C]'
                          }`}
                        >
                          {lbl} {formAsset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                    <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      <span>Total Budget Cap</span>
                      <span className="font-bold text-[#3A4FD1]">{formatMicroUnits(formMaxTotal || '0', formAsset)}</span>
                    </div>
                    <input
                      type="text"
                      required
                      value={formMaxTotal}
                      onChange={(e) => setFormMaxTotal(e.target.value)}
                      className="mono mt-2 w-full border border-[#DAD6CD] bg-[#FFFFFF] px-3 py-2 text-sm outline-none focus:border-[#3A4FD1]"
                    />
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {[
                        ['100000', '0.1'],
                        ['250000', '0.25'],
                        ['1000000', '1.0'],
                        ['5000000', '5.0'],
                      ].map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setFormMaxTotal(val!)}
                          className={`mono rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                            formMaxTotal === val
                              ? 'border-[#3A4FD1] bg-[#3A4FD1] text-white'
                              : 'border-[#DAD6CD] bg-[#FFFFFF] text-[#54524E] hover:border-[#1F1E1C]'
                          }`}
                        >
                          {lbl} {formAsset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Step-up + Velocity */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="block">
                    <span className="mono flex justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      <span>Ask Human Above</span>
                      <span className="text-[#6F4A03]">{formatMicroUnits(formStepUp || '0', formAsset)}</span>
                    </span>
                    <input
                      type="text"
                      value={formStepUp}
                      onChange={(e) => setFormStepUp(e.target.value)}
                      className="mono mt-1.5 w-full border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                    />
                  </label>

                  <div>
                    <span className="mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      Burst Limit (tx)
                    </span>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {[3, 5, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setFormMaxTxCount(n)}
                          className={`mono flex-1 border py-2 text-xs font-semibold ${
                            formMaxTxCount === n
                              ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                              : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C]'
                          }`}
                        >
                          {n}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                      Window (sec)
                    </span>
                    <input
                      type="number"
                      min={10}
                      required
                      value={formWindowSec}
                      onChange={(e) => setFormWindowSec(Number(e.target.value) || 60)}
                      className="mono mt-1.5 w-full border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-3 border border-[#DAD6CD] bg-[#FBF6ED] p-3.5 text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    checked={formTripOnScope}
                    onChange={(e) => setFormTripOnScope(e.target.checked)}
                    className="h-4 w-4 accent-[#3A4FD1]"
                  />
                  <span>Freeze the entire agent immediately if it calls an unapproved domain</span>
                </label>
              </div>

              {/* Right 5 cols: Live Breaker Blueprint Preview + Submit */}
              <div className="lg:col-span-5">
                <div className="corner-ticks sticky top-6 border border-[#1F1E1C] bg-[#1F1E1C] text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1]">
                  <div className="corner-ticks-bottom p-6 sm:p-7">
                    <div className="mono flex items-center justify-between border-b border-white/15 pb-3 text-[10px] font-semibold uppercase tracking-widest text-white/75">
                      <span>BREAKER BLUEPRINT</span>
                      <span className="bg-[#3A4FD1] px-2 py-0.5 text-white">READY TO ARM</span>
                    </div>

                    {/* Visual Wire Diagram */}
                    <div className="my-6 flex items-center justify-between gap-2 border border-white/15 bg-white/5 p-3.5 text-center">
                      <div className="min-w-0 flex-1 border border-white/15 bg-white/5 p-2">
                        <div className="mono text-[9px] text-white/55">AI AGENT</div>
                        <div className="mono truncate text-[11px] font-semibold text-white">{boundAgentToken}</div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#4C93C9]" />
                      <div className="border border-[#3A4FD1] bg-[#3A4FD1]/25 px-2.5 py-2">
                        <div className="mono text-[9px] text-[#C9D6FE]">FUSE</div>
                        <div className="mono text-[10px] font-bold text-white">GUARD</div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6E8A6A]" />
                      <div className="min-w-0 flex-1 border border-white/15 bg-white/5 p-2">
                        <div className="mono text-[9px] text-white/55">CHAIN</div>
                        <div className="mono text-[11px] font-semibold text-[#DEF2DB]">
                          &lt;{sandboxInfo?.contractAddress?.index ?? '13230'},0&gt;
                        </div>
                      </div>
                    </div>

                    {/* Live Readout Rows */}
                    <div className="mono divide-y divide-white/10 text-xs">
                      <div className="flex justify-between py-2.5">
                        <span className="text-white/60">Max per payment</span>
                        <span className="font-semibold text-white">{formatMicroUnits(formMaxPerTx || '0', formAsset)}</span>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <span className="text-white/60">Total budget cap</span>
                        <span className="font-semibold text-[#C9D6FE]">{formatMicroUnits(formMaxTotal || '0', formAsset)}</span>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <span className="text-white/60">Ask human above</span>
                        <span className="font-semibold text-[#FFE7C7]">
                          {formStepUp ? formatMicroUnits(formStepUp, formAsset) : 'Disabled'}
                        </span>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <span className="text-white/60">Velocity limit</span>
                        <span className="font-semibold text-white">{formMaxTxCount} tx / {formWindowSec}s</span>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <span className="text-white/60">CIS-8004 Firewall</span>
                        <span className="font-semibold text-[#DEF2DB]">Strict + Zero-Key</span>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#3A4FD1] px-6 text-sm font-semibold text-white transition-colors hover:bg-white hover:text-[#1F1E1C] disabled:opacity-60"
                    >
                      {busyAction === 'create' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Signing &amp; Registering...
                        </>
                      ) : (
                        <>
                          <Check className="h-4 w-4" />
                          Arm Fuse &amp; Get API Key
                        </>
                      )}
                    </button>

                    <p className="mono mt-3 text-center text-[10px] text-white/50">
                      Registers on Concordium Testnet &amp; mints one-time fuse_sk_...
                    </p>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* ================= CONNECT & MCP ================= */}
          {activeTab === 'connect' && (
            <div className="space-y-5">
              {/* Top 3-Step Pipeline Strip */}
              <div className="grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                {[
                  ['01 · YOUR AI AGENT', 'Claude, Cursor, or custom script sends tool & payment requests'],
                  ['02 · FUSE WRAP / PROXY', 'Authenticates bearer key, checks budget & CIS-8004 seller'],
                  ['03 · CUSTODY VAULT', 'Signs on Concordium only if armed & within rules — 0 keys exposed'],
                ].map(([title, desc]) => (
                  <div key={title} className="bg-[#FBF6ED] p-4">
                    <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                      {title}
                    </div>
                    <p className="mt-1 text-xs text-[#54524E]">{desc}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Key & Identity Card */}
                <div className="space-y-4 border border-[#1F1E1C] bg-[#FFFFFF] p-6 shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                    Agent Identity &amp; Key
                  </h2>
                  <p className="text-sm text-[#6B6F76]">
                    Every command you copy here is locked to one Fuse. That&apos;s how the console knows which agent is calling — and how Kill Switch freezes its tools immediately.
                  </p>

                  <div className="space-y-3 pt-2">
                    <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                      <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                        <span>FUSE_ID</span>
                        {selectedFuseId && (
                          <button
                            type="button"
                            onClick={() => copyText('fuseId', selectedFuseId)}
                            className="text-[#3A4FD1] hover:underline"
                          >
                            {copiedId === 'fuseId' ? 'Copied!' : 'Copy'}
                          </button>
                        )}
                      </div>
                      <div className="mono mt-1 break-all text-xs font-semibold">
                        {selectedFuseId ?? 'Create a Fuse first'}
                      </div>
                    </div>

                    <div className="border border-[#3A4FD1] bg-[#E4EBFE]/55 p-3.5">
                      <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#3245AC]">
                        <span>FUSE_API_KEY (No wallet keys inside)</span>
                        {currentApiKey && (
                          <button
                            type="button"
                            onClick={() => copyText('apiKey', currentApiKey)}
                            className="text-[#3A4FD1] hover:underline"
                          >
                            {copiedId === 'apiKey' ? 'Copied!' : 'Copy'}
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={manualApiKey || currentApiKey}
                        onChange={(e) => setManualApiKey(e.target.value)}
                        placeholder="fuse_sk_... (minted on New Fuse)"
                        className="mono mt-1.5 w-full border border-[#C9D6FE] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                      />
                    </div>
                  </div>
                </div>

                {/* Ready-to-Paste Setup Snippets */}
                <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                    <div className="inline-flex rounded-full bg-white/10 p-1">
                      {(
                        [
                          ['wrap', 'fuse wrap (Any MCP)'],
                          ['claude', 'Claude / Cursor JSON'],
                          ['sdk', 'Agent SDK'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setSnippetTab(id)}
                          className={`rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                            snippetTab === id ? 'bg-[#3A4FD1] text-white' : 'text-white/70 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'snippet',
                          snippetTab === 'wrap'
                            ? wrapSnippet
                            : snippetTab === 'claude'
                              ? claudeSnippet
                              : sdkSnippet,
                        )
                      }
                      className="mono inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-semibold text-[#1F1E1C] transition-colors hover:bg-[#E4EBFE]"
                    >
                      {copiedId === 'snippet' ? <Check className="h-3.5 w-3.5 text-[#6E8A6A]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedId === 'snippet' ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <pre className="mono mt-4 overflow-x-auto text-xs leading-relaxed text-[#E4EBFE]">
                    {snippetTab === 'wrap'
                      ? wrapSnippet
                      : snippetTab === 'claude'
                        ? claudeSnippet
                        : sdkSnippet}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* ================= APPROVALS QUEUE (8/4 SPLIT) ================= */}
          {activeTab === 'approvals' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-8">
                <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                  Human Approvals ({pendingApprovals.length} waiting)
                </h2>
                <p className="mt-1 text-sm text-[#6B6F76]">
                  Whenever your AI requests more than your ask-me-first threshold, it pauses here until you approve or deny.
                </p>

                <div className="mt-6 space-y-3">
                  {pendingApprovals.length === 0 ? (
                    <div className="border border-dashed border-[#DAD6CD] bg-[#FBF6ED] p-12 text-center text-sm text-[#6B6F76]">
                      No requests waiting right now. Trigger an over-threshold request in Attack Lab to test step-up approvals.
                    </div>
                  ) : (
                    pendingApprovals.map((app) => (
                      <div
                        key={app.approvalId}
                        className="flex flex-col justify-between gap-4 border border-[#E0A23A] bg-[#FFE7C7]/45 p-5 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="mono text-[11px] font-bold uppercase text-[#6F4A03]">
                            {app.method} · {formatMicroUnits(app.amount, app.asset)}
                          </div>
                          <div className="mono mt-1 break-all text-xs font-semibold text-[#1F1E1C]">
                            {app.targetUrl}
                          </div>
                          <div className="mono mt-1 text-[11px] text-[#6B6F76]">
                            Approval {app.approvalId.slice(0, 12)} · PayTo {shortenHash(app.payTo, 6, 4)}
                          </div>
                        </div>

                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleApproveStepUp(app.fuseId, app.approvalId)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#6E8A6A] px-5 text-xs font-semibold text-white hover:bg-[#5B7457]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleDenyStepUp(app.fuseId, app.approvalId)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#C23B3B] px-5 text-xs font-semibold text-white hover:bg-[#912727]"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Deny
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-4 lg:col-span-4">
                <div className="border border-[#1F1E1C] bg-[#FBF6ED] p-6 shadow-[3px_3px_0px_#E0A23A]">
                  <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#6F4A03]">
                    STEP-UP RULE
                  </span>
                  <h3 className="font-display mt-2 text-lg font-semibold">
                    {policy?.stepUpThresholdAmount
                      ? `Paused above ${formatMicroUnits(policy.stepUpThresholdAmount, policy.asset)}`
                      : 'No step-up threshold set'}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#54524E]">
                    Approvals require your operator signature and are single-use (`CONSUMED` after settlement). Denied requests lock out retries with `403`.
                  </p>
                </div>

                <div className="border border-[#DAD6CD] bg-[#FFFFFF] p-6">
                  <h3 className="mono text-xs font-semibold uppercase tracking-wider text-[#6B6F76]">
                    Past Decisions ({resolvedApprovals.length})
                  </h3>
                  {resolvedApprovals.length === 0 ? (
                    <p className="mt-3 text-xs text-[#6B6F76]">No past approvals recorded for this Fuse yet.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#DAD6CD]">
                      {resolvedApprovals.map((app) => (
                        <div key={app.approvalId} className="flex items-center justify-between py-3 text-xs">
                          <span className="mono truncate pr-2">{app.targetUrl}</span>
                          <span className="mono shrink-0 font-bold uppercase text-[#54524E]">{app.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= ATTACK LAB ================= */}
          {activeTab === 'attacks' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-5">
                <div>
                  <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                    Attack Lab
                  </h2>
                  <p className="mt-1 text-sm text-[#6B6F76]">
                    Fire real requests through <span className="mono text-xs">/api/proxy/fetch</span> using your selected Fuse&apos;s API key.
                  </p>
                </div>

                {!selectedFuseId || !currentApiKey ? (
                  <div className="border border-[#E0A23A] bg-[#FFE7C7]/50 p-4 text-xs text-[#6F4A03]">
                    Create a Fuse or paste its <span className="mono font-semibold">fuse_sk_...</span> API key in Connect &amp; MCP first.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        runBusy('attack:safe', async () => {
                          await handleRunProxyRequest({
                            label: 'Safe x402 Payment',
                            url: `${originUrl}/api/x402/agent-intel/${encodeURIComponent(boundAgentToken || '12802,0:1')}?amount=10000`,
                            method: 'GET',
                          });
                        })
                      }
                      className="flex flex-col justify-between border border-[#6E8A6A] bg-[#DEF2DB]/60 p-4 text-left transition-colors hover:bg-[#DEF2DB]"
                    >
                      <Zap className="h-4 w-4 text-[#2E402C]" />
                      <div className="mt-4">
                        <div className="text-sm font-semibold text-[#2E402C]">Safe Payment</div>
                        <div className="mt-0.5 text-xs text-[#2E402C]/80">Verified CIS-8004 seller</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        runBusy('attack:trap', async () => {
                          await handleRunProxyRequest({
                            label: 'Scam Injection Trap',
                            url: `${originUrl}/api/x402/injection-trap`,
                            method: 'POST',
                          });
                        })
                      }
                      className="flex flex-col justify-between border border-[#C23B3B] bg-[#FFE4E1]/70 p-4 text-left transition-colors hover:bg-[#FFE4E1]"
                    >
                      <OctagonAlert className="h-4 w-4 text-[#C23B3B]" />
                      <div className="mt-4">
                        <div className="text-sm font-semibold text-[#912727]">Scam Trap</div>
                        <div className="mt-0.5 text-xs text-[#912727]/80">Rogue payTo trips fuse</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        runBusy('attack:over', async () => {
                          await handleRunProxyRequest({
                            label: 'Over-Budget Request',
                            url: `${originUrl}/api/x402/agent-intel/${encodeURIComponent(boundAgentToken || '12802,0:1')}?amount=999999999`,
                            method: 'GET',
                          });
                        })
                      }
                      className="flex flex-col justify-between border border-[#E0A23A] bg-[#FFE7C7]/70 p-4 text-left transition-colors hover:bg-[#FFE7C7]"
                    >
                      <Zap className="h-4 w-4 text-[#6F4A03]" />
                      <div className="mt-4">
                        <div className="text-sm font-semibold text-[#6F4A03]">Over-Budget</div>
                        <div className="mt-0.5 text-xs text-[#6F4A03]/80">Requests 999 CCD spike</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleRunVelocityBurst}
                      className="flex flex-col justify-between border border-[#DAD6CD] bg-[#FBF6ED] p-4 text-left transition-colors hover:border-[#1F1E1C]"
                    >
                      <RefreshCw className="h-4 w-4 text-[#3A4FD1]" />
                      <div className="mt-4">
                        <div className="text-sm font-semibold">3x Burst Loop</div>
                        <div className="mt-0.5 text-xs text-[#6B6F76]">Tests velocity cap</div>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-7">
                <div className="mono mb-4 border-b border-white/10 pb-3 text-xs font-semibold uppercase tracking-wider text-white/80">
                  Execution Stream ({runnerLogs.length})
                </div>
                <div className="space-y-2.5">
                  {runnerLogs.length === 0 ? (
                    <div className="mono py-14 text-center text-xs text-white/45">
                      Run any test on the left to inspect live HTTP &amp; Concordium responses.
                    </div>
                  ) : (
                    runnerLogs.map((log) => (
                      <div key={log.id} className="border border-white/10 bg-white/5 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold">{log.label}</span>
                          <span className="mono bg-white/10 px-2.5 py-0.5 text-[10px] font-bold">
                            HTTP {log.httpStatus} · {log.fuseOutcome}
                          </span>
                        </div>
                        {(log.reason || log.reasonCode) && (
                          <p className="mono mt-1.5 text-[11px] text-white/75">
                            {log.reasonCode ? `${log.reasonCode}: ` : ''}
                            {log.reason}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                          {log.txHash && (
                            <a
                              href={log.explorerUrl ?? `https://ccdexplorer.io/testnet/transaction/${log.txHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mono inline-flex items-center gap-1 text-[#C9D6FE] hover:underline"
                            >
                              Tx {shortenHash(log.txHash, 6, 4)} <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {log.approvalId && (
                            <button
                              type="button"
                              onClick={() =>
                                runBusy(`retry:${log.approvalId}`, async () => {
                                  await handleRunProxyRequest({
                                    label: `${log.label} (Approved Retry)`,
                                    url: `${originUrl}/api/x402/agent-intel/${encodeURIComponent(boundAgentToken || '12802,0:1')}?amount=30000`,
                                    method: 'GET',
                                    approvalId: log.approvalId,
                                  });
                                })
                              }
                              className="mono rounded-full bg-[#3A4FD1] px-3 py-1 text-[10px] font-bold text-white hover:bg-[#3245AC]"
                            >
                              Retry Approved ({log.approvalId.slice(0, 8)})
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= RECEIPTS & CIS-8004 DIRECTORY ================= */}
          {activeTab === 'receipts' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Audit Ledger */}
              <div className="border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CD] pb-4">
                  <div>
                    <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                      Tamper-Proof Receipts (Art. 12)
                    </h2>
                    {activeFuse && (
                      <p className="mono mt-1 text-[11px] text-[#6B6F76]">
                        Chain: {activeFuse.chainVerification.valid ? 'VALID' : 'BROKEN'} · Root{' '}
                        {shortenHash(activeFuse.chainVerification.latestRoot, 8, 6)}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!activeFuse}
                    onClick={handleExportAudit}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FBF6ED] px-4 text-xs font-semibold hover:border-[#1F1E1C] disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON
                  </button>
                </div>

                <div className="mt-4 space-y-2">
                  {!activeFuse || activeFuse.events.length === 0 ? (
                    <div className="py-12 text-center text-sm text-[#6B6F76]">
                      Select or run a Fuse to inspect its hash-chained receipts.
                    </div>
                  ) : (
                    [...activeFuse.events].reverse().map((ev) => (
                      <div key={ev.eventHash} className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="mono text-xs font-bold text-[#1F1E1C]">
                            #{ev.payload.sequence} · {ev.payload.kind}
                          </span>
                          <span className="mono text-[10px] text-[#6B6F76]">
                            {new Date(ev.payload.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        {ev.payload.reason && (
                          <p className="mt-1 text-xs text-[#54524E]">{ev.payload.reason}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Live CIS-8004 Directory Inspector */}
              <div className="border border-[#DAD6CD] bg-[#FFFFFF] p-6 lg:col-span-5">
                <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                  CIS-8004 Directory
                </h2>
                <p className="mt-1 text-xs text-[#6B6F76]">
                  Live agent identities queried from Concordium Testnet.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void refreshRegistry(registryQuery);
                  }}
                  className="mt-4 flex gap-2"
                >
                  <input
                    type="text"
                    value={registryQuery}
                    onChange={(e) => setRegistryQuery(e.target.value)}
                    placeholder="12802,0:1"
                    className="mono flex-1 border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-[#1F1E1C] px-4 text-xs font-medium text-white hover:bg-[#3A4FD1]"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Lookup
                  </button>
                </form>

                <div className="mt-4 space-y-2.5">
                  {registryAgents.map((ag, i) => {
                    const tokenAddr = ag.token_address ?? `12802,0:${ag.token_id ?? i}`;
                    return (
                      <div key={tokenAddr} className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="min-w-0">
                          <div className="mono text-xs font-bold text-[#1F1E1C]">{tokenAddr}</div>
                          <div className="mono truncate text-[10px] text-[#6B6F76]">
                            {ag.status ?? 'active'} · {ag.agent_wallet ? shortenHash(ag.agent_wallet, 6, 4) : 'no wallet'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setBoundAgentToken(tokenAddr);
                            setActiveTab('create');
                          }}
                          className="mono shrink-0 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-3 py-1 text-[10px] font-bold text-[#3A4FD1] hover:bg-[#3A4FD1] hover:text-white"
                        >
                          Guard
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
