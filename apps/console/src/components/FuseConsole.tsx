'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { WalletApi } from '@concordium/browser-wallet-api-helpers';
import {
  Anchor,
  ArrowRight,
  BellRing,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
  Sparkles,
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
import { clearSession, readSession, writeSession } from '@/lib/session';
import {
  readStoredJson,
  triggerHaptic,
  useHoldToConfirm,
  useOnlineStatus,
  writeStoredJson,
} from '@/lib/ux';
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
type ConnectSnippetTab = 'install' | 'mcp' | 'sdk';

function toMicro(ccd: number): string {
  return Math.max(1000, Math.round(ccd * 1_000_000)).toString();
}

function fmtCcd(ccd: number, asset: string): string {
  const clean = Number(ccd.toFixed(3));
  return `${clean} ${asset}`;
}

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
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [demoState, setDemoState] = useState<'armed' | 'paid' | 'tripped' | 'killed'>('armed');

  // Human-friendly New Guard form state (real CCD numbers + sliders)
  const [preset, setPreset] = useState<PolicyPreset>('agent');
  const [formAsset, setFormAsset] = useState('CCD');
  const [maxPerTxCcd, setMaxPerTxCcd] = useState(0.05);
  const [maxTotalCcd, setMaxTotalCcd] = useState(0.25);
  const [stepUpCcd, setStepUpCcd] = useState(0.02);
  const [formMaxTxCount, setFormMaxTxCount] = useState(5);
  const [formWindowSec, setFormWindowSec] = useState(60);
  const [formAllowedOrigin, setFormAllowedOrigin] = useState('');
  const [formTripOnScope, setFormTripOnScope] = useState(false);
  const [formTtlHours, setFormTtlHours] = useState(24 * 30);
  const [formAlertWebhookUrl, setFormAlertWebhookUrl] = useState('');
  const [alertTestMsg, setAlertTestMsg] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [snippetTab, setSnippetTab] = useState<ConnectSnippetTab>('install');
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [pairTargets, setPairTargets] = useState<string[]>([]);
  const [pairStatus, setPairStatus] = useState<'idle' | 'approving' | 'approved'>('idle');
  const [toast, setToast] = useState<{
    tone: 'info' | 'success';
    title: string;
    detail: string;
  } | null>(null);
  const isOnline = useOnlineStatus();
  const [hydratedPrefs, setHydratedPrefs] = useState(false);

  const activeFuseReqIdRef = useRef(0);
  const activeFuseAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setFormAllowedOrigin(window.location.origin);
    const pairParam = new URLSearchParams(window.location.search).get('pair')?.trim();
    if (pairParam) {
      const codeUpper = pairParam.toUpperCase();
      setPairCode(codeUpper);
      void (async () => {
        try {
          const infoRes = await fetch(`/api/pair/${encodeURIComponent(codeUpper)}/info`);
          if (infoRes.ok) {
            const info = (await infoRes.json()) as { targets?: string[] };
            const targets = Array.isArray(info.targets) ? info.targets : [];
            setPairTargets(targets);
            setToast({
              tone: 'info',
              title: `Pairing Request (${codeUpper})`,
              detail:
                targets.length > 0
                  ? `Ready to link ${targets.join(', ')} — approve or create a guard below.`
                  : 'Ready to link your local AI client — approve or create a guard below.',
            });
          } else {
            setToast({
              tone: 'info',
              title: `Pairing Request (${codeUpper})`,
              detail: 'Approve linking an existing guard or create a new guard to link automatically.',
            });
          }
        } catch {
          setToast({
            tone: 'info',
            title: `Pairing Request (${codeUpper})`,
            detail: 'Approve linking an existing guard or create a new guard to link automatically.',
          });
        }
      })();
    }
    const savedTab = readStoredJson<ConsoleTab>('fuse.console.tab', 'overview');
    const savedSidebar = readStoredJson<boolean>('fuse.console.sidebar', true);
    const savedFuse = readStoredJson<string | null>('fuse.console.selectedFuse', null);
    const cachedFuses = readStoredJson<FuseSummaryDto[]>('fuse.console.cachedFuses', []);
    const cachedSandbox = readStoredJson<SandboxInfoResponse | null>('fuse.console.cachedSandbox', null);
    if (cachedFuses.length > 0) {
      setFuses(cachedFuses);
      setSelectedFuseId((cur) => cur ?? cachedFuses[0]!.fuseId);
    }
    if (cachedSandbox) {
      setSandboxInfo(cachedSandbox);
      setBoundAgentToken(cachedSandbox.agentDefault.tokenAddress);
    }
    const savedDraft = readStoredJson<{
      preset?: PolicyPreset;
      maxPerTxCcd?: number;
      maxTotalCcd?: number;
      stepUpCcd?: number;
      formMaxTxCount?: number;
      formTripOnScope?: boolean;
    } | null>('fuse.console.draftPolicy', null);

    setActiveTab(savedTab);
    setSidebarOpen(savedSidebar);
    if (savedFuse) setSelectedFuseId(savedFuse);
    if (savedDraft) {
      if (savedDraft.preset) setPreset(savedDraft.preset);
      if (typeof savedDraft.maxPerTxCcd === 'number') setMaxPerTxCcd(savedDraft.maxPerTxCcd);
      if (typeof savedDraft.maxTotalCcd === 'number') setMaxTotalCcd(savedDraft.maxTotalCcd);
      if (typeof savedDraft.stepUpCcd === 'number') setStepUpCcd(savedDraft.stepUpCcd);
      if (typeof savedDraft.formMaxTxCount === 'number') setFormMaxTxCount(savedDraft.formMaxTxCount);
      if (typeof savedDraft.formTripOnScope === 'boolean') setFormTripOnScope(savedDraft.formTripOnScope);
    }
    setHydratedPrefs(true);
  }, []);

  const apiKeysStorageKey = `fuse.session.apiKeys.${
    sessionMode === 'wallet' && walletAccount ? walletAccount : 'sandbox'
  }`;

  useEffect(() => {
    setManualApiKey('');
    try {
      const savedKeys = window.sessionStorage.getItem(apiKeysStorageKey);
      if (savedKeys) {
        const parsed = JSON.parse(savedKeys) as Record<string, string>;
        if (parsed && typeof parsed === 'object') {
          setApiKeysByFuse(parsed);
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    setApiKeysByFuse({});
  }, [apiKeysStorageKey]);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.console.tab', activeTab);
  }, [activeTab, hydratedPrefs]);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.console.sidebar', sidebarOpen);
  }, [sidebarOpen, hydratedPrefs]);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.console.selectedFuse', selectedFuseId);
  }, [selectedFuseId, hydratedPrefs]);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.console.draftPolicy', {
      preset,
      maxPerTxCcd,
      maxTotalCcd,
      stepUpCcd,
      formMaxTxCount,
      formTripOnScope,
    });
  }, [preset, maxPerTxCcd, maxTotalCcd, stepUpCcd, formMaxTxCount, formTripOnScope, hydratedPrefs]);

  useEffect(() => {
    const tabByKey: Record<string, ConsoleTab> = {
      '1': 'overview',
      '2': 'create',
      '3': 'connect',
      '4': 'approvals',
      '5': 'attacks',
      '6': 'receipts',
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (tabByKey[e.key]) {
        setActiveTab(tabByKey[e.key]!);
        triggerHaptic('light');
      } else if (e.key === '[') {
        setSidebarOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 10_000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (pairStatus !== 'approved') return;
    const t = setTimeout(() => setPairCode(null), 10_000);
    return () => clearTimeout(t);
  }, [pairStatus]);

  useEffect(() => {
    if (!actionError && !walletError) return;
    const t = setTimeout(() => {
      setActionError(null);
      setWalletError(null);
    }, 10_000);
    return () => clearTimeout(t);
  }, [actionError, walletError]);

  useEffect(() => {
    if (!alertTestMsg) return;
    const t = setTimeout(() => setAlertTestMsg(null), 10_000);
    return () => clearTimeout(t);
  }, [alertTestMsg]);

  function broadcastPairApproved(fuseId: string, targets: string[]) {
    const payload = { type: 'PAIR_APPROVED' as const, fuseId, targets, ts: Date.now() };
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fuse_console_sync');
        ch.postMessage(payload);
        ch.close();
      }
    } catch {
      // Ignore BroadcastChannel errors
    }
    try {
      window.localStorage.setItem('fuse.console.syncEvent', JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
    setTimeout(() => {
      try {
        window.close();
      } catch {
        // Browsers may block closing tabs not opened by window.open()
      }
    }, 2500);
  }

  useEffect(() => {
    const handleSync = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as { type?: string; fuseId?: string; targets?: string[] };
      if (msg.type !== 'PAIR_APPROVED' || !msg.fuseId) return;
      setSelectedFuseId(msg.fuseId);
      setPairCode(null);
      setPairStatus('idle');
      void loadFuses();
      void loadActiveFuse(msg.fuseId);
      const targets = Array.isArray(msg.targets) && msg.targets.length > 0 ? msg.targets.join(', ') : 'AI client';
      setToast({
        tone: 'success',
        title: 'Agent Linked!',
        detail: `Synced ${targets} to guard ${shortenHash(msg.fuseId)}.`,
      });
    };

    let ch: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel('fuse_console_sync');
        ch.onmessage = (event) => handleSync(event.data);
      }
    } catch {
      ch = null;
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'fuse.console.syncEvent' || !event.newValue) return;
      try {
        handleSync(JSON.parse(event.newValue));
      } catch {
        // Ignore invalid payload
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      try {
        ch?.close();
      } catch {
        // Ignore cleanup errors
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyPreset(next: PolicyPreset) {
    setPreset(next);
    if (next === 'agent') {
      setMaxPerTxCcd(0.05);
      setMaxTotalCcd(0.25);
      setStepUpCcd(0.02);
      setFormMaxTxCount(5);
      setFormWindowSec(60);
    } else {
      setMaxPerTxCcd(0.02);
      setMaxTotalCcd(0.1);
      setStepUpCcd(0.005);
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
    writeStoredJson('fuse.console.cachedFuses', data.fuses);
    setSelectedFuseId((cur) => {
      if (cur && data.fuses.some((f) => f.fuseId === cur)) return cur;
      return data.fuses[0]?.fuseId ?? null;
    });
  }, []);

  const loadActiveFuse = useCallback(async (fuseId: string) => {
    activeFuseAbortRef.current?.abort();
    const controller = new AbortController();
    activeFuseAbortRef.current = controller;
    const reqId = ++activeFuseReqIdRef.current;

    try {
      const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}`, {
        signal: controller.signal,
      });
      if (!res.ok || reqId !== activeFuseReqIdRef.current) return;
      const detail = (await res.json()) as FuseDetailDto;
      if (reqId === activeFuseReqIdRef.current) {
        setActiveFuse(detail);
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        // Ignore stale aborted fetch errors cleanly
      }
    }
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
      const [infoRes] = await Promise.all([
        fetch('/api/sandbox'),
        loadFuses(),
        refreshRegistry(),
        ensureZkCommitment(),
      ]);
      if (infoRes.ok) {
        const info = (await infoRes.json()) as SandboxInfoResponse;
        setSandboxInfo(info);
        writeStoredJson('fuse.console.cachedSandbox', info);
        setBoundAgentToken(info.agentDefault.tokenAddress);
      }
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
      writeSession('wallet', accountAddress);
      const vp = await requestWalletHumanityProof(provider);
      await ensureZkCommitment(vp);
    } catch (err) {
      setWalletError(
        err instanceof Error
          ? err.message
          : 'Concordium Browser Wallet not detected.',
      );
    }
  }

  useEffect(() => {
    const session = readSession();
    if (session?.mode === 'wallet') {
      setSessionMode('wallet');
      if (session.account) {
        setWalletAccount(session.account);
      }
      void (async () => {
        try {
          const { provider, accountAddress } = await connectConcordiumWallet();
          setWalletProvider(provider);
          setWalletAccount(accountAddress);
          setSessionMode('wallet');
          writeSession('wallet', accountAddress);
        } catch {
          // Keep saved wallet session account; provider will connect when signing or clicking wallet badge
        }
      })();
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
    if (inFlightRef.current.has(name)) return;
    inFlightRef.current.add(name);
    setBusyAction(name);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      inFlightRef.current.delete(name);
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

      const maxPerTxMicro = toMicro(maxPerTxCcd);
      const maxTotalMicro = toMicro(Math.max(maxPerTxCcd, maxTotalCcd));
      const stepUpMicro = stepUpCcd > 0 ? toMicro(stepUpCcd) : undefined;
      const allowedOrigin = formAllowedOrigin || window.location.origin;
      let signedPolicy: unknown;

      if (sessionMode === 'wallet' && walletProvider && walletAccount && sandboxInfo) {
        const issuedAt = new Date().toISOString();
        const expiresAt = new Date(Date.now() + formTtlHours * 3600_000).toISOString();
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
          maxPerTxAmount: maxPerTxMicro,
          maxTotalBudget: maxTotalMicro,
          stepUpThresholdAmount: stepUpMicro,
          velocityWindow: {
            windowSeconds: formWindowSec,
            maxTxCount: formMaxTxCount,
            maxAmount: maxTotalMicro,
          },
          allowedOrigins: [allowedOrigin],
          allowedPathPatterns: ['*'],
          allowedMethods: ['GET', 'POST'],
          tripOnScopeViolation: formTripOnScope,
          requireVerifiedCounterparty: true,
          alertWebhookUrl: formAlertWebhookUrl.trim() || undefined,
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
              maxPerTxAmount: maxPerTxMicro,
              maxTotalBudget: maxTotalMicro,
              stepUpThresholdAmount: stepUpMicro,
              velocityWindow: {
                windowSeconds: formWindowSec,
                maxTxCount: formMaxTxCount,
                maxAmount: maxTotalMicro,
              },
              allowedOrigins: [allowedOrigin],
              allowedPathPatterns: ['*'],
              allowedMethods: ['GET', 'POST'],
              tripOnScopeViolation: formTripOnScope,
              requireVerifiedCounterparty: true,
              alertWebhookUrl: formAlertWebhookUrl.trim() || undefined,
              ttlSeconds: formTtlHours * 3600,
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
        throw new Error(err.error ?? 'Failed to register guard');
      }

      const created = (await createRes.json()) as {
        fuseId: string;
        apiKey: string;
        onChainTxHash?: string;
      };

      setApiKeysByFuse((prev) => {
        const next = { ...prev, [created.fuseId]: created.apiKey };
        try {
          window.sessionStorage.setItem(apiKeysStorageKey, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
      setManualApiKey(created.apiKey);
      setSelectedFuseId(created.fuseId);
      await Promise.all([loadFuses(), loadActiveFuse(created.fuseId)]);

      if (pairCode && pairStatus !== 'approved') {
        try {
          const pairRes = await fetch(`/api/pair/${encodeURIComponent(pairCode)}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fuseId: created.fuseId, apiKey: created.apiKey }),
          });
          if (pairRes.ok) {
            setPairStatus('approved');
            window.history.replaceState({}, '', window.location.pathname);
            await Promise.all([loadFuses(), loadActiveFuse(created.fuseId)]);
            broadcastPairApproved(created.fuseId, pairTargets);
            setToast({
              tone: 'success',
              title: 'Agent Linked!',
              detail: `Linked ${pairTargets.length > 0 ? pairTargets.join(', ') : 'your AI client'} to guard ${shortenHash(created.fuseId)}. Open Console tabs are synced — you can close this tab.`,
            });
          }
        } catch {
          // Non-fatal; user can still approve via the pairing banner
        }
      }

      setActiveTab('connect');
    });
  }

  async function handleKillFuse(fuseId: string) {
    await runBusy('kill', async () => {
      const prevActive = activeFuse;
      const prevFuses = fuses;

      // Optimistic update for perceived immediacy; rolls back on error
      setActiveFuse((cur) =>
        cur && cur.state.fuseId === fuseId
          ? { ...cur, state: { ...cur.state, status: 'KILLED', tripReason: 'Operator Emergency Stop' } }
          : cur,
      );
      setFuses((cur) =>
        cur.map((f) => (f.fuseId === fuseId ? { ...f, status: 'KILLED' } : f)),
      );

      try {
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
          throw new Error(err.message ?? err.error ?? 'Emergency stop failed');
        }
        triggerHaptic('warning');
        await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
      } catch (err) {
        setActiveFuse(prevActive);
        setFuses(prevFuses);
        throw err;
      }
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
        throw new Error(err.message ?? err.error ?? 'Save proof failed');
      }
      await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
    });
  }

  async function handleResetFuse(fuseId: string) {
    await runBusy('reset', async () => {
      if (!activeFuse || !sandboxInfo) return;
      const oldPolicy = activeFuse.state.signedPolicy.payload;
      const prevTtlMs = Math.max(0, Date.parse(oldPolicy.expiresAt) - Date.parse(oldPolicy.issuedAt));
      const resetTtlMs = Math.max(24 * 30 * 3600_000, Number.isFinite(prevTtlMs) ? prevTtlMs : 0);
      const issuedAt = new Date().toISOString();
      const expiresAt = new Date(Date.now() + resetTtlMs).toISOString();
      const nonce = randomClientNonce(16);

      let newSignedPolicy: { payload: typeof oldPolicy; policyHash: string; operatorSignature: unknown };

      if (sessionMode === 'wallet' && walletProvider && walletAccount) {
        const payload = {
          version: oldPolicy.version,
          fuseId,
          principalAccount: walletAccount,
          principalPublicKey: walletAccount.padEnd(32, '0'),
          principalZkCommitment: oldPolicy.principalZkCommitment,
          agentTokenAddress: oldPolicy.agentTokenAddress,
          agentAccount: oldPolicy.agentAccount,
          network: oldPolicy.network,
          asset: oldPolicy.asset,
          maxPerTxAmount: oldPolicy.maxPerTxAmount,
          maxTotalBudget: oldPolicy.maxTotalBudget,
          ...(oldPolicy.stepUpThresholdAmount
            ? { stepUpThresholdAmount: oldPolicy.stepUpThresholdAmount }
            : {}),
          velocityWindow: oldPolicy.velocityWindow,
          allowedOrigins: oldPolicy.allowedOrigins,
          allowedPathPatterns: oldPolicy.allowedPathPatterns,
          allowedMethods: oldPolicy.allowedMethods,
          tripOnScopeViolation: oldPolicy.tripOnScopeViolation,
          requireVerifiedCounterparty: oldPolicy.requireVerifiedCounterparty,
          ...(oldPolicy.alertWebhookUrl
            ? { alertWebhookUrl: oldPolicy.alertWebhookUrl }
            : {}),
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
              alertWebhookUrl: oldPolicy.alertWebhookUrl,
              ttlSeconds: Math.round(resetTtlMs / 1000),
            },
          }),
        });
        if (!signRes.ok) {
          throw new Error('Failed to sign replacement policy');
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

  async function handleTestAlert(fuseId: string) {
    await runBusy('alert-test', async () => {
      setAlertTestMsg(null);
      const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}/alerts/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: activeFuse?.state.signedPolicy.payload.alertWebhookUrl }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: { deliveredWebhook?: boolean; deliveredTelegram?: boolean; errors?: string[] };
      };
      if (!res.ok || !json.ok) {
        setAlertTestMsg(json.error ?? 'Failed to send test alert');
        return;
      }
      if (json.result?.deliveredWebhook || json.result?.deliveredTelegram) {
        setAlertTestMsg('Test alert delivered');
      } else if (json.result?.errors?.length) {
        setAlertTestMsg(json.result.errors[0] ?? 'Webhook delivery failed');
      } else {
        setAlertTestMsg('Add a webhook URL on this guard or set FUSE_ALERT_WEBHOOK_URL first');
      }
    });
  }

  async function handleApproveStepUp(fuseId: string, approvalId: string) {
    await runBusy(`approve:${approvalId}`, async () => {
      const prevActive = activeFuse;
      setActiveFuse((cur) => {
        if (!cur || !cur.state.pendingApprovals[approvalId]) return cur;
        return {
          ...cur,
          state: {
            ...cur.state,
            pendingApprovals: {
              ...cur.state.pendingApprovals,
              [approvalId]: { ...cur.state.pendingApprovals[approvalId]!, status: 'APPROVED' },
            },
          },
        };
      });

      try {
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
        triggerHaptic('success');
        await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
      } catch (err) {
        setActiveFuse(prevActive);
        throw err;
      }
    });
  }

  async function handleDenyStepUp(fuseId: string, approvalId: string) {
    await runBusy(`deny:${approvalId}`, async () => {
      const prevActive = activeFuse;
      setActiveFuse((cur) => {
        if (!cur || !cur.state.pendingApprovals[approvalId]) return cur;
        return {
          ...cur,
          state: {
            ...cur.state,
            pendingApprovals: {
              ...cur.state.pendingApprovals,
              [approvalId]: { ...cur.state.pendingApprovals[approvalId]!, status: 'DENIED' },
            },
          },
        };
      });

      try {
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
        triggerHaptic('light');
        await Promise.all([loadFuses(), loadActiveFuse(fuseId)]);
      } catch (err) {
        setActiveFuse(prevActive);
        throw err;
      }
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
          label: `Rapid Burst #${i}`,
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
    a.download = `fuse-receipts-${activeFuse.state.fuseId.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Derived Telemetry
  const state = activeFuse?.state;
  const policy = state?.signedPolicy?.payload;
  const allApprovals = state ? Object.values(state.pendingApprovals ?? {}) : [];
  const pendingApprovals = allApprovals.filter((a) => a.status === 'PENDING');
  const resolvedApprovals = allApprovals.filter((a) => a.status !== 'PENDING');

  const spentBig = state ? BigInt(state.spentAmount || '0') : 0n;
  const reservedBig = state ? BigInt(state.reservedAmount || '0') : 0n;
  const maxBig = policy ? BigInt(policy.maxTotalBudget || '1') : 1n;
  const usedPct =
    maxBig > 0n ? Math.min(100, Number(((spentBig + reservedBig) * 100n) / maxBig)) : 0;
  const activeSegments = Math.min(10, Math.max(0, Math.round(usedPct / 10)));

  const nowMs = Date.now();
  const windowSec = policy?.velocityWindow.windowSeconds ?? 60;
  const maxTxCount = policy?.velocityWindow.maxTxCount ?? 5;
  const recentTxCount = state
    ? (state.velocityEntries ?? []).filter((v) => nowMs - v.timestampMs <= windowSec * 1000).length
    : 0;

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://app.fuse.rent';
  const snippetFuseId = selectedFuseId ?? '<GUARD_ID>';
  const snippetApiKey = currentApiKey || '<API_KEY>';

  const installSnippet = 'npx fuse-agent install';

  const mcpUrlSnippet = `${originUrl}/api/mcp?fuseId=${encodeURIComponent(snippetFuseId)}&apiKey=${encodeURIComponent(snippetApiKey)}`;

  const sdkSnippet = `import { createFuseFetch } from 'fuse-agent';\n\nconst fetchWithFuse = createFuseFetch({\n  proxyUrl: '${originUrl}/api',\n  fuseId: '${snippetFuseId}',\n  apiKey: '${snippetApiKey}',\n});\n\nconst res = await fetchWithFuse('${originUrl}/api/x402/agent-intel/${encodeURIComponent(boundAgentToken || 'JyP9UuXw1zJ82Dvvozd1f')}');`;

  async function handleApprovePairing() {
    if (!pairCode || !selectedFuseId) return;
    setPairStatus('approving');
    setActionError(null);
    try {
      const res = await fetch(`/api/pair/${encodeURIComponent(pairCode)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fuseId: selectedFuseId,
          ...(sessionMode !== 'wallet' && currentApiKey ? { apiKey: currentApiKey } : {}),
        }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error ?? `Pairing failed (${res.status})`);
      }
      const approved = (await res.json()) as { apiKey?: string };
      if (approved.apiKey) {
        setApiKeysByFuse((prev) => {
          const next = { ...prev, [selectedFuseId]: approved.apiKey! };
          try {
            window.sessionStorage.setItem(apiKeysStorageKey, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
        setManualApiKey(approved.apiKey);
      }
      setPairStatus('approved');
      window.history.replaceState({}, '', window.location.pathname);
      await Promise.all([loadFuses(), loadActiveFuse(selectedFuseId)]);
      broadcastPairApproved(selectedFuseId, pairTargets);
      setToast({
        tone: 'success',
        title: 'Agent Linked!',
        detail: `Linked ${pairTargets.length > 0 ? pairTargets.join(', ') : 'your AI client'} to guard ${shortenHash(selectedFuseId)}. Open Console tabs are synced — you can close this tab.`,
      });
    } catch (err) {
      setPairStatus('idle');
      setActionError(err instanceof Error ? err.message : 'CLI pairing approval failed');
    }
  }

  async function handleRotateApiKey(fuseId: string) {
    await runBusy('api-key', async () => {
      const res = await fetch(`/api/fuses/${encodeURIComponent(fuseId)}/api-key`, {
        method: 'POST',
      });
      const json = (await res.json().catch(() => ({}))) as { apiKey?: string; error?: string };
      if (!res.ok || !json.apiKey) {
        throw new Error(json.error ?? `Failed to create API key (${res.status})`);
      }
      setApiKeysByFuse((prev) => {
        const next = { ...prev, [fuseId]: json.apiKey! };
        try {
          window.sessionStorage.setItem(apiKeysStorageKey, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
      setManualApiKey(json.apiKey);
      setToast({
        tone: 'success',
        title: 'API Key Created',
        detail: `Generated a new fuse_sk_... key for guard ${shortenHash(fuseId)}. Previous key was replaced.`,
      });
    });
  }

  const navItems: Array<{
    id: ConsoleTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'create', label: 'New Guard', icon: PlusCircle },
    { id: 'connect', label: 'Connect AI', icon: Terminal },
    { id: 'approvals', label: 'Approvals', icon: BellRing, badge: pendingApprovals.length },
    { id: 'attacks', label: 'Test Attacks', icon: Zap },
    { id: 'receipts', label: 'Receipts', icon: FileCheck2 },
  ];

  const activeState = activeFuse?.state;
  const holdToKill = useHoldToConfirm({
    durationMs: 650,
    disabled: busyAction !== null || !activeState || activeState.status === 'KILLED',
    onConfirm: () => {
      if (activeState?.fuseId) {
        void handleKillFuse(activeState.fuseId);
      }
    },
  });

  const autonomyPct =
    stepUpCcd === 0
      ? 92
      : Math.min(88, Math.max(18, Math.round((stepUpCcd / Math.max(0.01, maxPerTxCcd)) * 65 + (formTripOnScope ? 0 : 15))));
  const autonomyLabel =
    autonomyPct <= 38
      ? 'Human-Supervised'
      : autonomyPct <= 68
        ? 'Balanced Guardrails'
        : 'High Autonomy';

  const statusTone =
    state?.status === 'KILLED'
      ? { bg: 'bg-[#FFE4E1]', border: 'border-[#C23B3B]', text: 'text-[#912727]', dot: 'bg-[#C23B3B]', headline: 'Stopped Everywhere' }
      : state?.status === 'TRIPPED'
        ? { bg: 'bg-[#FFE7C7]', border: 'border-[#E0A23A]', text: 'text-[#6F4A03]', dot: 'bg-[#E0A23A]', headline: 'Paused — Rule Tripped' }
        : { bg: 'bg-[#DEF2DB]', border: 'border-[#6E8A6A]', text: 'text-[#2E402C]', dot: 'bg-[#6E8A6A]', headline: 'Active & Protecting' };

  return (
    <div className="blueprint-grid relative flex min-h-screen w-full bg-[#F3F1EC] pb-20 text-[#1F1E1C] md:pb-0 lg:h-screen lg:overflow-hidden">
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-4 right-4 left-4 z-50 border p-4 shadow-[4px_4px_0px_#1F1E1C] sm:left-auto sm:w-full sm:max-w-sm ${
            toast.tone === 'success'
              ? 'border-[#6E8A6A] bg-[#EAF2E8] text-[#1F1E1C]'
              : 'border-[#3A4FD1] bg-[#E4EBFE] text-[#1F1E1C]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                {toast.title}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#1F1E1C]">{toast.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="mono shrink-0 text-[10px] font-bold uppercase underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {/* Dim classical architectural backdrop */}
      <img
        src="/art/console-arch.webp"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="sync"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-[0.14] mix-blend-multiply"
      />

      {/* DOCKED LEFT SIDEBAR (Open by default, Desktop) */}
      <aside
        className={`sticky top-0 z-30 hidden h-screen shrink-0 flex-col justify-between border-r border-[#DAD6CD] bg-[#FFFFFF]/95 backdrop-blur-sm transition-all duration-200 md:flex ${
          sidebarOpen ? 'w-64' : 'w-16'
        }`}
      >
        {/* Top Header */}
        <div className="flex flex-col overflow-y-auto">
          <div className={`flex h-14 items-center border-b border-[#DAD6CD] px-4 ${sidebarOpen ? 'justify-between' : 'justify-center'}`}>
            {sidebarOpen ? (
              <>
                <div className="flex items-center gap-2.5">
                  <img src="/logo.png" alt="Fuse" className="h-7 w-7 object-cover" />
                  <span className="font-display text-base font-semibold tracking-[-0.02em]">Fuse</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  title="Collapse sidebar"
                  className="flex h-7 w-7 items-center justify-center text-[#6B6F76] transition-colors hover:bg-[#EFEBE2] hover:text-[#1F1E1C]"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                aria-label="Open sidebar"
                className="group relative flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[#EFEBE2]"
              >
                <img
                  src="/logo.png"
                  alt="Fuse"
                  className="h-7 w-7 object-cover transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0"
                />
                <PanelLeftOpen className="pointer-events-none absolute h-4 w-4 text-[#1F1E1C] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100" />
              </button>
            )}
          </div>

          {/* Primary Nav */}
          <nav className="space-y-1 p-2.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={sidebarOpen ? undefined : item.label}
                  className={`flex h-9 w-full items-center transition-colors ${
                    sidebarOpen ? 'justify-between px-3' : 'justify-center'
                  } ${
                    active
                      ? 'bg-[#3A4FD1] text-white'
                      : 'text-[#54524E] hover:bg-[#EFEBE2] hover:text-[#1F1E1C]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    {sidebarOpen && <span className="text-xs font-medium">{item.label}</span>}
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className={`mono px-1.5 py-0.5 text-[10px] font-bold ${active ? 'bg-white text-[#3A4FD1]' : 'bg-[#E0A23A] text-[#1F1E1C]'}`}>
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Active Guards Section inside Open Sidebar */}
          {sidebarOpen && (
            <div className="mt-2 border-t border-[#DAD6CD] px-3 py-4">
              <div className="flex items-center justify-between px-1">
                <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#6B6F76]">
                  Your Guards
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('create')}
                  className="mono inline-flex items-center gap-0.5 text-[10px] font-bold text-[#3A4FD1] hover:underline"
                >
                  <Plus className="h-3 w-3" /> New
                </button>
              </div>

              <div className="mt-2.5 space-y-1">
                {fuses.length === 0 ? (
                  <p className="px-1 text-xs text-[#6B6F76]">No guards set up yet.</p>
                ) : (
                  fuses.map((f) => {
                    const selected = f.fuseId === selectedFuseId;
                    const dot =
                      f.status === 'ACTIVE'
                        ? 'bg-[#6E8A6A]'
                        : f.status === 'TRIPPED'
                          ? 'bg-[#E0A23A]'
                          : 'bg-[#C23B3B]';
                    return (
                      <button
                        key={f.fuseId}
                        type="button"
                        onClick={() => {
                          setSelectedFuseId(f.fuseId);
                          if (activeTab === 'create') setActiveTab('overview');
                        }}
                        className={`flex w-full items-center justify-between px-2.5 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'border border-[#1F1E1C] bg-[#FBF6ED] font-semibold text-[#1F1E1C]'
                            : 'text-[#54524E] hover:bg-[#EFEBE2]'
                        }`}
                      >
                        <span className="flex min-w-0 flex-col gap-0.5 truncate">
                          <span className="flex items-center gap-2 truncate">
                            <span className={`h-2 w-2 shrink-0 ${dot}`} />
                            <span className="mono truncate text-[11px] font-semibold">
                              {(f.linkedClients ?? []).length > 0
                                ? (f.linkedClients ?? []).map((c) => c.label).join(', ')
                                : f.agentTokenAddress}
                            </span>
                          </span>
                          <span className="mono truncate pl-4 text-[10px] text-[#6B6F76]">
                            {f.agentTokenAddress} · {shortenHash(f.fuseId, 6, 4)}
                          </span>
                        </span>
                        <span className="mono shrink-0 text-[9px] uppercase text-[#6B6F76]">{f.status}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="border-t border-[#DAD6CD] p-3">
          {sidebarOpen ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleConnectWallet}
                className={`mono flex w-full items-center justify-between border px-3 py-2 text-[11px] font-semibold transition-colors ${
                  sessionMode === 'wallet' && walletAccount
                    ? 'border-[#6E8A6A] bg-[#DEF2DB] text-[#2E402C]'
                    : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#1F1E1C]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {sessionMode === 'wallet' && walletAccount ? (
                    <>
                      <Wallet className="h-3.5 w-3.5 shrink-0" />
                      {shortenHash(walletAccount, 5, 4)}
                    </>
                  ) : (
                    <>
                      <Wallet className="h-3.5 w-3.5 shrink-0 text-[#3A4FD1]" />
                      Connect Wallet
                    </>
                  )}
                </span>
              </button>

              <div className="flex items-center justify-between px-1 pt-1 text-xs text-[#6B6F76]">
                <a
                  href="https://docs.fuse.rent"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#3A4FD1]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Docs
                </a>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 hover:text-[#C23B3B]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="flex h-9 w-full items-center justify-center text-[#6B6F76] hover:bg-[#FFE4E1] hover:text-[#C23B3B]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between border-t border-[#1F1E1C] bg-[#FFFFFF]/95 px-1 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-medium ${
                active ? 'bg-[#3A4FD1] text-white' : 'text-[#6B6F76]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="max-w-full truncate">{item.label.split(' ')[0]}</span>
              {item.badge && item.badge > 0 ? (
                <span className="mono absolute top-1 right-1.5 h-2 w-2 bg-[#E0A23A]" />
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleSignOut}
          className="flex shrink-0 flex-col items-center gap-0.5 px-2 py-2 text-[10px] font-medium text-[#C23B3B]"
        >
          <LogOut className="h-4 w-4" />
          <span>Exit</span>
        </button>
      </nav>

      {/* EDGE-TO-EDGE MAIN WORKSPACE */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#F3F1EC]/85 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/logo.png" alt="Fuse" className="h-6 w-6 shrink-0 object-cover md:hidden" />
            <h1 className="font-display truncate text-sm font-semibold tracking-[-0.01em] sm:text-base">
              {navItems.find((i) => i.id === activeTab)?.label}
            </h1>
            {state && (
              <span className={`mono hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase sm:inline-flex ${statusTone.bg} ${statusTone.border} ${statusTone.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${statusTone.dot}`} />
                {statusTone.headline}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {sandboxInfo?.contractAddress && (
              <a
                href={sandboxInfo.contractAddress.explorerUrl ?? 'https://ccdexplorer.io/testnet/contract/13230/0'}
                target="_blank"
                rel="noreferrer"
                className="mono hidden items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-white px-3 py-1 text-[11px] font-semibold text-[#1F1E1C] hover:border-[#3A4FD1] hover:text-[#3A4FD1] sm:inline-flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#6E8A6A]" />
                Contract &lt;{sandboxInfo.contractAddress.index},{sandboxInfo.contractAddress.subindex}&gt;
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#3A4FD1] px-3 text-xs font-medium text-white transition-colors hover:bg-[#3245AC] sm:px-3.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Guard</span>
            </button>
          </div>
        </header>

        {/* Mobile Guard Switcher & Wallet Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[#DAD6CD] bg-[#FBF6ED] px-4 py-2 md:hidden">
          {fuses.length > 0 ? (
            <select
              aria-label="Switch active guard"
              value={selectedFuseId ?? ''}
              onChange={(e) => {
                setSelectedFuseId(e.target.value);
                if (activeTab === 'create') setActiveTab('overview');
              }}
              className="mono h-8 min-w-0 flex-1 border border-[#1F1E1C] bg-white px-2 text-[11px] font-semibold text-[#1F1E1C] outline-none"
            >
              {fuses.map((f) => {
                const label =
                  (f.linkedClients ?? []).length > 0
                    ? (f.linkedClients ?? []).map((c) => c.label).join(', ')
                    : f.agentTokenAddress;
                return (
                  <option key={f.fuseId} value={f.fuseId}>
                    {label} ({shortenHash(f.fuseId, 5, 4)}) · {f.status}
                  </option>
                );
              })}
            </select>
          ) : (
            <span className="mono text-[11px] text-[#6B6F76]">No guards yet</span>
          )}
          <button
            type="button"
            onClick={handleConnectWallet}
            className={`mono inline-flex h-8 shrink-0 items-center gap-1.5 border px-2.5 text-[10px] font-semibold ${
              sessionMode === 'wallet' && walletAccount
                ? 'border-[#6E8A6A] bg-[#DEF2DB] text-[#2E402C]'
                : 'border-[#DAD6CD] bg-white text-[#1F1E1C]'
            }`}
          >
            <Wallet className="h-3 w-3 shrink-0" />
            {sessionMode === 'wallet' && walletAccount
              ? shortenHash(walletAccount, 4, 4)
              : 'Wallet'}
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-3.5 pb-24 sm:p-5 sm:pb-24 md:pb-5 lg:overflow-hidden lg:p-6">
          {!isOnline && (
            <div
              role="status"
              aria-live="polite"
              className="mb-3 flex shrink-0 items-center justify-between gap-3 border border-[#E0A23A] bg-[#FFE7C7] px-4 py-2 text-xs text-[#6F4A03]"
            >
              <span>Offline — showing cached state until connectivity returns.</span>
            </div>
          )}

          {(walletError || actionError) && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-3 flex shrink-0 items-center justify-between gap-3 border border-[#C23B3B] bg-[#FFE4E1] px-4 py-3 text-xs text-[#912727]"
            >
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

          {pairCode && (
            <div
              role="region"
              aria-label="CLI Pairing"
              className={`mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 border px-4 py-3 text-xs ${
                pairStatus === 'approved'
                  ? 'border-[#6E8A6A] bg-[#EAF2E8] text-[#2F472C]'
                  : 'border-[#3A4FD1] bg-[#E4EBFE] text-[#1F1E1C]'
              }`}
            >
              <div>
                <span className="mono font-bold uppercase tracking-wider">
                  {pairStatus === 'approved'
                    ? `CLI Paired (${pairCode})`
                    : pairTargets.length > 0
                      ? `Pairing Request for ${pairTargets.join(', ')} (${pairCode})`
                      : `Terminal Pairing Request (${pairCode})`}
                </span>
                <p className="mt-0.5 text-[#3F3E3B]">
                  {pairStatus === 'approved'
                    ? `Linked ${pairTargets.length > 0 ? pairTargets.join(', ') : 'your local AI client'}. Your open Console tabs are synced — you can close this tab and restart your AI client.`
                    : fuses.length > 0
                      ? `Share an existing guard (issues its own key without breaking other agents) or create a dedicated guard for ${pairTargets.length > 0 ? pairTargets.join(', ') : 'this AI client'}.`
                      : 'Create a guard below to link your AI client automatically.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pairStatus === 'approved' ? (
                  <button
                    type="button"
                    onClick={() => window.close()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2E402C] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1F1E1C]"
                  >
                    Close Tab
                  </button>
                ) : (
                  <>
                    {fuses.length > 0 && selectedFuseId && (
                      <>
                        <select
                          aria-label="Choose guard to link"
                          value={selectedFuseId}
                          onChange={(e) => setSelectedFuseId(e.target.value)}
                          className="mono h-8 w-full border border-[#1F1E1C] bg-white px-2.5 text-[11px] font-semibold text-[#1F1E1C] outline-none sm:w-auto sm:max-w-[230px]"
                        >
                          {fuses.map((f) => {
                            const name =
                              (f.linkedClients ?? []).length > 0
                                ? (f.linkedClients ?? []).map((c) => c.label).join(', ')
                                : f.agentTokenAddress;
                            return (
                              <option key={f.fuseId} value={f.fuseId}>
                                {name} ({shortenHash(f.fuseId, 6, 4)}) · {f.status}
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          disabled={pairStatus === 'approving'}
                          onClick={handleApprovePairing}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#3A4FD1] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#3245AC] disabled:opacity-60"
                        >
                          {pairStatus === 'approving'
                            ? 'Linking...'
                            : `Link ${pairTargets.length === 1 ? pairTargets[0] : 'Client'} Here`}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('create')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                        selectedFuseId
                          ? 'border border-[#1F1E1C] bg-white text-[#1F1E1C] hover:bg-[#F3F1EC]'
                          : 'bg-[#1F1E1C] text-white hover:bg-[#3A4FD1]'
                      }`}
                    >
                      {selectedFuseId
                        ? `+ New Guard${pairTargets.length === 1 ? ` for ${pairTargets[0]}` : ''}`
                        : 'Create Guard'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPairCode(null);
                    window.history.replaceState({}, '', window.location.pathname);
                  }}
                  className="mono text-[10px] font-bold uppercase underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <div key={activeTab} className="animate-panel-enter flex min-h-0 flex-1 flex-col">
            {/* ================= OVERVIEW ================= */}
            {activeTab === 'overview' && (
              <>
                {!state || !policy ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-4 lg:overflow-hidden">
                    {/* Top Launchpad */}
                    <div className="corner-ticks shrink-0 border border-[#1F1E1C] bg-[#FFFFFF] shadow-[3px_3px_0px_#3A4FD1]">
                      <div className="corner-ticks-bottom grid grid-cols-1 lg:grid-cols-12">
                        <div className="flex flex-col justify-between p-6 sm:p-7 lg:col-span-7 lg:border-r lg:border-[#DAD6CD]">
                          <div>
                            <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                              START IN 10 SECONDS
                            </span>
                            <h2 className="font-display mt-3 text-2xl leading-[1.1] font-medium tracking-[-0.035em] sm:text-3xl">
                              Put spending rules and a kill switch on any AI.
                            </h2>
                            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#6B6F76]">
                              Decide how much your AI can spend, block fake sellers automatically, and
                              freeze everything in one click.
                            </p>

                            <div className="mt-5 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                              {[
                                ['01', 'Set limits', 'Pick a spend cap & ask-me amount'],
                                ['02', 'Connect AI', 'Run npx fuse-agent or paste 1 URL'],
                                ['03', 'Stay in control', 'Approve big spends or hit Stop'],
                              ].map(([num, title, desc]) => (
                                <div key={num} className="bg-[#FBF6ED] p-3">
                                  <div className="mono text-[10px] font-bold text-[#3A4FD1]">{num}</div>
                                  <div className="font-display mt-0.5 text-sm font-semibold">{title}</div>
                                  <p className="mt-0.5 text-xs leading-snug text-[#6B6F76]">{desc}</p>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="mt-5 flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setActiveTab('create')}
                              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1F1E1C] px-6 text-sm font-medium text-white transition-colors hover:bg-[#3A4FD1]"
                            >
                              <Plus className="h-4 w-4" />
                              Create your first guard
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('receipts')}
                              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#DAD6CD] bg-[#FBF6ED] px-5 text-xs font-semibold text-[#1F1E1C] transition-colors hover:border-[#1F1E1C]"
                            >
                              Verified sellers
                            </button>
                          </div>
                        </div>

                        <div className="relative flex min-h-[210px] flex-col justify-between overflow-hidden bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-5">
                          <img
                            src="/art/athena-guard.webp"
                            alt="Fuse safety architecture"
                            fetchPriority="high"
                            decoding="sync"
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
                          <div className="relative z-10 mt-8 border border-white/20 bg-[#1F1E1C]/90 p-4">
                            <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#DEF2DB]">
                              ZERO WALLET KEYS EXPOSED
                            </div>
                            <div className="font-display mt-1 text-base font-medium text-white">
                              Your wallet stays sealed inside Fuse, never inside the AI.
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Interactive Strip (fills desktop viewport with zero scroll) */}
                    <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
                      {/* Left 7 cols: Mini Circuit Breaker Sandbox */}
                      <div className="flex flex-col justify-between border border-[#1F1E1C] bg-[#FFFFFF] p-5 lg:col-span-7">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-3.5 w-3.5 text-[#3A4FD1]" />
                            <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                              INTERACTIVE SANDBOX — TEST HOW FUSE WORKS
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDemoState('paid')}
                              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                                demoState === 'paid'
                                  ? 'bg-[#356343] text-white'
                                  : 'border border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#1F1E1C]'
                              }`}
                            >
                              Safe Payment
                            </button>
                            <button
                              type="button"
                              onClick={() => setDemoState('tripped')}
                              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                                demoState === 'tripped'
                                  ? 'bg-[#B45309] text-white'
                                  : 'border border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#1F1E1C]'
                              }`}
                            >
                              Scam Attack
                            </button>
                            <button
                              type="button"
                              onClick={() => setDemoState(demoState === 'killed' ? 'armed' : 'killed')}
                              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                                demoState === 'killed'
                                  ? 'bg-[#A62822] text-white'
                                  : 'border border-[#A62822]/40 bg-[#FBEAEB] text-[#A62822] hover:bg-[#A62822] hover:text-white'
                              }`}
                            >
                              {demoState === 'killed' ? 'Reset Breaker' : 'Kill Switch'}
                            </button>
                          </div>
                        </div>

                        {/* Interactive Breaker Wire Diagram */}
                        <div className="my-3 flex items-center justify-between gap-3 border border-[#DAD6CD] bg-[#FBF6ED] px-4 py-4">
                          <div className="shrink-0 border border-[#DAD6CD] bg-white px-3 py-2">
                            <div className="mono text-[9px] font-bold uppercase tracking-wider text-[#6B6F76]">
                              AI AGENT
                            </div>
                            <div className="font-display text-xs font-semibold text-[#1F1E1C]">
                              {demoState === 'tripped' ? 'Rogue Script' : 'Claude / Bot'}
                            </div>
                          </div>

                          <div className="relative flex flex-1 items-center justify-center">
                            <div
                              className={`h-[2px] w-full ${
                                demoState === 'tripped' || demoState === 'killed'
                                  ? 'border-t-2 border-dashed border-[#A62822] bg-transparent'
                                  : demoState === 'paid'
                                    ? 'bg-[#356343]'
                                    : 'bg-[#3A4FD1]/40'
                              }`}
                            />
                            {(demoState === 'armed' || demoState === 'paid') && (
                              <span
                                className={`animate-packet absolute top-1/2 left-0 h-2.5 w-2.5 -translate-y-1/2 rounded-full ${
                                  demoState === 'paid' ? 'bg-[#356343]' : 'bg-[#3A4FD1]'
                                }`}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setDemoState((cur) =>
                                  cur === 'armed'
                                    ? 'paid'
                                    : cur === 'paid'
                                      ? 'tripped'
                                      : cur === 'tripped'
                                        ? 'killed'
                                        : 'armed',
                                )
                              }
                              title="Click to cycle breaker state"
                              className={`relative z-10 shrink-0 cursor-pointer border px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-widest shadow-sm transition-all ${
                                demoState === 'armed'
                                  ? 'border-[#3A4FD1] bg-[#E4EBFE] text-[#3A4FD1] hover:bg-[#3A4FD1] hover:text-white'
                                  : demoState === 'paid'
                                    ? 'border-[#356343] bg-[#DEF2DB] text-[#356343]'
                                    : 'animate-breaker-snap border-[#A62822] bg-[#FBEAEB] text-[#A62822]'
                              }`}
                            >
                              {demoState === 'armed'
                                ? 'ARMED ●'
                                : demoState === 'paid'
                                  ? 'CLEARED ✓'
                                  : demoState === 'tripped'
                                    ? 'TRIPPED !'
                                    : 'KILLED ×'}
                            </button>
                          </div>

                          <div className="shrink-0 border border-[#DAD6CD] bg-white px-3 py-2 text-right">
                            <div className="mono text-[9px] font-bold uppercase tracking-wider text-[#6B6F76]">
                              YOUR WALLET
                            </div>
                            <div className="font-display text-xs font-semibold text-[#1F1E1C]">
                              {demoState === 'tripped' || demoState === 'killed'
                                ? 'Protected (0 CCD lost)'
                                : demoState === 'paid'
                                  ? '0.01 CCD Paid'
                                  : 'Sealed on Testnet'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 text-xs">
                          <p className="text-[#6B6F76]">
                            {demoState === 'armed' && (
                              <>
                                <strong className="text-[#1F1E1C]">Ready:</strong> Click any scenario above or tap the center breaker switch.
                              </>
                            )}
                            {demoState === 'paid' && (
                              <>
                                <strong className="text-[#356343]">Approved inside limits:</strong> Verified seller received 0.01 CCD with an on-chain receipt.
                              </>
                            )}
                            {demoState === 'tripped' && (
                              <>
                                <strong className="text-[#B45309]">Blocked in 1ms:</strong> Fake seller tried taking 5.00 CCD. Fuse snapped open and saved your wallet.
                              </>
                            )}
                            {demoState === 'killed' && (
                              <>
                                <strong className="text-[#A62822]">Frozen everywhere:</strong> Kill switch locked the guard on Concordium until you unfreeze it.
                              </>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => setDemoState('armed')}
                            className="mono shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1] hover:underline"
                          >
                            Reset
                          </button>
                        </div>
                      </div>

                      {/* Right 5 cols: 1-Tap Quick-Start Templates */}
                      <div className="flex flex-col justify-between border border-[#DAD6CD] bg-[#FFFFFF] p-5 lg:col-span-5">
                        <div className="flex items-center justify-between">
                          <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#6B6F76]">
                            1-TAP GUARD TEMPLATES
                          </span>
                          <span className="mono text-[10px] text-[#3A4FD1]">Click to pre-fill</span>
                        </div>

                        <div className="my-2.5 flex flex-col divide-y divide-[#DAD6CD] border border-[#DAD6CD]">
                          {[
                            {
                              id: 'tpl-claude',
                              name: 'Claude / Cursor Guard',
                              desc: '0.05 max/tx · 0.25 budget · asks above 0.02',
                              tag: 'POPULAR',
                              apply: () => {
                                setPreset('agent');
                                setMaxPerTxCcd(0.05);
                                setMaxTotalCcd(0.25);
                                setStepUpCcd(0.02);
                                setFormMaxTxCount(5);
                                setFormWindowSec(60);
                                setFormTripOnScope(false);
                                setActiveTab('create');
                              },
                            },
                            {
                              id: 'tpl-research',
                              name: 'Research & API Bot',
                              desc: '0.03 max/tx · 0.15 budget · 10 calls/min',
                              tag: 'FAST',
                              apply: () => {
                                setPreset('agent');
                                setMaxPerTxCcd(0.03);
                                setMaxTotalCcd(0.15);
                                setStepUpCcd(0.01);
                                setFormMaxTxCount(10);
                                setFormWindowSec(60);
                                setFormTripOnScope(false);
                                setActiveTab('create');
                              },
                            },
                            {
                              id: 'tpl-strict',
                              name: 'Strict Human Approval',
                              desc: '0.02 max/tx · 0.10 budget · freezes on unknown site',
                              tag: 'STRICT',
                              apply: () => {
                                setPreset('human');
                                setMaxPerTxCcd(0.02);
                                setMaxTotalCcd(0.1);
                                setStepUpCcd(0.005);
                                setFormMaxTxCount(3);
                                setFormWindowSec(120);
                                setFormTripOnScope(true);
                                setActiveTab('create');
                              },
                            },
                          ].map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={tpl.apply}
                              className="group flex items-center justify-between gap-3 bg-[#FBF6ED] px-3.5 py-2.5 text-left transition-colors hover:bg-[#E4EBFE]/60"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-display text-xs font-semibold text-[#1F1E1C]">
                                    {tpl.name}
                                  </span>
                                  <span className="mono bg-white px-1.5 py-0.5 text-[9px] font-bold text-[#3A4FD1] ring-1 ring-[#DAD6CD]">
                                    {tpl.tag}
                                  </span>
                                </div>
                                <div className="truncate text-[11px] text-[#6B6F76]">{tpl.desc}</div>
                              </div>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B6F76] transition-transform group-hover:translate-x-0.5 group-hover:text-[#3A4FD1]" />
                            </button>
                          ))}
                        </div>

                        <div className="mono text-[10px] text-[#6B6F76]">
                          Pre-fills caps — you still review before arming.
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col gap-4 lg:overflow-hidden">
                    {/* BREAKER CONTROL BAR */}
                    <div className="corner-ticks shrink-0 border border-[#1F1E1C] bg-[#FFFFFF]">
                      <div className="corner-ticks-bottom flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                        <div className="flex items-start gap-4">
                          <div className={`flex h-11 w-11 shrink-0 items-center justify-center border ${statusTone.bg} ${statusTone.border}`}>
                            <span className={`h-3 w-3 ${statusTone.dot}`} />
                          </div>
                          <div>
                            <div className={`mono text-xs font-bold uppercase tracking-wider ${statusTone.text}`}>
                              {statusTone.headline}
                            </div>
                            <p className="mt-0.5 text-sm text-[#6B6F76]">
                              Guarding <span className="mono font-semibold text-[#1F1E1C]">{policy.agentTokenAddress}</span>
                              {state.tripReason ? ` · ${state.tripReason}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={busyAction !== null || state.status === 'KILLED'}
                            aria-label="Hold to trigger Emergency Stop"
                            {...holdToKill.bind}
                            className="pressable relative inline-flex h-10 items-center gap-1.5 overflow-hidden rounded-full bg-[#C23B3B] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#912727] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <span
                              className="pointer-events-none absolute inset-y-0 left-0 bg-[#1F1E1C]/45"
                              style={{ width: `${Math.round(holdToKill.progress * 100)}%` }}
                              aria-hidden="true"
                            />
                            <span className="relative z-10 inline-flex items-center gap-1.5">
                              {busyAction === 'kill' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <OctagonAlert className="h-3.5 w-3.5" />}
                              {busyAction === 'kill'
                                ? 'Stopping...'
                                : state.status === 'KILLED'
                                  ? 'Stopped'
                                  : holdToKill.holding
                                    ? 'Hold to Stop...'
                                    : 'Hold to Stop'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleAnchorAudit(state.fuseId)}
                            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-4 text-xs font-semibold text-[#3A4FD1] transition-colors hover:bg-[#3A4FD1] hover:text-white disabled:opacity-50"
                          >
                            {busyAction === 'anchor' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Anchor className="h-3.5 w-3.5" />}
                            Save Proof On-Chain
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleResetFuse(state.fuseId)}
                            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DAD6CD] bg-[#FBF6ED] px-4 text-xs font-semibold text-[#1F1E1C] transition-colors hover:border-[#1F1E1C] disabled:opacity-50"
                          >
                            {busyAction === 'reset' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                            Reset
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 3 METRIC TILES */}
                    <div className="grid shrink-0 grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] md:grid-cols-3">
                      <div className="bg-[#FFFFFF] p-4 sm:p-5">
                        <div className="mono flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                          <span>Spent</span>
                          <span>{usedPct}%</span>
                        </div>
                        <div className="font-display mt-2 flex items-baseline gap-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                          <span>{formatMicroUnits(spentBig.toString(), policy.asset)}</span>
                          <span className="text-sm font-medium text-[#6B6F76]">
                            / {formatMicroUnits(maxBig.toString(), policy.asset)}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-10 gap-1.5">
                          {Array.from({ length: 10 }).map((_, idx) => {
                            const filled = idx < activeSegments;
                            const tone =
                              usedPct >= 90 ? 'bg-[#C23B3B]' : usedPct >= 70 ? 'bg-[#E2664B]' : 'bg-[#3A4FD1]';
                            return <div key={idx} className={`h-2.5 transition-colors ${filled ? tone : 'bg-[#EFEBE2]'}`} />;
                          })}
                        </div>
                        <p className="mt-2 text-xs text-[#6B6F76]">
                          Max {formatMicroUnits(policy.maxPerTxAmount, policy.asset)} per payment
                        </p>
                      </div>

                      <div className="bg-[#FFFFFF] p-4 sm:p-5">
                        <div className="mono flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                          <span>Speed</span>
                          <span>{windowSec}s window</span>
                        </div>
                        <div className="font-display mt-2 flex items-baseline gap-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                          <span>{recentTxCount}</span>
                          <span className="text-sm font-medium text-[#6B6F76]">
                            / {maxTxCount} allowed
                          </span>
                        </div>
                        <div className="mt-3 flex gap-1.5">
                          {Array.from({ length: Math.min(10, Math.max(3, maxTxCount)) }).map((_, idx) => (
                            <div
                              key={idx}
                              className={`h-2.5 flex-1 ${
                                idx < recentTxCount
                                  ? recentTxCount >= maxTxCount
                                    ? 'bg-[#E0A23A]'
                                    : 'bg-[#6E8A6A]'
                                  : 'bg-[#EFEBE2]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="mt-2 text-xs text-[#6B6F76]">
                          Total completed: {state.txCount} payment{state.txCount === 1 ? '' : 's'}
                        </p>
                      </div>

                      <div className="bg-[#FFFFFF] p-4 sm:p-5">
                        <div className="mono flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                          <span>Owner Check</span>
                          <Fingerprint className="h-4 w-4 text-[#3A4FD1]" />
                        </div>
                        <div className="font-display mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                          Human Verified
                        </div>
                        <div className="mono mt-3 flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-1.5 text-[11px] text-[#54524E]">
                          <span>{shortenHash(zkCommitmentId, 8, 6)}</span>
                          <span className="text-[#3A4FD1]">{zkVerifierMode}</span>
                        </div>
                        <p className="mt-2 text-xs text-[#6B6F76]">
                          {pendingApprovals.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setActiveTab('approvals')}
                              className="font-semibold text-[#6F4A03] underline"
                            >
                              {pendingApprovals.length} request waiting →
                            </button>
                          ) : (
                            'No requests waiting'
                          )}
                        </p>
                      </div>
                    </div>

                    {/* ACTIVE RULES + LIVE ACTIVITY */}
                    <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="flex min-h-0 flex-col justify-between border border-[#DAD6CD] bg-[#FFFFFF] p-5 lg:col-span-5">
                        <div>
                          <div className="flex items-center justify-between border-b border-[#DAD6CD] pb-2.5">
                            <h3 className="font-display text-base font-semibold">Active Rules</h3>
                            <button
                              type="button"
                              onClick={() => setActiveTab('connect')}
                              className={`mono text-[11px] font-semibold hover:underline ${
                                (state.linkedClients ?? []).length > 0
                                  ? 'text-[#2E402C]'
                                  : 'text-[#3A4FD1]'
                              }`}
                            >
                              {(state.linkedClients ?? []).length > 0
                                ? `✓ ${(state.linkedClients ?? []).map((c) => c.label).join(', ')} Linked →`
                                : 'Connect AI →'}
                            </button>
                          </div>

                          <div className="mt-3 space-y-2">
                            <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-2.5">
                              <div>
                                <div className="text-xs font-semibold">Allowed websites</div>
                                <div className="mono text-[11px] text-[#6B6F76]">{policy.allowedOrigins.join(', ')}</div>
                              </div>
                              <span className="mono text-[10px] font-bold uppercase text-[#2E402C]">Checked</span>
                            </div>

                            <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-2.5">
                              <div>
                                <div className="text-xs font-semibold">Seller scam firewall</div>
                                <div className="mono text-[11px] text-[#6B6F76]">Blocks unverified addresses</div>
                              </div>
                              <span className="mono text-[10px] font-bold uppercase text-[#3A4FD1]">On</span>
                            </div>

                            <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-2.5">
                              <div>
                                <div className="text-xs font-semibold">Ask me before paying over</div>
                                <div className="mono text-[11px] text-[#6B6F76]">
                                  {policy.stepUpThresholdAmount
                                    ? formatMicroUnits(policy.stepUpThresholdAmount, policy.asset)
                                    : 'No pause limit'}
                                </div>
                              </div>
                              <span className="mono text-[10px] font-bold uppercase text-[#6F4A03]">Pauses</span>
                            </div>

                            <div className="flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-2.5">
                              <div>
                                <div className="text-xs font-semibold">Guard expires</div>
                                <div className="mono text-[11px] text-[#6B6F76]">
                                  {new Date(policy.expiresAt).toLocaleString()}
                                </div>
                              </div>
                              <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">Auto-Lock</span>
                            </div>

                            <div className="flex items-center justify-between gap-2 border border-[#DAD6CD] bg-[#FBF6ED] px-3.5 py-2.5">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold">Real-time alerts</div>
                                <div className="mono truncate text-[11px] text-[#6B6F76]">
                                  {alertTestMsg ?? (policy.alertWebhookUrl || 'Server default / Telegram')}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleTestAlert(state.fuseId)}
                                className="mono shrink-0 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-3 py-1 text-[10px] font-bold text-[#3A4FD1] transition-colors hover:bg-[#3A4FD1] hover:text-white disabled:opacity-50"
                              >
                                {busyAction === 'alert-test' ? 'Sending...' : 'Send Test'}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 flex gap-2 border-t border-[#DAD6CD] pt-3">
                          <button
                            type="button"
                            onClick={() => setActiveTab('attacks')}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1F1E1C] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#3A4FD1]"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            Test Attacks
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('receipts')}
                            className="inline-flex items-center justify-center rounded-full border border-[#DAD6CD] px-4 py-2 text-xs font-medium text-[#1F1E1C] transition-colors hover:border-[#1F1E1C]"
                          >
                            Receipts
                          </button>
                        </div>
                      </div>

                      <div className="flex min-h-0 flex-col border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC] lg:col-span-7">
                        <div className="mb-3 flex shrink-0 items-center justify-between border-b border-white/10 pb-2.5">
                          <div className="mono flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
                            <span className="h-2 w-2 bg-[#6E8A6A]" />
                            Live Activity ({activeFuse.events.length})
                          </div>
                          {state.onChainTxHash && (
                            <a
                              href={`https://ccdexplorer.io/testnet/transaction/${state.onChainTxHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mono inline-flex items-center gap-1 text-[11px] text-[#C9D6FE] hover:underline"
                            >
                              On-Chain Proof <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>

                        <div className="mono scroll-contain min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 text-[11px] leading-relaxed">
                          {activeFuse.events.length === 0 ? (
                            <div className="py-10 text-center text-white/45">
                              No activity yet — run a test in Test Attacks or connect your AI.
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
                                  <span className="shrink-0 text-white/40">#{String(ev.payload.sequence).padStart(2, '0')}</span>
                                  <span className={`w-36 shrink-0 font-semibold ${badgeTone}`}>{kind}</span>
                                  <span className="min-w-0 flex-1 truncate text-white/75">
                                    {ev.payload.reason ?? ev.payload.path ?? ev.payload.targetOrigin ?? 'Recorded'}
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
                  </div>
                )}
              </>
            )}

            {/* ================= NEW GUARD (INTERACTIVE SLIDERS + PLAIN SUMMARY) ================= */}
            {activeTab === 'create' && (
              <form onSubmit={handleCreateFuse} className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:overflow-hidden">
                {/* Left 7 cols */}
                <div className="flex min-h-0 flex-col justify-between gap-3.5 border border-[#1F1E1C] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-7 lg:overflow-y-auto">
                  <div>
                    <h2 className="font-display text-xl font-medium tracking-[-0.03em] sm:text-2xl">
                      Set up protection
                    </h2>
                    <p className="mt-1 text-xs text-[#6B6F76] sm:text-sm">
                      Pick how strict Fuse should be. You can change or pause this anytime.
                    </p>
                  </div>

                  {/* Mode Selector */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => applyPreset('agent')}
                      className={`border p-3 text-left transition-all ${
                        preset === 'agent'
                          ? 'border-[#1F1E1C] bg-[#FBF6ED] shadow-[3px_3px_0px_#3A4FD1]'
                          : 'border-[#DAD6CD] bg-[#FFFFFF] hover:border-[#1F1E1C]'
                      }`}
                    >
                      <div className="mono flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-[#3A4FD1]">AI Agent</span>
                        {preset === 'agent' && <span className="bg-[#3A4FD1] px-1.5 py-0.5 text-white">ACTIVE</span>}
                      </div>
                      <div className="font-display mt-1 text-sm font-semibold sm:text-base">Auto-pay small amounts</div>
                      <p className="mt-0.5 text-xs text-[#6B6F76]">Pays verified sellers fast under your limit.</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('human')}
                      className={`border p-3 text-left transition-all ${
                        preset === 'human'
                          ? 'border-[#1F1E1C] bg-[#FBF6ED] shadow-[3px_3px_0px_#E0A23A]'
                          : 'border-[#DAD6CD] bg-[#FFFFFF] hover:border-[#1F1E1C]'
                      }`}
                    >
                      <div className="mono flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-[#6F4A03]">Human-Supervised</span>
                        {preset === 'human' && <span className="bg-[#1F1E1C] px-1.5 py-0.5 text-white">ACTIVE</span>}
                      </div>
                      <div className="font-display mt-1 text-sm font-semibold sm:text-base">Ask me almost always</div>
                      <p className="mt-0.5 text-xs text-[#6B6F76]">Lower cap and asks for approval early.</p>
                    </button>
                  </div>

                  {/* Interactive CCD Sliders */}
                  <div className="space-y-3">
                    <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">Max per payment</span>
                        <span className="font-display text-base font-semibold text-[#3A4FD1]">
                          {fmtCcd(maxPerTxCcd, formAsset)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.01}
                        max={1}
                        step={0.01}
                        value={maxPerTxCcd}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setMaxPerTxCcd(v);
                          if (maxTotalCcd < v) setMaxTotalCcd(v);
                        }}
                        className="mt-2 w-full accent-[#3A4FD1]"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[0.01, 0.05, 0.1, 0.25, 0.5].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => {
                              setMaxPerTxCcd(v);
                              if (maxTotalCcd < v) setMaxTotalCcd(v);
                            }}
                            className={`mono rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              maxPerTxCcd === v
                                ? 'border-[#3A4FD1] bg-[#3A4FD1] text-white'
                                : 'border-[#DAD6CD] bg-white text-[#54524E] hover:border-[#1F1E1C]'
                            }`}
                          >
                            {v} {formAsset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">Total budget</span>
                        <span className="font-display text-base font-semibold text-[#3A4FD1]">
                          {fmtCcd(maxTotalCcd, formAsset)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={5}
                        step={0.05}
                        value={maxTotalCcd}
                        onChange={(e) => setMaxTotalCcd(Number(e.target.value))}
                        className="mt-2 w-full accent-[#3A4FD1]"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[0.1, 0.25, 0.5, 1, 2.5].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setMaxTotalCcd(v)}
                            className={`mono rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              maxTotalCcd === v
                                ? 'border-[#3A4FD1] bg-[#3A4FD1] text-white'
                                : 'border-[#DAD6CD] bg-white text-[#54524E] hover:border-[#1F1E1C]'
                            }`}
                          >
                            {v} {formAsset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium">Ask me before paying over</span>
                          <span className="mono text-xs font-bold text-[#6F4A03]">
                            {stepUpCcd > 0 ? fmtCcd(stepUpCcd, formAsset) : 'Off'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.5}
                          step={0.005}
                          value={stepUpCcd}
                          onChange={(e) => setStepUpCcd(Number(e.target.value))}
                          className="mt-2 w-full accent-[#E0A23A]"
                        />
                      </div>

                      <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium">Speed limit</span>
                          <span className="mono text-xs font-bold">{formMaxTxCount} tx / {formWindowSec}s</span>
                        </div>
                        <div className="mt-2 flex gap-1.5">
                          {[3, 5, 10].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setFormMaxTxCount(n)}
                              className={`mono flex-1 border py-1 text-xs font-semibold ${
                                formMaxTxCount === n
                                  ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                                  : 'border-[#DAD6CD] bg-white text-[#1F1E1C]'
                              }`}
                            >
                              {n}x
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">Guard lifetime</span>
                        <span className="mono text-xs font-bold text-[#3A4FD1]">
                          {formTtlHours === 24
                            ? '24 hours'
                            : formTtlHours === 24 * 30
                              ? '30 days'
                              : formTtlHours === 24 * 90
                                ? '90 days'
                                : formTtlHours === 24 * 365
                                  ? '1 year'
                                  : '10 years (no expiry)'}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[
                          { hours: 24, label: '24h' },
                          { hours: 24 * 30, label: '30d (Default)' },
                          { hours: 24 * 90, label: '90d' },
                          { hours: 24 * 365, label: '1y' },
                          { hours: 24 * 365 * 10, label: 'No expiry' },
                        ].map((opt) => (
                          <button
                            key={opt.hours}
                            type="button"
                            onClick={() => setFormTtlHours(opt.hours)}
                            className={`mono rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              formTtlHours === opt.hours
                                ? 'border-[#3A4FD1] bg-[#3A4FD1] text-white'
                                : 'border-[#DAD6CD] bg-white text-[#54524E] hover:border-[#1F1E1C]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#6B6F76]">
                        Rules check every payment individually. When this timer ends, the guard closes until you reset it.
                      </p>
                    </div>
                  </div>

                  {/* Scope Switch + Collapsible Advanced */}
                  <div className="space-y-2.5">
                    <label className="flex items-center gap-3 border border-[#DAD6CD] bg-[#FBF6ED] p-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={formTripOnScope}
                        onChange={(e) => setFormTripOnScope(e.target.checked)}
                        className="h-4 w-4 accent-[#3A4FD1]"
                      />
                      <span>Freeze the agent immediately if it tries calling an unknown website</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => setShowAdvanced((v) => !v)}
                      className="mono inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B6F76] hover:text-[#1F1E1C]"
                    >
                      {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      Advanced settings (Agent ID, asset, website &amp; alerts)
                    </button>

                    {showAdvanced && (
                      <div className="grid grid-cols-1 gap-3 border border-[#DAD6CD] bg-[#FBF6ED] p-3 sm:grid-cols-3">
                        <label className="block">
                          <span className="mono text-[10px] font-semibold uppercase text-[#6B6F76]">Agent ID</span>
                          <input
                            type="text"
                            required
                            value={boundAgentToken}
                            onChange={(e) => setBoundAgentToken(e.target.value)}
                            className="mono mt-1 w-full border border-[#DAD6CD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                          />
                        </label>
                        <label className="block">
                          <span className="mono text-[10px] font-semibold uppercase text-[#6B6F76]">Currency</span>
                          <select
                            value={formAsset}
                            onChange={(e) => setFormAsset(e.target.value)}
                            className="mono mt-1 w-full border border-[#DAD6CD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                          >
                            <option value="CCD">CCD</option>
                            <option value="USDR">USDR</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="mono text-[10px] font-semibold uppercase text-[#6B6F76]">Allowed website</span>
                          <input
                            type="url"
                            required
                            value={formAllowedOrigin}
                            onChange={(e) => setFormAllowedOrigin(e.target.value)}
                            className="mono mt-1 w-full border border-[#DAD6CD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                          />
                        </label>
                        <label className="block sm:col-span-3">
                          <span className="mono text-[10px] font-semibold uppercase text-[#6B6F76]">
                            Alert Webhook URL (Slack / Discord / HTTPS — optional)
                          </span>
                          <input
                            type="url"
                            value={formAlertWebhookUrl}
                            onChange={(e) => setFormAlertWebhookUrl(e.target.value)}
                            placeholder="https://hooks.slack.com/services/... or Discord webhook URL"
                            className="mono mt-1 w-full border border-[#DAD6CD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right 5 cols: Full-height Plain-English Summary Card */}
                <div className="flex min-h-0 flex-col lg:col-span-5">
                  <div className="corner-ticks flex flex-1 flex-col justify-between border border-[#1F1E1C] bg-[#1F1E1C] text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1]">
                    <div className="corner-ticks-bottom flex flex-1 flex-col justify-between p-6">
                      <div>
                        <div className="mono flex items-center justify-between border-b border-white/15 pb-3 text-[10px] font-semibold uppercase tracking-widest text-white/75">
                          <span>YOUR RULE SUMMARY</span>
                          <span className="bg-[#3A4FD1] px-2 py-0.5 text-white">READY</span>
                        </div>

                        <div className="my-4 flex items-center justify-between gap-2 border border-white/15 bg-white/5 p-3 text-center">
                          <div className="min-w-0 flex-1 border border-white/15 bg-white/5 p-2">
                            <div className="mono text-[9px] text-white/55">YOUR AI</div>
                            <div className="mono truncate text-[11px] font-semibold text-white">{boundAgentToken}</div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#4C93C9]" />
                          <div className="border border-[#3A4FD1] bg-[#3A4FD1]/30 px-3 py-2">
                            <div className="mono text-[9px] text-[#C9D6FE]">FUSE</div>
                            <div className="mono text-[10px] font-bold text-white">CHECK</div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6E8A6A]" />
                          <div className="min-w-0 flex-1 border border-white/15 bg-white/5 p-2">
                            <div className="mono text-[9px] text-white/55">WALLET</div>
                            <div className="mono text-[11px] font-semibold text-[#DEF2DB]">SEALED</div>
                          </div>
                        </div>

                        <ul className="space-y-2.5 text-sm">
                          <li className="flex items-start gap-3">
                            <span className="mt-1.5 h-2 w-2 shrink-0 bg-[#3A4FD1]" />
                            <span>
                              Auto-pays up to <strong>{fmtCcd(maxPerTxCcd, formAsset)}</strong> per purchase.
                            </span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="mt-1.5 h-2 w-2 shrink-0 bg-[#E2664B]" />
                            <span>
                              Hard stops automatically at <strong>{fmtCcd(maxTotalCcd, formAsset)}</strong> total.
                            </span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="mt-1.5 h-2 w-2 shrink-0 bg-[#E0A23A]" />
                            <span>
                              {stepUpCcd > 0
                                ? `Pauses and asks you first above ${fmtCcd(stepUpCcd, formAsset)}.`
                                : 'No pause threshold — runs up to the max cap.'}
                            </span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="mt-1.5 h-2 w-2 shrink-0 bg-[#6E8A6A]" />
                            <span>
                              Blocks runaway loops at <strong>{formMaxTxCount} payments</strong> per {formWindowSec}s.
                            </span>
                          </li>
                          <li className="flex items-start gap-3">
                            <span className="mt-1.5 h-2 w-2 shrink-0 bg-[#C9D6FE]" />
                            <span>
                              Auto-locks after{' '}
                              <strong>
                                {formTtlHours === 24
                                  ? '24 hours'
                                  : formTtlHours === 24 * 30
                                    ? '30 days'
                                    : formTtlHours === 24 * 90
                                      ? '90 days'
                                      : formTtlHours === 24 * 365
                                        ? '1 year'
                                        : '10 years'}
                              </strong>
                              {' '}until reset.
                            </span>
                          </li>
                        </ul>

                        <div className="mt-5 border border-white/15 bg-white/5 p-3">
                          <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-white/75">
                            <span>AUTONOMY CALIBRATION</span>
                            <span className="tabular text-[#C9D6FE]">{autonomyLabel}</span>
                          </div>
                          <div className="mt-2 h-1.5 w-full bg-white/15">
                            <div
                              className="h-full bg-[#3A4FD1] transition-all duration-200"
                              style={{ width: `${autonomyPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="pt-4">
                        <button
                          type="submit"
                          disabled={busyAction !== null}
                          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#3A4FD1] px-6 text-sm font-semibold text-white transition-colors hover:bg-white hover:text-[#1F1E1C] disabled:opacity-60"
                        >
                          {busyAction === 'create' ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Setting up...
                            </>
                          ) : (
                            <>
                              <Check className="h-4 w-4" />
                              Turn On Protection
                            </>
                          )}
                        </button>
                        <p className="mono mt-2.5 text-center text-[10px] text-white/50">
                          Saves on Concordium &amp; generates your AI setup command
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </form>
            )}

            {/* ================= CONNECT AI ================= */}
            {activeTab === 'connect' && (
              <div className="flex min-h-0 flex-1 flex-col gap-4 lg:overflow-hidden">
                <div className="grid shrink-0 grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                  {[
                    ['01 · YOUR AI', 'Claude, Cursor, or any bot asks to call a tool or pay'],
                    ['02 · FUSE CHECK', 'Verifies the seller and checks your spending limits'],
                    ['03 · SAFE SIGNING', 'Your wallet keys never enter the AI prompt'],
                  ].map(([title, desc]) => (
                    <div key={title} className="bg-[#FBF6ED] p-3.5">
                      <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">{title}</div>
                      <p className="mt-1 text-xs text-[#54524E]">{desc}</p>
                    </div>
                  ))}
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="flex min-h-0 flex-col justify-between border border-[#1F1E1C] bg-[#FFFFFF] p-5 shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                    <div>
                      <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                        Your Guard Key
                      </h2>
                      <p className="mt-1.5 text-sm text-[#6B6F76]">
                        Link this guard to the AI you already use. Pairing writes the config for you, and the agent only ever holds a scoped key — it cannot spend past your rules or touch your wallet directly.
                      </p>

                      <div className="mt-4 border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                          <span>Connected AI Agents</span>
                          <span className="text-[#1F1E1C]">
                            {(state?.linkedClients ?? []).length > 0
                              ? `${(state?.linkedClients ?? []).length} linked`
                              : '0 linked'}
                          </span>
                        </div>
                        {(state?.linkedClients ?? []).length > 0 ? (
                          <div className="mt-2 space-y-1.5">
                            {(state?.linkedClients ?? []).map((client) => (
                              <div
                                key={`${client.label}-${client.mode}`}
                                className="flex items-center justify-between border border-[#6E8A6A]/50 bg-[#DEF2DB]/65 px-2.5 py-1.5"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="h-2 w-2 bg-[#2E402C]" />
                                  <span className="mono text-xs font-semibold text-[#1F1E1C]">
                                    {client.label}
                                  </span>
                                </div>
                                <span className="mono text-[10px] font-semibold uppercase text-[#2E402C]">
                                  Linked · {client.mode === 'cli' ? 'CLI' : 'MCP'}
                                </span>
                              </div>
                            ))}
                            <p className="pt-1 text-[11px] text-[#6B6F76]">
                              Bound to guard {shortenHash(state?.fuseId ?? snippetFuseId)}. Restart newly linked AI apps to load Fuse tools.
                            </p>
                          </div>
                        ) : (
                          <p className="mt-1.5 text-xs text-[#6B6F76]">
                            No local AI client linked yet. Run{' '}
                            <span className="mono text-[#1F1E1C]">npx fuse-agent install</span> in your terminal and approve the pairing — this list updates when it lands.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3 pt-3">
                      <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                        <div className="mono flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6B6F76]">
                          <span>Guard ID</span>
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
                          {selectedFuseId ?? 'Create a guard first'}
                        </div>
                      </div>

                      <div className="border border-[#3A4FD1] bg-[#E4EBFE]/55 p-3.5">
                        <div className="mono flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#3245AC]">
                          <span>API Key (Safe for AI env)</span>
                          <div className="flex items-center gap-3">
                            {selectedFuseId && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleRotateApiKey(selectedFuseId)}
                                className="text-[#1F1E1C] hover:text-[#3A4FD1] hover:underline disabled:opacity-50"
                              >
                                {busyAction === 'api-key'
                                  ? 'Generating...'
                                  : currentApiKey
                                    ? 'Rotate Key'
                                    : 'Generate Key'}
                              </button>
                            )}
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
                        </div>
                        <input
                          type="text"
                          value={manualApiKey || currentApiKey}
                          onChange={(e) => setManualApiKey(e.target.value)}
                          placeholder="Paste fuse_sk_... or click Generate Key above"
                          className="mono mt-1.5 w-full border border-[#C9D6FE] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex min-h-0 flex-col border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC] lg:col-span-7">
                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                      <div className="inline-flex rounded-full bg-white/10 p-1">
                        {(
                          [
                            ['install', '1-Command Install'],
                            ['mcp', 'Remote MCP URL'],
                            ['sdk', 'Code SDK'],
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
                            snippetTab === 'install'
                              ? installSnippet
                              : snippetTab === 'mcp'
                                ? mcpUrlSnippet
                                : sdkSnippet,
                          )
                        }
                        className="mono inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-semibold text-[#1F1E1C] transition-colors hover:bg-[#E4EBFE]"
                      >
                        {copiedId === 'snippet' ? <Check className="h-3.5 w-3.5 text-[#6E8A6A]" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === 'snippet' ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <pre className="mono mt-4 min-h-0 flex-1 overflow-auto text-xs leading-relaxed text-[#E4EBFE]">
                      {snippetTab === 'install' ? installSnippet : snippetTab === 'mcp' ? mcpUrlSnippet : sdkSnippet}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* ================= APPROVALS ================= */}
            {activeTab === 'approvals' && (
              <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:overflow-hidden">
                <div className="flex min-h-0 flex-col border border-[#DAD6CD] bg-[#FFFFFF] p-5 lg:col-span-8">
                  <div className="shrink-0">
                    <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                      Waiting for You ({pendingApprovals.length})
                    </h2>
                    <p className="mt-1 text-sm text-[#6B6F76]">
                      Requests bigger than your auto-pay limit pause here until you decide.
                    </p>
                  </div>

                  <div className="scroll-contain mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                    {pendingApprovals.length === 0 ? (
                      <div className="border border-dashed border-[#DAD6CD] bg-[#FBF6ED] p-12 text-center text-sm text-[#6B6F76]">
                        Nothing waiting right now. Try an over-limit test in Test Attacks to see how approvals work.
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
                              PayTo {shortenHash(app.payTo, 6, 4)}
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

                <div className="flex min-h-0 flex-col gap-4 lg:col-span-4">
                  <div className="shrink-0 border border-[#1F1E1C] bg-[#FBF6ED] p-5 shadow-[3px_3px_0px_#E0A23A]">
                    <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#6F4A03]">
                      AUTO-PAUSE RULE
                    </span>
                    <h3 className="font-display mt-2 text-lg font-semibold">
                      {policy?.stepUpThresholdAmount
                        ? `Pauses above ${formatMicroUnits(policy.stepUpThresholdAmount, policy.asset)}`
                        : 'No pause threshold set'}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#54524E]">
                      Approvals work once and require your signature. Denied requests stay blocked.
                    </p>
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col border border-[#DAD6CD] bg-[#FFFFFF] p-5">
                    <h3 className="mono shrink-0 text-xs font-semibold uppercase tracking-wider text-[#6B6F76]">
                      History ({resolvedApprovals.length})
                    </h3>
                    {resolvedApprovals.length === 0 ? (
                      <p className="mt-3 text-xs text-[#6B6F76]">No past approvals yet.</p>
                    ) : (
                      <div className="scroll-contain mt-3 min-h-0 flex-1 divide-y divide-[#DAD6CD] overflow-y-auto pr-1">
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

            {/* ================= TEST ATTACKS ================= */}
            {activeTab === 'attacks' && (
              <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:overflow-hidden">
                <div className="flex min-h-0 flex-col justify-between border border-[#DAD6CD] bg-[#FFFFFF] p-5 lg:col-span-5">
                  <div>
                    <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                      Test Your Guard
                    </h2>
                    <p className="mt-1 text-sm text-[#6B6F76]">
                      Simulate real safe payments and scam attacks in one click.
                    </p>
                  </div>

                  {!selectedFuseId ? (
                    <div className="space-y-3 border border-[#E0A23A] bg-[#FFE7C7]/50 p-4 text-xs text-[#6F4A03]">
                      <p>Create a guard first so you have an active guard to test.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('create')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1F1E1C] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3A4FD1]"
                      >
                        Create Guard
                      </button>
                    </div>
                  ) : !currentApiKey ? (
                    <div className="space-y-3 border border-[#3A4FD1] bg-[#E4EBFE]/50 p-4 text-xs text-[#1F1E1C]">
                      <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3245AC]">
                        Guard {shortenHash(selectedFuseId)} Ready
                      </div>
                      <p className="text-[#54524E]">
                        API keys are hashed on the server after creation. Generate a fresh key or paste an existing{' '}
                        <span className="mono text-[#1F1E1C]">fuse_sk_...</span> key to run simulations.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRotateApiKey(selectedFuseId)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#3A4FD1] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3245AC] disabled:opacity-60"
                        >
                          {busyAction === 'api-key' ? 'Generating...' : 'Generate API Key & Unlock'}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={manualApiKey}
                        onChange={(e) => setManualApiKey(e.target.value)}
                        placeholder="Or paste existing fuse_sk_... key"
                        className="mono w-full border border-[#C9D6FE] bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runBusy('attack:safe', async () => {
                            await handleRunProxyRequest({
                              label: 'Safe Payment',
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
                          <div className="mt-0.5 text-xs text-[#2E402C]/80">Pays a verified seller</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runBusy('attack:trap', async () => {
                            await handleRunProxyRequest({
                              label: 'Scam Trap',
                              url: `${originUrl}/api/x402/injection-trap`,
                              method: 'POST',
                            });
                          })
                        }
                        className="flex flex-col justify-between border border-[#C23B3B] bg-[#FFE4E1]/70 p-4 text-left transition-colors hover:bg-[#FFE4E1]"
                      >
                        <OctagonAlert className="h-4 w-4 text-[#C23B3B]" />
                        <div className="mt-4">
                          <div className="text-sm font-semibold text-[#912727]">Scam Attempt</div>
                          <div className="mt-0.5 text-xs text-[#912727]/80">Fake seller freezes agent</div>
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
                          <div className="text-sm font-semibold text-[#6F4A03]">Over Budget</div>
                          <div className="mt-0.5 text-xs text-[#6F4A03]/80">Tries to overspend</div>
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
                          <div className="text-sm font-semibold">Rapid Burst (3x)</div>
                          <div className="mt-0.5 text-xs text-[#6B6F76]">Tests speed limits</div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex min-h-0 flex-col border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC] lg:col-span-7">
                  <div className="mono mb-3 shrink-0 border-b border-white/10 pb-2.5 text-xs font-semibold uppercase tracking-wider text-white/80">
                    Test Results ({runnerLogs.length})
                  </div>
                  <div className="scroll-contain min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                    {runnerLogs.length === 0 ? (
                      <div className="mono py-14 text-center text-xs text-white/45">
                        Click any button on the left to watch Fuse block or clear the request live.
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
                                Receipt {shortenHash(log.txHash, 6, 4)} <ExternalLink className="h-3 w-3" />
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
                                Retry Approved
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

            {/* ================= RECEIPTS & VERIFIED SELLERS ================= */}
            {activeTab === 'receipts' && (
              <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:overflow-hidden">
                <div className="flex min-h-0 flex-col border border-[#DAD6CD] bg-[#FFFFFF] p-5 lg:col-span-7">
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CD] pb-3.5">
                    <div>
                      <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                        Tamper-Proof Receipts
                      </h2>
                      {activeFuse && (
                        <p className="mono mt-1 text-[11px] text-[#6B6F76]">
                          Integrity: {activeFuse.chainVerification.valid ? 'VERIFIED' : 'BROKEN'} · {activeFuse.events.length} events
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
                      Download JSON
                    </button>
                  </div>

                  <div className="scroll-contain mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                    {!activeFuse || activeFuse.events.length === 0 ? (
                      <div className="py-12 text-center text-sm text-[#6B6F76]">
                        Select or run a guard to view its signed receipts.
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
                          {ev.payload.reason && <p className="mt-1 text-xs text-[#54524E]">{ev.payload.reason}</p>}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex min-h-0 flex-col border border-[#DAD6CD] bg-[#FFFFFF] p-5 lg:col-span-5">
                  <div className="shrink-0">
                    <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                      Verified Sellers
                    </h2>
                    <p className="mt-1 text-xs text-[#6B6F76]">
                      Live agents registered on Concordium Testnet.
                    </p>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void refreshRegistry(registryQuery);
                      }}
                      className="mt-3.5 flex gap-2"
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
                        Find
                      </button>
                    </form>
                  </div>

                  <div className="scroll-contain mt-4 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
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
    </div>
  );
}
