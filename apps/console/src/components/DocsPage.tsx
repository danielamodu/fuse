'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { readStoredJson, triggerHaptic, writeStoredJson } from '@/lib/ux';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Menu,
  Search,
  Terminal,
  X,
} from 'lucide-react';

type DocPageId =
  | 'overview'
  | 'quickstart'
  | 'policy'
  | 'firewall'
  | 'tasks'
  | 'mcp'
  | 'sdk'
  | 'api'
  | 'contract'
  | 'proofs';

type SimKey = 'safe' | 'trap' | 'stepup' | 'kill';
type McpPresetKey = 'filesystem' | 'browser' | 'postgres' | 'custom';
type ApiKey = 'create' | 'task' | 'fetch' | 'tasks' | 'approve' | 'kill' | 'audit';
type FirewallCaseKey = 'valid' | 'bad_payto' | 'bad_hash' | 'redirect';
type TaskStepKey = 'executing' | 'settled' | 'pending' | 'denied' | 'cancelled';
type SdkTabKey = 'task' | 'fetch' | 'errors';

interface DocPageMeta {
  id: DocPageId;
  group: string;
  title: string;
  keywords: string;
}

const DOC_PAGES: DocPageMeta[] = [
  {
    id: 'overview',
    group: 'GETTING STARTED',
    title: 'Overview & Architecture',
    keywords: 'pipeline threat model architecture simulator request response',
  },
  {
    id: 'quickstart',
    group: 'GETTING STARTED',
    title: 'Quickstart',
    keywords: 'install npm env FUSE_PROXY_URL FUSE_ID FUSE_API_KEY setup',
  },
  {
    id: 'policy',
    group: 'CORE SECURITY',
    title: 'Policy & Spend Caps',
    keywords: 'budget maxPerTxAmount maxTotalAmount stepUp velocity allowedOrigins microCCD',
  },
  {
    id: 'firewall',
    group: 'CORE SECURITY',
    title: 'CIS-8004 & CIS-8 Firewall',
    keywords: 'counterparty registry seller identity sha256 redirect agentUri',
  },
  {
    id: 'tasks',
    group: 'CORE SECURITY',
    title: 'Task-Scoped Execution',
    keywords: 'taskId executing settled pending blocked tripped cancelled approvalId',
  },
  {
    id: 'mcp',
    group: 'DEVELOPER GUIDES',
    title: 'MCP Wrapper',
    keywords: 'claude cursor playwright postgres stdio fuse_task fuse_fetch fuse_status',
  },
  {
    id: 'sdk',
    group: 'DEVELOPER GUIDES',
    title: 'TypeScript SDK & CLI',
    keywords: 'FuseClient executeTask createFuseFetch npx audit verify status',
  },
  {
    id: 'api',
    group: 'DEVELOPER GUIDES',
    title: 'REST API Reference',
    keywords: 'curl endpoints POST GET /api/fuses /api/proxy/task /api/proxy/fetch kill audit',
  },
  {
    id: 'contract',
    group: 'ON-CHAIN & AUDIT',
    title: 'Smart Contract <13230, 0>',
    keywords: 'rust concordium register_fuse trip_fuse kill_fuse reset_fuse anchor_audit_root',
  },
  {
    id: 'proofs',
    group: 'ON-CHAIN & AUDIT',
    title: 'Audit Trail & Live Proofs',
    keywords: 'eu ai act article 12 14 ed25519 sha256 ccdexplorer testnet transactions',
  },
];

const GROUP_ORDER = [
  'GETTING STARTED',
  'CORE SECURITY',
  'DEVELOPER GUIDES',
  'ON-CHAIN & AUDIT',
];

const SIM_SCENARIOS: Record<
  SimKey,
  {
    label: string;
    http: string;
    outcome: string;
    taskStatus: string;
    tone: 'sage' | 'crimson' | 'amber';
    verdict: string;
    headers: string[];
    explorerLabel?: string;
    explorerUrl?: string;
  }
> = {
  safe: {
    label: 'Safe Payment',
    http: '200 OK',
    outcome: 'SETTLED',
    taskStatus: 'SETTLED',
    tone: 'sage',
    verdict:
      'Seller passes Concordium CIS-8004 identity and SHA-256 card verification and sits inside your cap. Fuse signs from its custody proxy with zero gas paid by the AI.',
    headers: [
      'X-Fuse-Outcome: SETTLED',
      'X-Fuse-Tx-Hash: 714a5845c894094dde8f...',
      'X-Fuse-Event-Hash: 8f3e19c4... (Art. 12 chained)',
    ],
    explorerLabel: 'Inspect Testnet payment',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
  },
  trap: {
    label: 'Scam Trap',
    http: '403 FORBIDDEN',
    outcome: 'TRIPPED',
    taskStatus: 'TRIPPED',
    tone: 'crimson',
    verdict:
      'A malicious webpage attempted to redirect payment to an unverified address. Fuse blocks execution before signing, logs 0.00 CCD spent, and trips <13230, 0>.',
    headers: [
      'X-Fuse-Outcome: TRIPPED',
      'Reason-Code: COUNTERPARTY_UNVERIFIED',
      'On-Chain: trip_fuse() -> <13230, 0>',
    ],
    explorerLabel: 'Inspect Testnet trip_fuse',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
  },
  stepup: {
    label: 'Ask Human First',
    http: '202 ACCEPTED',
    outcome: 'PENDING_HUMAN_APPROVAL',
    taskStatus: 'PENDING',
    tone: 'amber',
    verdict:
      'The quote exceeds your autonomous step-up limit. Fuse holds the request in your Approvals inbox until your wallet signs Approve (one-time) or Deny (permanent lock).',
    headers: [
      'X-Fuse-Outcome: PENDING_HUMAN_APPROVAL',
      'X-Fuse-Approval-Id: apr_81a9f0c2...',
      'Action: Waiting on operator signature',
    ],
  },
  kill: {
    label: 'Emergency Stop',
    http: '403 FORBIDDEN',
    outcome: 'KILLED',
    taskStatus: 'CANCELLED',
    tone: 'crimson',
    verdict:
      'Operator triggered the Kill Switch. All in-flight tasks cancel immediately, wrapped MCP tools stop responding, and Concordium <13230, 0> locks until reset.',
    headers: [
      'X-Fuse-Outcome: KILLED',
      'Reason-Code: FUSE_TRIPPED_OR_KILLED',
      'On-Chain: kill_fuse() -> <13230, 0>',
    ],
    explorerLabel: 'Inspect Testnet kill_fuse',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
  },
};

const FIREWALL_CASES: Record<
  FirewallCaseKey,
  {
    label: string;
    verdict: 'VERIFIED' | 'TRIPPED' | 'BLOCKED';
    tone: 'sage' | 'crimson' | 'amber';
    summary: string;
    trace: string;
  }
> = {
  valid: {
    label: 'Verified Seller',
    verdict: 'VERIFIED',
    tone: 'sage',
    summary: 'Token active, quote.payTo matches on-chain agent_wallet, and agent_uri SHA-256 hash matches.',
    trace: `{
  "agentToken": "12802,0:1",
  "registryStatus": "active",
  "payToMatch": true,
  "agentUriSha256Match": true,
  "verdict": "PASS -> proceed to settle"
}`,
  },
  bad_payto: {
    label: 'Spoofed PayTo',
    verdict: 'TRIPPED',
    tone: 'crimson',
    summary: '402 quote requested payment to an attacker address instead of the registered agent_wallet.',
    trace: `{
  "agentToken": "12802,0:1",
  "quotePayTo": "4xAttackerWallet...",
  "registryWallet": "3PtmD...L1GB",
  "verdict": "TRIP_FUSE (COUNTERPARTY_WALLET_MISMATCH)"
}`,
  },
  bad_hash: {
    label: 'Tampered Card',
    verdict: 'TRIPPED',
    tone: 'crimson',
    summary: 'Hosted agent card JSON changed off-chain and no longer matches on-chain agent_uri_hash.',
    trace: `{
  "agentToken": "12802,0:1",
  "expectedSha256": "9c11a4f8...",
  "actualSha256": "00ff81e2...",
  "verdict": "TRIP_FUSE (CARD_HASH_MISMATCH)"
}`,
  },
  redirect: {
    label: '3xx Redirect Trap',
    verdict: 'BLOCKED',
    tone: 'amber',
    summary: 'Allowlisted host attempted a 302 redirect to an external unapproved domain.',
    trace: `{
  "initialOrigin": "https://app.fuse.rent",
  "redirectLocation": "https://evil-drainer.example/pay",
  "redirectPolicy": "manual",
  "verdict": "HTTP 403 BLOCKED_REDIRECT_ORIGIN"
}`,
  },
};

const TASK_STEPS: Record<
  TaskStepKey,
  {
    label: string;
    status: string;
    tone: 'sage' | 'crimson' | 'amber';
    explanation: string;
    payload: string;
  }
> = {
  executing: {
    label: '01 · Claimed & Active',
    status: 'EXECUTING',
    tone: 'sage',
    explanation: 'Task row created atomically, on-chain <13230, 0> queried as Active, and budget slot reserved.',
    payload: `{
  "taskId": "task_intel_001",
  "status": "EXECUTING",
  "reservedMicroCcd": "10000",
  "onChainState": "Active"
}`,
  },
  settled: {
    label: '02 · Settled (Free / Paid)',
    status: 'SETTLED',
    tone: 'sage',
    explanation: 'Either free 200 OK resolved cleanly (0 CCD spent) or verified x402 payment settled & anchored.',
    payload: `{
  "taskId": "task_intel_001",
  "status": "SETTLED",
  "spentMicroCcd": "10000",
  "txHash": "714a5845...cdb6"
}`,
  },
  pending: {
    label: '03 · Paused for Human',
    status: 'PENDING',
    tone: 'amber',
    explanation: 'Price exceeded stepUpThresholdAmount. Reservation released until operator approves & retries.',
    payload: `{
  "taskId": "task_intel_001",
  "status": "PENDING",
  "httpStatus": 202,
  "approvalId": "apr_81a9f0c2"
}`,
  },
  denied: {
    label: '04 · Denied Retry Lock',
    status: 'BLOCKED',
    tone: 'crimson',
    explanation: 'If operator clicks Deny on apr_81a9f0c2, retrying the same approvalId fails closed with HTTP 403.',
    payload: `{
  "taskId": "task_intel_001",
  "status": "BLOCKED",
  "httpStatus": 403,
  "reasonCode": "STEP_UP_DENIED"
}`,
  },
  cancelled: {
    label: '05 · Killed On-Chain',
    status: 'CANCELLED',
    tone: 'crimson',
    explanation: 'Operator kill_fuse cancels every PENDING or EXECUTING task immediately and blocks further calls.',
    payload: `{
  "taskId": "task_intel_001",
  "status": "CANCELLED",
  "onChainState": "Killed",
  "killTxHash": "ce84dcce...eedf"
}`,
  },
};

const MCP_PRESETS: Record<McpPresetKey, { label: string; cmd: string[] }> = {
  filesystem: {
    label: 'Filesystem',
    cmd: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
  },
  browser: {
    label: 'Playwright / Browser',
    cmd: ['npx', '-y', '@playwright/mcp@latest'],
  },
  postgres: {
    label: 'Postgres DB',
    cmd: ['npx', '-y', '@modelcontextprotocol/server-postgres', 'postgresql://localhost/mydb'],
  },
  custom: {
    label: 'Custom Server',
    cmd: ['node', './my-mcp-server.js'],
  },
};

const API_ENDPOINTS: Record<
  ApiKey,
  {
    tab: string;
    method: 'POST' | 'GET';
    path: string;
    auth: string;
    summary: string;
    request: string;
    response: string;
    curl: string;
  }
> = {
  create: {
    tab: 'POST /api/fuses',
    method: 'POST',
    path: '/api/fuses',
    auth: 'OperatorSignature (Ed25519)',
    summary:
      'Creates a new guard, binds spend limits & CIS-8004 counterparty rules, registers on Concordium <13230, 0>, and returns a one-time fuse_sk_... API key.',
    request: `{
  "policy": {
    "agentTokenAddress": "12802,0:1",
    "asset": "CCD",
    "maxPerTxAmount": "50000",
    "maxTotalAmount": "250000",
    "stepUpThresholdAmount": "20000",
    "velocityLimit": { "maxTxCount": 5, "windowSec": 60 },
    "allowedOrigins": ["https://app.fuse.rent"],
    "requireCounterpartyVerification": true,
    "tripOnScopeViolation": false
  },
  "signature": "<concordium_operator_signature>"
}`,
    response: `{
  "fuseId": "0x91ab4f20...",
  "apiKey": "fuse_sk_live_7b9d...",
  "status": "ACTIVE",
  "onChainTxHash": "a9c2810f..."
}`,
    curl: `curl -X POST https://app.fuse.rent/api/fuses \\
  -H "Content-Type: application/json" \\
  -d '{"policy":{...},"signature":"..."}'`,
  },
  task: {
    tab: 'POST /proxy/task',
    method: 'POST',
    path: '/api/proxy/task',
    auth: 'Bearer fuse_sk_...',
    summary:
      'Executes an agent task atomically under budget reservation, CIS-8004 firewall, and kill-switch guarantees, tagging every audit event with taskId.',
    request: `{
  "fuseId": "0x91ab...",
  "taskId": "task_research_01",
  "url": "https://app.fuse.rent/api/x402/agent-intel/12802,0:1",
  "method": "GET"
}`,
    response: `{
  "fuseOutcome": "SETTLED",
  "taskId": "task_research_01",
  "settlement": {
    "txHash": "714a5845...cdb6",
    "explorerUrl": "https://ccdexplorer.io/testnet/transaction/714a5845..."
  }
}`,
    curl: `curl -X POST https://app.fuse.rent/api/proxy/task \\
  -H "Authorization: Bearer fuse_sk_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"fuseId":"YOUR_FUSE_ID","taskId":"task_01","url":"https://app.fuse.rent/api/x402/agent-intel/12802,0:1"}'`,
  },
  fetch: {
    tab: 'POST /proxy/fetch',
    method: 'POST',
    path: '/api/proxy/fetch',
    auth: 'Bearer fuse_sk_...',
    summary:
      'Low-level HTTP proxy endpoint used by createFuseFetch(). Supports approvalId retries after a 202 step-up pause.',
    request: `{
  "fuseId": "0x91ab...",
  "url": "https://app.fuse.rent/api/x402/injection-trap",
  "method": "POST"
}`,
    response: `{
  "fuseOutcome": "TRIPPED",
  "reasonCode": "COUNTERPARTY_UNVERIFIED",
  "reason": "Seller address failed CIS-8004 verification — 0 CCD sent"
}`,
    curl: `curl -X POST https://app.fuse.rent/api/proxy/fetch \\
  -H "Authorization: Bearer fuse_sk_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"fuseId":"YOUR_FUSE_ID","url":"https://app.fuse.rent/api/x402/injection-trap","method":"POST"}'`,
  },
  tasks: {
    tab: 'GET /fuses/:id/tasks',
    method: 'GET',
    path: '/api/fuses/:id/tasks',
    auth: 'Bearer fuse_sk_...',
    summary:
      'Returns every declared task and its current lifecycle status (PENDING, EXECUTING, SETTLED, BLOCKED, TRIPPED, or CANCELLED).',
    request: `// No body required`,
    response: `{
  "fuseId": "0x91ab...",
  "tasks": [
    { "taskId": "task_01", "status": "SETTLED", "amount": "10000" },
    { "taskId": "task_02", "status": "TRIPPED", "tripCode": "COUNTERPARTY_UNVERIFIED" }
  ]
}`,
    curl: `curl https://app.fuse.rent/api/fuses/YOUR_FUSE_ID/tasks \\
  -H "Authorization: Bearer fuse_sk_YOUR_KEY"`,
  },
  approve: {
    tab: 'POST /approvals/:id/approve',
    method: 'POST',
    path: '/api/fuses/:id/approvals/:approvalId/approve',
    auth: 'OperatorSignature (Human Wallet)',
    summary:
      'Grants a single-use wallet signature for a paused 202 PENDING_HUMAN_APPROVAL request, allowing one retry with approvalId.',
    request: `{
  "envelope": {
    "action": "approve_step_up",
    "fuseId": "0x91ab...",
    "approvalId": "apr_81a9f0c2",
    "timestamp": "2026-12-06T01:40:00.000Z",
    "nonce": "b4c1...",
    "operatorSignature": { "type": "concordium-account", "...": "..." }
  }
}`,
    response: `{
  "approvalId": "apr_81a9f0c2",
  "status": "APPROVED",
  "singleUse": true
}`,
    curl: `# Signed by your wallet in app.fuse.rent/console (Approvals tab)`,
  },
  kill: {
    tab: 'POST /fuses/:id/kill',
    method: 'POST',
    path: '/api/fuses/:id/kill',
    auth: 'OperatorSignature (Human Wallet)',
    summary:
      'Writes kill_fuse() to Concordium <13230, 0>, cancels all pending/executing tasks, and blocks all wrapped MCP tools.',
    request: `{
  "envelope": {
    "action": "kill",
    "fuseId": "0x91ab...",
    "timestamp": "2026-12-06T01:40:00.000Z",
    "nonce": "a91f...",
    "operatorSignature": { "type": "concordium-account", "...": "..." }
  }
}`,
    response: `{
  "status": "KILLED",
  "onChainStatus": "Killed",
  "onChainTxHash": "ce84dcce...eedf"
}`,
    curl: `# Signed by your wallet in app.fuse.rent/console`,
  },
  audit: {
    tab: 'GET /fuses/:id/audit',
    method: 'GET',
    path: '/api/fuses/:id/audit',
    auth: 'Bearer fuse_sk_...',
    summary:
      'Exports the SHA-256 hash-chained, Ed25519-signed EU AI Act Article 12 & 14 audit bundle.',
    request: `// No body required`,
    response: `{
  "fuseId": "0x91ab...",
  "chainVerification": { "valid": true, "totalEvents": 4 },
  "latestRoot": "a426aabc...",
  "events": [ ... ]
}`,
    curl: `curl https://app.fuse.rent/api/fuses/YOUR_FUSE_ID/audit \\
  -H "Authorization: Bearer fuse_sk_YOUR_KEY"`,
  },
};

export function DocsPage() {
  const [activePage, setActivePage] = useState<DocPageId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Interactive page workbenches
  const [simKey, setSimKey] = useState<SimKey>('safe');
  const [policyMaxTx, setPolicyMaxTx] = useState(0.05);
  const [policyBudget, setPolicyBudget] = useState(0.25);
  const [policyStepUp, setPolicyStepUp] = useState(0.02);
  const [policyStrictOrigin, setPolicyStrictOrigin] = useState(false);
  const [firewallCase, setFirewallCase] = useState<FirewallCaseKey>('valid');
  const [taskStep, setTaskStep] = useState<TaskStepKey>('executing');
  const [mcpPreset, setMcpPreset] = useState<McpPresetKey>('filesystem');
  const [mcpCodeTab, setMcpCodeTab] = useState<'cli' | 'claude'>('cli');
  const [customFuseId, setCustomFuseId] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [sdkTab, setSdkTab] = useState<SdkTabKey>('task');
  const [apiTab, setApiTab] = useState<ApiKey>('task');
  const [hydratedPrefs, setHydratedPrefs] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const hash = window.location.hash.replace('#', '') as DocPageId;
    if (DOC_PAGES.some((p) => p.id === hash)) {
      setActivePage(hash);
    } else {
      const savedPage = readStoredJson<DocPageId>('fuse.docs.page', 'overview');
      if (DOC_PAGES.some((p) => p.id === savedPage)) {
        setActivePage(savedPage);
      }
    }
    setCustomFuseId(readStoredJson<string>('fuse.docs.fuseId', ''));
    setCustomApiKey(readStoredJson<string>('fuse.docs.apiKey', ''));
    setHydratedPrefs(true);
  }, []);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.docs.page', activePage);
  }, [activePage, hydratedPrefs]);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.docs.fuseId', customFuseId);
  }, [customFuseId, hydratedPrefs]);

  useEffect(() => {
    if (!hydratedPrefs) return;
    writeStoredJson('fuse.docs.apiKey', customApiKey);
  }, [customApiKey, hydratedPrefs]);

  function selectPage(id: DocPageId) {
    if (typeof window !== 'undefined') {
      scrollPositionsRef.current[activePage] = window.scrollY;
    }
    setActivePage(id);
    setMobileNavOpen(false);
    triggerHaptic('light');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${id}`);
      const savedY = scrollPositionsRef.current[id] ?? 0;
      requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'auto' }));
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.key === '/' && !inField) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (mobileNavOpen) {
          setMobileNavOpen(false);
        } else if (document.activeElement === searchInputRef.current) {
          setSearch('');
          searchInputRef.current?.blur();
        }
      } else if (!inField && e.altKey && e.key === 'ArrowLeft') {
        const idx = DOC_PAGES.findIndex((p) => p.id === activePage);
        if (idx > 0) selectPage(DOC_PAGES[idx - 1]!.id);
      } else if (!inField && e.altKey && e.key === 'ArrowRight') {
        const idx = DOC_PAGES.findIndex((p) => p.id === activePage);
        if (idx >= 0 && idx < DOC_PAGES.length - 1) selectPage(DOC_PAGES[idx + 1]!.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  async function copy(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey((c) => (c === id ? null : c)), 1600);
  }

  const query = search.trim().toLowerCase();
  const visiblePages = DOC_PAGES.filter(
    (p) =>
      !query ||
      p.title.toLowerCase().includes(query) ||
      p.group.toLowerCase().includes(query) ||
      p.keywords.toLowerCase().includes(query),
  );

  const currentIdx = DOC_PAGES.findIndex((p) => p.id === activePage);
  const currentMeta = DOC_PAGES[currentIdx] ?? DOC_PAGES[0];
  const prevPage = currentIdx > 0 ? DOC_PAGES[currentIdx - 1] : null;
  const nextPage = currentIdx < DOC_PAGES.length - 1 ? DOC_PAGES[currentIdx + 1] : null;

  const sim = SIM_SCENARIOS[simKey];
  const fw = FIREWALL_CASES[firewallCase];
  const ts = TASK_STEPS[taskStep];
  const preset = MCP_PRESETS[mcpPreset];
  const fuseIdVal = customFuseId.trim() || 'YOUR_GUARD_ID';
  const apiKeyVal = customApiKey.trim() || 'fuse_sk_YOUR_KEY';

  const wrapCmd = `npx fuse-agent install -- ${preset.cmd.join(' ')}`;

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        [`fuse-${mcpPreset}`]: {
          command: 'npx',
          args: ['fuse-agent', 'wrap', '--', ...preset.cmd],
          env: {
            FUSE_PROXY_URL: 'https://app.fuse.rent',
            FUSE_ID: fuseIdVal,
            FUSE_API_KEY: apiKeyVal,
          },
        },
      },
    },
    null,
    2,
  );

  const livePolicyJson = JSON.stringify(
    {
      agentTokenAddress: '12802,0:1',
      asset: 'CCD',
      maxPerTxAmount: String(Math.round(policyMaxTx * 1_000_000)),
      maxTotalAmount: String(Math.round(policyBudget * 1_000_000)),
      stepUpThresholdAmount:
        policyStepUp > 0 ? String(Math.round(policyStepUp * 1_000_000)) : null,
      velocityLimit: { maxTxCount: 5, windowSec: 60 },
      allowedOrigins: ['https://app.fuse.rent'],
      requireCounterpartyVerification: true,
      tripOnScopeViolation: policyStrictOrigin,
    },
    null,
    2,
  );

  const sdkSnippets: Record<SdkTabKey, { label: string; code: string }> = {
    task: {
      label: 'FuseClient.executeTask()',
      code: `import { FuseClient } from 'fuse-agent';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: '${fuseIdVal}',
  apiKey: '${apiKeyVal}',
});

const result = await fuse.executeTask({
  taskId: 'task_intel_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
  method: 'GET',
});

console.log(result.fuseOutcome, result.settlement?.txHash);`,
    },
    fetch: {
      label: 'createFuseFetch() Drop-in',
      code: `import { FuseClient, createFuseFetch } from 'fuse-agent';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: '${fuseIdVal}',
  apiKey: '${apiKeyVal}',
});

// Drop-in replacement for global fetch()
const guardedFetch = createFuseFetch(fuse);

const res = await guardedFetch(
  'https://app.fuse.rent/api/x402/agent-intel/12802,0:1'
);`,
    },
    errors: {
      label: 'Handling 202 & 403 Outcomes',
      code: `const res = await fuse.executeTask({
  taskId: 'task_high_value',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1?amount=40000',
});

if (res.fuseOutcome === 'PENDING_HUMAN_APPROVAL') {
  // Paused in Console -> Approvals tab until operator signs
  console.log('Waiting for approval:', res.approvalId);
}

// Once approved by human wallet, retry once with approvalId:
await fuse.executeTask({
  taskId: 'task_high_value',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1?amount=40000',
  approvalId: res.approvalId,
});`,
    },
  };

  const api = API_ENDPOINTS[apiTab];

  return (
    <div className="blueprint-grid relative flex min-h-screen w-full bg-[#F3F1EC] text-[#1F1E1C]">
      {/* Dim architectural backdrop matching Console */}
      <img
        src="/art/console-arch.webp"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="sync"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-[0.10] mix-blend-multiply"
      />

      {/* DOCKED LEFT SIDEBAR (Desktop) */}
      <aside className="sticky top-0 z-30 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-[#DAD6CD] bg-[#FFFFFF]/95 backdrop-blur-sm md:flex">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#DAD6CD] px-4">
            <button
              type="button"
              onClick={() => selectPage('overview')}
              className="flex items-center gap-2.5 text-left"
            >
              <img src="/logo.png" alt="Fuse" className="h-7 w-7 object-cover" />
              <span className="font-display text-base font-semibold tracking-[-0.02em]">Fuse</span>
            </button>
            <span className="mono bg-[#E4EBFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
              DOCS
            </span>
          </div>

          <div className="shrink-0 border-b border-[#DAD6CD] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6F76]" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter docs..."
                aria-label="Filter documentation sections"
                className="mono h-8 w-full border border-[#DAD6CD] bg-[#FBF6ED] pr-7 pl-8 text-xs outline-none focus:border-[#3A4FD1]"
              />
              <kbd className="mono pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 border border-[#DAD6CD] bg-white px-1 text-[9px] text-[#6B6F76]">
                /
              </kbd>
            </div>
          </div>

          <nav className="scroll-contain flex-1 space-y-4 overflow-y-auto p-3">
            {GROUP_ORDER.map((groupName) => {
              const items = visiblePages.filter((p) => p.group === groupName);
              if (items.length === 0) return null;
              return (
                <div key={groupName}>
                  <div className="mono px-2.5 text-[10px] font-bold uppercase tracking-widest text-[#6B6F76]">
                    {groupName}
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {items.map((item) => {
                      const active = activePage === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectPage(item.id)}
                          className={`flex h-8 w-full items-center justify-between px-2.5 text-left text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[#3A4FD1] text-white'
                              : 'text-[#54524E] hover:bg-[#EFEBE2] hover:text-[#1F1E1C]'
                          }`}
                        >
                          <span className="truncate">{item.title}</span>
                          {active && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {visiblePages.length === 0 && (
              <p className="px-2.5 text-xs text-[#6B6F76]">No matching topics.</p>
            )}
          </nav>
        </div>

        <div className="shrink-0 space-y-2 border-t border-[#DAD6CD] p-3 text-xs text-[#6B6F76]">
          <a
            href="https://ccdexplorer.io/testnet/contract/13230/0"
            target="_blank"
            rel="noreferrer"
            className="mono flex items-center justify-between border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-2 text-[11px] font-semibold text-[#1F1E1C] hover:border-[#3A4FD1] hover:text-[#3A4FD1]"
          >
            <span>Testnet &lt;13230, 0&gt;</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <div className="flex items-center justify-between px-1 pt-0.5">
            <a href="https://fuse.rent" className="hover:text-[#3A4FD1]">
              Main Site
            </a>
            <Link href="/console" className="font-semibold text-[#3A4FD1] hover:underline">
              Console
            </Link>
          </div>
        </div>
      </aside>

      {/* MOBILE DRAWER */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-[#1F1E1C]/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[#DAD6CD] bg-white">
            <div className="flex h-14 items-center justify-between border-b border-[#DAD6CD] px-4">
              <div className="flex items-center gap-2">
                <img src="/logo.png" alt="Fuse" className="h-6 w-6 object-cover" />
                <span className="font-display text-base font-semibold">Fuse Docs</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close docs menu"
                className="flex h-9 w-9 items-center justify-center border border-[#DAD6CD]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="shrink-0 border-b border-[#DAD6CD] p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6F76]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter docs..."
                  aria-label="Filter documentation sections"
                  className="mono h-9 w-full border border-[#DAD6CD] bg-[#FBF6ED] pr-3 pl-8 text-xs outline-none focus:border-[#3A4FD1]"
                />
              </div>
            </div>
            <div className="scroll-contain flex-1 space-y-4 overflow-y-auto p-3">
              {GROUP_ORDER.map((groupName) => {
                const items = visiblePages.filter((p) => p.group === groupName);
                if (items.length === 0) return null;
                return (
                  <div key={groupName}>
                    <div className="mono px-2 text-[10px] font-bold uppercase tracking-widest text-[#6B6F76]">
                      {groupName}
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectPage(item.id)}
                          className={`flex h-9 w-full items-center justify-between px-2.5 text-left text-xs font-medium ${
                            activePage === item.id
                              ? 'bg-[#3A4FD1] text-white'
                              : 'text-[#1F1E1C] hover:bg-[#EFEBE2]'
                          }`}
                        >
                          <span>{item.title}</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* FULL-WIDTH MAIN WORKSPACE */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-[#DAD6CD] bg-[#F3F1EC]/90 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open docs menu"
              className="flex h-8 w-8 items-center justify-center border border-[#DAD6CD] bg-white md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="mono flex min-w-0 items-center gap-1.5 truncate text-xs text-[#6B6F76]">
              <span>Docs</span>
              <ChevronRight className="h-3 w-3 shrink-0" />
              <span className="hidden sm:inline">{currentMeta.group}</span>
              <ChevronRight className="hidden h-3 w-3 shrink-0 sm:inline" />
              <span className="truncate font-semibold text-[#1F1E1C]">{currentMeta.title}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="https://fuse.rent"
              className="mono hidden rounded-full border border-[#DAD6CD] bg-white px-3 py-1 text-[11px] font-semibold text-[#1F1E1C] hover:border-[#3A4FD1] hover:text-[#3A4FD1] sm:inline-flex"
            >
              fuse.rent
            </a>
            <Link
              href="/console"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#3A4FD1] px-4 text-xs font-medium text-white transition-colors hover:bg-[#3245AC]"
            >
              Open Console
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        {/* EDGE-TO-EDGE FULL-WIDTH WORKSPACE */}
        <main className="w-full flex-1 p-5 sm:p-6 lg:p-8">
          <div key={activePage} className="animate-panel-enter space-y-5">
            {/* ========== PAGE 1: OVERVIEW (12-COL SPLIT WORKSPACE) ========== */}
            {activePage === 'overview' && (
              <>
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  {/* Left 7 Cols: Architecture + 5-Stage Pipeline */}
                  <div className="corner-ticks flex flex-col justify-between border border-[#1F1E1C] bg-white p-6 shadow-[3px_3px_0px_#3A4FD1] lg:col-span-7">
                    <div className="corner-ticks-bottom">
                      <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                        GETTING STARTED · OVERVIEW
                      </span>
                      <h1 className="font-display mt-3 text-3xl leading-[1.1] font-medium tracking-[-0.035em]">
                        Cryptographic circuit breakers for AI agents.
                      </h1>
                      <p className="mt-2.5 text-sm leading-relaxed text-[#6B6F76]">
                        Fuse keeps private keys outside LLM prompts. Agents only hold a scoped token (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">fuse_sk_...</code>). Every request runs through 5 deterministic gates checked against Concordium <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">&lt;13230, 0&gt;</code> and CIS-8004 identity records.
                      </p>

                      <div className="mt-5 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-5">
                        {[
                          ['01 · AGENT', 'Calls HTTP / MCP with fuse_sk_'],
                          ['02 · CHAIN', 'Checks <13230, 0> ACTIVE'],
                          ['03 · LIMITS', 'Enforces cap, budget & rate'],
                          ['04 · SELLER', 'Verifies CIS-8004 + SHA-256'],
                          ['05 · SETTLE', 'Sponsors tx + Art. 12 log'],
                        ].map(([stage, desc]) => (
                          <div key={stage} className="bg-[#FBF6ED] p-3">
                            <div className="mono text-[10px] font-bold text-[#3A4FD1]">{stage}</div>
                            <p className="mt-1 text-xs leading-snug text-[#54524E]">{desc}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right 5 Cols: Interactive Simulator */}
                  <div className="flex flex-col justify-between border border-[#DAD6CD] bg-white p-6 lg:col-span-5">
                    <div>
                      <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                        INTERACTIVE SIMULATOR
                      </span>
                      <h2 className="font-display mt-1 text-lg font-semibold">
                        Trace live proxy outcomes
                      </h2>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(Object.keys(SIM_SCENARIOS) as SimKey[]).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setSimKey(k);
                            }}
                            className={`pressable rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                              simKey === k
                                ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                                : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                            }`}
                          >
                            {SIM_SCENARIOS[k].label}
                          </button>
                        ))}
                      </div>

                      <div key={simKey} className="animate-panel-enter mt-4 border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] pb-2.5">
                          <span
                            className={`mono px-2 py-0.5 text-[10px] font-bold uppercase ${
                              sim.tone === 'sage'
                                ? 'bg-[#DEF2DB] text-[#2E402C]'
                                : sim.tone === 'amber'
                                  ? 'bg-[#FFE7C7] text-[#6F4A03]'
                                  : 'bg-[#FFE4E1] text-[#C23B3B]'
                            }`}
                          >
                            {sim.http} · {sim.outcome}
                          </span>
                          <span className="mono text-[10px] font-semibold text-[#54524E]">
                            Task: {sim.taskStatus}
                          </span>
                        </div>
                        <p className="mt-2.5 text-xs leading-relaxed text-[#1F1E1C]">{sim.verdict}</p>
                        <div className="mono mt-3 space-y-1 bg-[#1F1E1C] p-3 text-[11px] text-[#F3F1EC]">
                          {sim.headers.map((h) => (
                            <div key={h}>{h}</div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {sim.explorerUrl && (
                      <a
                        href={sim.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mono mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#3A4FD1] hover:underline"
                      >
                        {sim.explorerLabel}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Bottom Row: Threat Model + Architecture Card */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="border border-[#DAD6CD] bg-white p-6 lg:col-span-8">
                    <h2 className="font-display text-lg font-semibold">Threat Model &amp; Defenses</h2>
                    <div className="mt-3 overflow-x-auto border border-[#DAD6CD]">
                      <table className="w-full text-left text-xs">
                        <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                          <tr>
                            <th className="px-4 py-2.5">Threat</th>
                            <th className="px-4 py-2.5">What Fuse Enforces</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DAD6CD]">
                          {[
                            ['Prompt Injection Drain', 'Fails CIS-8004 verification and trips <13230, 0> with 0 CCD lost.'],
                            ['Runaway Retry Loop', 'Sliding velocity cap + total budget ceiling halt excess iterations.'],
                            ['Key Exfiltration', 'Agent only holds a revocable fuse_sk_ token — zero signing keys in env.'],
                            ['Open Redirect Spoof', 'Manual redirect check rejects 3xx hops to unapproved domains.'],
                          ].map(([t, e]) => (
                            <tr key={t}>
                              <td className="px-4 py-2.5 font-semibold text-[#1F1E1C]">{t}</td>
                              <td className="px-4 py-2.5 text-[#54524E]">{e}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="relative flex min-h-[220px] flex-col justify-between overflow-hidden bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-4">
                    <img
                      src="/art/athena-guard.webp"
                      alt="Fuse architecture"
                      loading="lazy"
                      decoding="async"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1F1E1C] via-[#1F1E1C]/50 to-transparent" />
                    <div className="relative z-10 flex items-center justify-between">
                      <span className="mono border border-white/25 bg-[#1F1E1C]/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest">
                        CONCORDIUM TESTNET
                      </span>
                      <span className="mono text-xs text-white/80">&lt;13230, 0&gt;</span>
                    </div>
                    <div className="relative z-10 border border-white/20 bg-[#1F1E1C]/90 p-4">
                      <div className="mono text-[10px] font-bold uppercase tracking-wider text-white/70">
                        NON-CUSTODIAL CONTRACT
                      </div>
                      <p className="font-display mt-1 text-base font-medium text-white">
                        Contract holds zero funds — pure state machine &amp; Art. 12 anchor.
                      </p>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ========== PAGE 2: QUICKSTART (12-COL SPLIT) ========== */}
            {activePage === 'quickstart' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-5 border border-[#DAD6CD] bg-white p-6 lg:col-span-7">
                  <div>
                    <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      GETTING STARTED · QUICKSTART
                    </span>
                    <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                      Protect any AI agent in 3 steps
                    </h1>
                    <p className="mt-1.5 text-sm text-[#6B6F76]">
                      Add spending rules, scam verification, and an emergency stop button without modifying prompts.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                    {[
                      ['STEP 01', 'Pair a Guard', 'Create a guard in /console, then approve the browser pairing from npx fuse-agent install. No keys to copy.'],
                      ['STEP 02', 'Link & Wrap', 'Link Claude or Cursor with npx fuse-agent install, or call fuse.executeTask().'],
                      ['STEP 03', 'Stay in Control', 'Approve big spends or click Emergency Stop to lock <13230, 0>.'],
                    ].map(([step, title, desc]) => (
                      <div key={step} className="bg-[#FBF6ED] p-4">
                        <div className="mono text-[10px] font-bold text-[#3A4FD1]">{step}</div>
                        <h2 className="font-display mt-1 text-sm font-semibold">{title}</h2>
                        <p className="mt-1 text-xs leading-relaxed text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-display text-sm font-semibold">Written for you by pairing</h2>
                      <span className="mono text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        No manual export
                      </span>
                    </div>
                    <div className="overflow-x-auto border border-[#DAD6CD]">
                    <table className="w-full text-left text-xs">
                      <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        <tr>
                          <th className="px-4 py-2.5">Env Variable</th>
                          <th className="px-4 py-2.5">Value</th>
                          <th className="px-4 py-2.5">Purpose</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DAD6CD]">
                        {[
                          ['FUSE_PROXY_URL', 'https://app.fuse.rent', 'Policy proxy and custody signer endpoint'],
                          ['FUSE_ID', '0x91ab...', 'On-chain Fuse identifier on <13230, 0>'],
                          ['FUSE_API_KEY', 'fuse_sk_...', 'Scoped bearer key with zero wallet custody'],
                        ].map(([v, ex, role]) => (
                          <tr key={v}>
                            <td className="mono px-4 py-2.5 font-bold text-[#1F1E1C]">{v}</td>
                            <td className="mono px-4 py-2.5 text-[#3A4FD1]">{ex}</td>
                            <td className="px-4 py-2.5 text-[#54524E]">{role}</td>
                          </tr>
                        ))}
                      </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <span className="mono text-xs text-white/60">1. Install Package</span>
                      <button
                        type="button"
                        onClick={() => copy('install', 'npm install fuse-agent')}
                        className="mono inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                      >
                        {copiedKey === 'install' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedKey === 'install' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="mono mt-3 text-sm text-[#F3F1EC]">npm install fuse-agent</pre>

                    <div className="mt-6 flex items-center justify-between border-b border-white/10 pb-3">
                      <span className="mono text-xs text-white/60">2. Pair &amp; Link</span>
                      <button
                        type="button"
                        onClick={() =>
                          copy(
                            'qsEnv',
                            'npx fuse-agent install',
                          )
                        }
                        className="mono inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                      >
                        {copiedKey === 'qsEnv' ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                    <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#F3F1EC]">{`npx fuse-agent install

# custom stdio server
npx fuse-agent install -- npx -y @playwright/mcp@latest`}</pre>
                  </div>

                  <div className="mt-6 border-t border-white/10 pt-4">
                    <Link
                      href="/console"
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#3A4FD1] px-5 text-xs font-semibold text-white transition-colors hover:bg-white hover:text-[#1F1E1C]"
                    >
                      Open Console to Pair a Guard
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* ========== PAGE 3: POLICY & SPEND CAPS (12-COL SPLIT + INTERACTIVE JSON BUILDER) ========== */}
            {activePage === 'policy' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left 7 Cols: Policy Schema Table */}
                <div className="border border-[#DAD6CD] bg-white p-6 lg:col-span-7">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    CORE SECURITY · POLICY ENGINE
                  </span>
                  <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                    Policy Schema &amp; Spend Caps
                  </h1>
                  <p className="mt-2 text-sm text-[#6B6F76]">
                    Every amount uses exact integer micro-units (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">1 CCD = 1,000,000 microCCD</code>) so floating-point precision drift cannot bypass a cap.
                  </p>

                  <div className="mt-5 overflow-x-auto border border-[#DAD6CD]">
                    <table className="w-full text-left text-xs">
                      <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        <tr>
                          <th className="px-4 py-2.5">Field</th>
                          <th className="px-4 py-2.5">Type</th>
                          <th className="px-4 py-2.5">Rule</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DAD6CD]">
                        {[
                          ['agentTokenAddress', 'string', 'Bound CIS-8004 identity token (e.g. 12802,0:1)'],
                          ['maxPerTxAmount', 'string (BigInt)', 'Ceiling per single payment; larger quotes trip the guard'],
                          ['maxTotalAmount', 'string (BigInt)', 'Cumulative cap across settled + in-flight tasks'],
                          ['stepUpThresholdAmount', 'string | null', 'Pauses above threshold with HTTP 202 awaiting signature'],
                          ['velocityLimit', '{ maxTxCount, windowSec }', 'Sliding rate guard halting runaway loops'],
                          ['allowedOrigins', 'string[]', 'Explicit destination HTTP origins allowed for calls'],
                          ['requireCounterpartyVerification', 'boolean', 'Mandates live CIS-8004 seller verification before paying'],
                          ['tripOnScopeViolation', 'boolean', 'Trips guard on-chain if agent calls an unknown origin'],
                        ].map(([f, t, r]) => (
                          <tr key={f}>
                            <td className="mono px-4 py-2.5 font-bold text-[#1F1E1C]">{f}</td>
                            <td className="mono px-4 py-2.5 text-[#3A4FD1]">{t}</td>
                            <td className="px-4 py-2.5 text-[#54524E]">{r}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right 5 Cols: Interactive Live Policy Builder */}
                <div className="flex flex-col justify-between border border-[#1F1E1C] bg-white p-6 shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                        LIVE POLICY BUILDER
                      </span>
                      <span className="mono text-[10px] text-[#6B6F76]">1 CCD = 1,000,000 micro</span>
                    </div>
                    <h2 className="font-display mt-1 text-lg font-semibold">
                      Test cap conversions live
                    </h2>

                    <div className="mt-4 space-y-3">
                      <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span>Max per payment</span>
                          <span className="mono tabular font-bold text-[#3A4FD1]">{policyMaxTx} CCD</span>
                        </div>
                        <input
                          type="range"
                          min={0.01}
                          max={0.5}
                          step={0.01}
                          value={policyMaxTx}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setPolicyMaxTx(v);
                            if (policyBudget < v) setPolicyBudget(v);
                          }}
                          className="mt-2 w-full accent-[#3A4FD1]"
                        />
                      </div>

                      <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span>Total budget cap</span>
                          <span className="mono tabular font-bold text-[#3A4FD1]">{policyBudget} CCD</span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={2}
                          step={0.05}
                          value={policyBudget}
                          onChange={(e) => setPolicyBudget(Number(e.target.value))}
                          className="mt-2 w-full accent-[#3A4FD1]"
                        />
                      </div>

                      <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-3">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span>Ask human above</span>
                          <span className="mono tabular font-bold text-[#3A4FD1]">
                            {policyStepUp > 0 ? `${policyStepUp} CCD` : 'Off'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.2}
                          step={0.005}
                          value={policyStepUp}
                          onChange={(e) => setPolicyStepUp(Number(e.target.value))}
                          className="mt-2 w-full accent-[#3A4FD1]"
                        />
                      </div>

                      <label className="flex items-center gap-2.5 border border-[#DAD6CD] bg-[#FBF6ED] p-3 text-xs">
                        <input
                          type="checkbox"
                          checked={policyStrictOrigin}
                          onChange={(e) => setPolicyStrictOrigin(e.target.checked)}
                          className="h-4 w-4 accent-[#3A4FD1]"
                        />
                        <span>Trip contract on unapproved domain call</span>
                      </label>
                    </div>
                  </div>

                  <div className="mt-4 bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="mono text-[10px] text-white/60">Compiled Policy JSON</span>
                      <button
                        type="button"
                        onClick={() => copy('policyJson', livePolicyJson)}
                        className="mono rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#1F1E1C]"
                      >
                        {copiedKey === 'policyJson' ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                    <pre className="mono mt-2.5 overflow-x-auto text-[11px] leading-relaxed text-[#F3F1EC]">
                      {livePolicyJson}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* ========== PAGE 4: CIS-8004 FIREWALL (12-COL SPLIT + INTERACTIVE INSPECTOR) ========== */}
            {activePage === 'firewall' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-5 border border-[#DAD6CD] bg-white p-6 lg:col-span-7">
                  <div>
                    <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      CORE SECURITY · COUNTERPARTY FIREWALL
                    </span>
                    <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                      CIS-8004 &amp; CIS-8 Seller Verification
                    </h1>
                    <p className="mt-2 text-sm text-[#6B6F76]">
                      When a seller responds with <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">HTTP 402 Payment Required</code>, Fuse validates the payee against Concordium CIS-8004 Registry (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">&lt;12802, 0&gt;</code>) before signing anything.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-5">
                    {[
                      ['01 · TOKEN', 'Reads seller CIS-8004 token ID'],
                      ['02 · VIEW', 'Queries get_agent_info on-chain'],
                      ['03 · ACTIVE', 'Verifies active & unrevoked'],
                      ['04 · WALLET', 'Matches quote.payTo == wallet'],
                      ['05 · CARD HASH', 'Asserts agent_uri SHA-256'],
                    ].map(([st, desc]) => (
                      <div key={st} className="bg-[#FBF6ED] p-3.5">
                        <div className="mono text-[10px] font-bold text-[#3A4FD1]">{st}</div>
                        <p className="mt-1 text-xs leading-snug text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>

                  <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-5">
                    <h2 className="font-display text-base font-semibold">3xx Open-Redirect Guard</h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#54524E]">
                      All proxy fetches run with <code className="mono bg-white px-1.5 py-0.5 text-[11px]">redirect: &apos;manual&apos;</code>. If an allowlisted host redirects to an external origin, Fuse rejects the hop before any secret or payment leaves the proxy.
                    </p>
                  </div>
                </div>

                {/* Right 5 Cols: Interactive Seller Check Inspector */}
                <div className="flex flex-col justify-between border border-[#1F1E1C] bg-white p-6 shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <div>
                    <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      INTERACTIVE VERIFIER
                    </span>
                    <h2 className="font-display mt-1 text-lg font-semibold">
                      Inspect firewall verdicts
                    </h2>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(Object.keys(FIREWALL_CASES) as FirewallCaseKey[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setFirewallCase(k)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            firewallCase === k
                              ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                              : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                          }`}
                        >
                          {FIREWALL_CASES[k].label}
                        </button>
                      ))}
                    </div>

                    <div key={firewallCase} className="animate-panel-enter mt-4 border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                      <span
                        className={`mono inline-block px-2 py-0.5 text-[10px] font-bold uppercase ${
                          fw.tone === 'sage'
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : fw.tone === 'amber'
                              ? 'bg-[#FFE7C7] text-[#6F4A03]'
                              : 'bg-[#FFE4E1] text-[#C23B3B]'
                        }`}
                      >
                        {fw.verdict}
                      </span>
                      <p className="mt-2.5 text-xs leading-relaxed text-[#1F1E1C]">{fw.summary}</p>
                    </div>
                  </div>

                  <div className="mt-4 bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                    <div className="mono border-b border-white/10 pb-2 text-[10px] text-white/60">
                      Verification Trace Output
                    </div>
                    <pre className="mono mt-2.5 overflow-x-auto text-[11px] leading-relaxed text-[#F3F1EC]">
                      {fw.trace}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* ========== PAGE 5: TASK-SCOPED EXECUTION (12-COL SPLIT + STATE TRACER) ========== */}
            {activePage === 'tasks' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="border border-[#DAD6CD] bg-white p-6 lg:col-span-7">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    CORE SECURITY · TASKS
                  </span>
                  <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                    Task-Scoped Execution &amp; Budget Locking
                  </h1>
                  <p className="mt-2 text-sm text-[#6B6F76]">
                    Calls routed via <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">POST /api/proxy/task</code> reserve budget atomically so concurrent requests cannot race past total caps.
                  </p>

                  <div className="mt-5 overflow-x-auto border border-[#DAD6CD]">
                    <table className="w-full text-left text-xs">
                      <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        <tr>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Trigger Condition</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DAD6CD]">
                        {[
                          ['EXECUTING', 'Task claimed and active state verified on Concordium <13230, 0>'],
                          ['SETTLED', 'Upstream returned free 200 OK or verified x402 payment settled cleanly'],
                          ['PENDING', 'Price exceeded stepUpThresholdAmount (returns 202 with approvalId)'],
                          ['BLOCKED', 'Origin allowlist, 3xx redirect, or denied approval locked the retry'],
                          ['TRIPPED', 'Budget, velocity, or CIS-8004 verification failed and tripped the breaker'],
                          ['CANCELLED', 'Operator triggered kill_fuse — cancels all pending & executing tasks'],
                        ].map(([s, d]) => (
                          <tr key={s}>
                            <td className="mono px-4 py-2.5 font-bold text-[#3A4FD1]">{s}</td>
                            <td className="px-4 py-2.5 text-[#54524E]">{d}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right 5 Cols: Interactive Lifecycle Tracer */}
                <div className="flex flex-col justify-between border border-[#1F1E1C] bg-white p-6 shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <div>
                    <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      INTERACTIVE LIFECYCLE
                    </span>
                    <h2 className="font-display mt-1 text-lg font-semibold">
                      Step through task transitions
                    </h2>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(Object.keys(TASK_STEPS) as TaskStepKey[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setTaskStep(k)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            taskStep === k
                              ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                              : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                          }`}
                        >
                          {TASK_STEPS[k].label}
                        </button>
                      ))}
                    </div>

                    <div key={taskStep} className="animate-panel-enter mt-4 border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                      <span
                        className={`mono inline-block px-2 py-0.5 text-[10px] font-bold uppercase ${
                          ts.tone === 'sage'
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : ts.tone === 'amber'
                              ? 'bg-[#FFE7C7] text-[#6F4A03]'
                              : 'bg-[#FFE4E1] text-[#C23B3B]'
                        }`}
                      >
                        STATUS: {ts.status}
                      </span>
                      <p className="mt-2.5 text-xs leading-relaxed text-[#1F1E1C]">{ts.explanation}</p>
                    </div>
                  </div>

                  <div className="mt-4 bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                    <div className="mono border-b border-white/10 pb-2 text-[10px] text-white/60">
                      GET /api/fuses/:id/tasks Record
                    </div>
                    <pre className="mono mt-2.5 overflow-x-auto text-[11px] leading-relaxed text-[#F3F1EC]">
                      {ts.payload}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* ========== PAGE 6: MCP WRAPPER (6 / 6 SPLIT) ========== */}
            {activePage === 'mcp' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-5 border border-[#DAD6CD] bg-white p-6 lg:col-span-6">
                  <div>
                    <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      DEVELOPER GUIDES · MCP WRAPPER
                    </span>
                    <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                      Wrap Claude, Cursor, or any MCP Server
                    </h1>
                    <p className="mt-2 text-sm text-[#6B6F76]">
                      <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">npx fuse-agent install</code> pairs your guard and writes this client config for you. <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">npx fuse-agent wrap</code> proxies stdio JSON-RPC traffic and cuts off upstream tools immediately if tripped or killed.
                    </p>
                  </div>

                  <div className="space-y-3 border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                    <div>
                      <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                        1. Pick Server Preset
                      </span>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(Object.keys(MCP_PRESETS) as McpPresetKey[]).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setMcpPreset(k)}
                            className={`rounded-full border px-3 py-1 text-xs font-medium ${
                              mcpPreset === k
                                ? 'border-[#3A4FD1] bg-[#3A4FD1] text-white'
                                : 'border-[#DAD6CD] bg-white text-[#1F1E1C]'
                            }`}
                          >
                            {MCP_PRESETS[k].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                          2. Guard ID (written by pairing)
                        </span>
                        <input
                          type="text"
                          value={customFuseId}
                          onChange={(e) => setCustomFuseId(e.target.value)}
                          placeholder="YOUR_GUARD_ID"
                          className="mono mt-1 w-full border border-[#DAD6CD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                        />
                      </label>

                      <label className="block">
                        <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                          3. Agent Key (written by pairing)
                        </span>
                        <input
                          type="text"
                          value={customApiKey}
                          onChange={(e) => setCustomApiKey(e.target.value)}
                          placeholder="fuse_sk_YOUR_KEY"
                          className="mono mt-1 w-full border border-[#DAD6CD] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#3A4FD1]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {[
                      ['fuse_task', 'Task-scoped paid or free HTTP call'],
                      ['fuse_fetch', 'Policy-enforced fetch with retry support'],
                      ['fuse_status', 'Live budget, velocity & on-chain state'],
                      ['fuse_verify_counterparty', 'CIS-8004 seller check before paying'],
                    ].map(([tool, desc]) => (
                      <div key={tool} className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                        <code className="mono text-xs font-bold text-[#3A4FD1]">{tool}</code>
                        <p className="mt-1 text-xs text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right 6 Cols: Unified Dark Config Output */}
                <div className="flex flex-col border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1] lg:col-span-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
                    <div className="inline-flex rounded-full bg-white/10 p-1">
                      <button
                        type="button"
                        onClick={() => setMcpCodeTab('cli')}
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          mcpCodeTab === 'cli' ? 'bg-[#3A4FD1] text-white' : 'text-white/70 hover:text-white'
                        }`}
                      >
                        Terminal Command
                      </button>
                      <button
                        type="button"
                        onClick={() => setMcpCodeTab('claude')}
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          mcpCodeTab === 'claude' ? 'bg-[#3A4FD1] text-white' : 'text-white/70 hover:text-white'
                        }`}
                      >
                        claude_desktop_config.json
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => copy('mcpOut', mcpCodeTab === 'cli' ? wrapCmd : claudeConfig)}
                      className="mono inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                    >
                      <Terminal className="h-3 w-3" />
                      {copiedKey === 'mcpOut' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>

                  <pre className="mono mt-4 flex-1 overflow-auto text-xs leading-relaxed text-[#F3F1EC]">
                    {mcpCodeTab === 'cli' ? wrapCmd : claudeConfig}
                  </pre>
                </div>
              </div>
            )}

            {/* ========== PAGE 7: TYPESCRIPT SDK & CLI (5 / 7 SPLIT) ========== */}
            {activePage === 'sdk' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-4 border border-[#DAD6CD] bg-white p-6 lg:col-span-5">
                  <div>
                    <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      DEVELOPER GUIDES · SDK &amp; CLI
                    </span>
                    <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                      TypeScript SDK &amp; CLI
                    </h1>
                    <p className="mt-1.5 text-sm text-[#6B6F76]">
                      Pick an example tab to switch the live TypeScript snippet on the right.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {[
                      ['npx fuse-agent install -- <cmd>', 'Link and wrap stdio MCP servers with live breaker enforcement'],
                      ['npx fuse-agent status', 'Show the linked guard, remaining budget, speed window & contract state'],
                      ['npx fuse-agent audit verify <file>', 'Verify SHA-256 hash chain + Ed25519 signatures offline'],
                    ].map(([cmd, desc]) => (
                      <div key={cmd} className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                        <code className="mono text-xs font-bold text-[#3A4FD1]">{cmd}</code>
                        <p className="mt-1 text-xs text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1] lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
                    <div className="inline-flex rounded-full bg-white/10 p-1">
                      {(Object.keys(sdkSnippets) as SdkTabKey[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setSdkTab(k)}
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            sdkTab === k ? 'bg-[#3A4FD1] text-white' : 'text-white/70 hover:text-white'
                          }`}
                        >
                          {sdkSnippets[k].label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => copy('sdkOut', sdkSnippets[sdkTab].code)}
                      className="mono rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                    >
                      {copiedKey === 'sdkOut' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mono mt-4 flex-1 overflow-auto text-xs leading-relaxed text-[#F3F1EC]">
                    {sdkSnippets[sdkTab].code}
                  </pre>
                </div>
              </div>
            )}

            {/* ========== PAGE 8: REST API REFERENCE (FULL-WIDTH 5 / 7 EXPLORER) ========== */}
            {activePage === 'api' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border border-[#DAD6CD] bg-white p-5">
                  <div>
                    <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      DEVELOPER GUIDES · REST API
                    </span>
                    <h1 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em]">
                      Interactive Proxy API Explorer
                    </h1>
                  </div>

                  <div className="snap-strip flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                    {(Object.keys(API_ENDPOINTS) as ApiKey[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setApiTab(k);
                        }}
                        className={`pressable mono shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                          apiTab === k
                            ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                            : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                        }`}
                      >
                        {API_ENDPOINTS[k].tab}
                      </button>
                    ))}
                  </div>
                </div>

                <div key={apiTab} className="animate-panel-enter grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="flex flex-col justify-between border border-[#DAD6CD] bg-white p-6 lg:col-span-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] pb-3">
                        <div className="flex items-center gap-2">
                          <span className="mono bg-[#3A4FD1] px-2.5 py-0.5 text-[10px] font-bold text-white">
                            {api.method}
                          </span>
                          <code className="mono text-sm font-semibold">{api.path}</code>
                        </div>
                      </div>
                      <div className="mono mt-2.5 text-[11px] text-[#6B6F76]">Auth: {api.auth}</div>
                      <p className="mt-3 text-sm leading-relaxed text-[#54524E]">{api.summary}</p>
                    </div>

                    <div className="mt-4 bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                      <div className="mono mb-2 text-[10px] font-bold uppercase text-white/55">
                        Request Body
                      </div>
                      <pre className="mono overflow-x-auto text-xs text-[#F3F1EC]">{api.request}</pre>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-7">
                    <div>
                      <div className="mono mb-2 border-b border-white/10 pb-2 text-[10px] font-bold uppercase text-white/55">
                        Sample Response
                      </div>
                      <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#F3F1EC]">
                        {api.response}
                      </pre>
                    </div>

                    <div className="mt-5 border border-white/15 bg-white/5 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="mono text-[10px] font-bold uppercase text-white/60">
                          cURL Command
                        </span>
                        <button
                          type="button"
                          onClick={() => copy('curl', api.curl)}
                          className="mono rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                        >
                          {copiedKey === 'curl' ? 'Copied!' : 'Copy curl'}
                        </button>
                      </div>
                      <pre className="mono mt-2 overflow-x-auto text-xs text-[#F3F1EC]">{api.curl}</pre>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========== PAGE 9: SMART CONTRACT (7 / 5 SPLIT) ========== */}
            {activePage === 'contract' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="border border-[#DAD6CD] bg-white p-6 lg:col-span-7">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    ON-CHAIN &amp; AUDIT · CONCORDIUM RUST
                  </span>
                  <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                    Smart Contract &lt;13230, 0&gt;
                  </h1>
                  <p className="mt-2 text-sm text-[#6B6F76]">
                    Zero-fund on-chain breaker state machine (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">Active | Tripped | Killed</code>) and SHA-256 audit root anchor.
                  </p>

                  <div className="mt-5 overflow-x-auto border border-[#DAD6CD]">
                    <table className="w-full text-left text-xs">
                      <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        <tr>
                          <th className="px-4 py-2.5">Entrypoint</th>
                          <th className="px-4 py-2.5">Caller</th>
                          <th className="px-4 py-2.5">Effect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DAD6CD]">
                        {[
                          ['register_fuse', 'Owner', 'Creates guard record, binds CIS-8004 identity & sets Active'],
                          ['trip_fuse', 'Proxy / Owner', 'Transitions Active -> Tripped with reason & audit hash root'],
                          ['kill_fuse', 'Owner only', 'Permanently sets Killed across proxy & wrapped MCP tools'],
                          ['reset_fuse', 'Owner only', 'Returns Tripped or Killed guard back to Active after review'],
                          ['anchor_audit_root', 'Proxy / Owner', 'Writes 32-byte SHA-256 hash-chain head to Concordium'],
                          ['get_fuse_state', 'View (Public)', 'Returns status, spend tally, trip reason & latest audit root'],
                        ].map(([fn, caller, eff]) => (
                          <tr key={fn}>
                            <td className="mono px-4 py-2.5 font-bold text-[#1F1E1C]">{fn}</td>
                            <td className="mono px-4 py-2.5 text-[#3A4FD1]">{caller}</td>
                            <td className="px-4 py-2.5 text-[#54524E]">{eff}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-col justify-between border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <div>
                    <span className="mono text-[10px] font-bold uppercase tracking-widest text-white/60">
                      ON-CHAIN STATE MACHINE
                    </span>
                    <div className="mt-4 space-y-2.5">
                      {[
                        ['ACTIVE', 'Payments & MCP tools permitted inside spend & seller rules'],
                        ['TRIPPED', 'Frozen automatically on limit, velocity, or scam check breach'],
                        ['KILLED', 'Locked by human owner wallet across all tools until reset_fuse'],
                      ].map(([st, d]) => (
                        <div key={st} className="border border-white/15 bg-white/5 p-3.5">
                          <div className="mono text-xs font-bold text-white">{st}</div>
                          <p className="mt-1 text-xs text-white/70">{d}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <a
                    href="https://ccdexplorer.io/testnet/contract/13230/0"
                    target="_blank"
                    rel="noreferrer"
                    className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#3A4FD1] px-5 text-xs font-semibold text-white hover:bg-white hover:text-[#1F1E1C]"
                  >
                    Inspect &lt;13230, 0&gt; on Explorer
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}

            {/* ========== PAGE 10: AUDIT TRAIL & LIVE PROOFS (7 / 5 SPLIT) ========== */}
            {activePage === 'proofs' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="border border-[#DAD6CD] bg-white p-6 lg:col-span-7">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    ON-CHAIN &amp; AUDIT · VERIFIED PROOFS
                  </span>
                  <h1 className="font-display mt-3 text-3xl font-medium tracking-[-0.03em]">
                    Live Concordium Testnet Proofs
                  </h1>
                  <p className="mt-2 text-sm text-[#6B6F76]">
                    Publicly verifiable transactions executed by Fuse on Concordium Testnet.
                  </p>

                  <div className="mt-5 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-2">
                    {[
                      {
                        tag: 'SMART CONTRACT',
                        title: 'fuse-breaker <13230, 0>',
                        url: 'https://ccdexplorer.io/testnet/contract/13230/0',
                        desc: 'Stores Active/Tripped/Killed state and latest SHA-256 audit root.',
                      },
                      {
                        tag: 'SPONSORED X402 PAYMENT',
                        title: 'Zero-gas agent settlement',
                        url: 'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
                        desc: 'Verified 0.01 CCD settlement sponsored on Concordium Testnet.',
                      },
                      {
                        tag: 'CIRCUIT BREAKER TRIP',
                        title: 'On-chain trip_fuse + anchor',
                        url: 'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
                        desc: 'Counterparty violation automatically anchors hash root & trips.',
                      },
                      {
                        tag: 'EMERGENCY KILL SWITCH',
                        title: 'Owner kill_fuse lock',
                        url: 'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
                        desc: 'Cryptographic owner stop order verifiable publicly on ccdexplorer.',
                      },
                    ].map((card) => (
                      <a
                        key={card.title}
                        href={card.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex flex-col justify-between bg-[#FBF6ED] p-5 transition-colors hover:bg-[#E4EBFE]/60"
                      >
                        <div>
                          <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                            {card.tag}
                          </div>
                          <h2 className="font-display mt-2 text-base font-semibold text-[#1F1E1C]">
                            {card.title}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-[#54524E]">{card.desc}</p>
                        </div>
                        <div className="mono mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1E1C] group-hover:text-[#3A4FD1]">
                          View on ccdexplorer.io
                          <ExternalLink className="h-3.5 w-3.5" />
                        </div>
                      </a>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col justify-between border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] shadow-[3px_3px_0px_#3A4FD1] lg:col-span-5">
                  <div>
                    <span className="mono text-[10px] font-bold uppercase tracking-widest text-white/60">
                      EU AI ACT ART. 12 &amp; 14 CHAIN
                    </span>
                    <p className="mt-2 text-xs leading-relaxed text-white/75">
                      Every event links cryptographically to its predecessor and carries an Ed25519 signature anchored to Concordium.
                    </p>
                    <pre className="mono mt-4 overflow-x-auto bg-white/5 p-4 text-[11px] leading-relaxed text-[#F3F1EC]">{`{
  "sequence": 4,
  "kind": "COUNTERPARTY_VIOLATION",
  "previousEventHash": "7a1d9e02...",
  "eventHash": "a426aabc...",
  "signature": "<ed25519_sig>",
  "anchoredOn": "<13230, 0>"
}`}</pre>
                  </div>

                  <div className="mt-4 border-t border-white/10 pt-4">
                    <div className="mono text-[10px] text-white/60">Verify exported bundle offline:</div>
                    <code className="mono mt-1 block text-xs text-white">
                      npx fuse-agent audit verify ./fuse-audit.json
                    </code>
                  </div>
                </div>
              </div>
            )}

            {/* PREVIOUS / NEXT PAGE FOOTER BAR */}
            <div className="grid grid-cols-1 gap-3 border-t border-[#DAD6CD] pt-5 sm:grid-cols-2">
              {prevPage ? (
                <button
                  type="button"
                  onClick={() => selectPage(prevPage.id)}
                  className="flex items-center gap-3 border border-[#DAD6CD] bg-white p-4 text-left transition-colors hover:border-[#1F1E1C]"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0 text-[#6B6F76]" />
                  <div className="min-w-0">
                    <div className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                      Previous
                    </div>
                    <div className="font-display truncate text-sm font-semibold text-[#1F1E1C]">
                      {prevPage.title}
                    </div>
                  </div>
                </button>
              ) : (
                <div />
              )}

              {nextPage && (
                <button
                  type="button"
                  onClick={() => selectPage(nextPage.id)}
                  className="flex items-center justify-between gap-3 border border-[#DAD6CD] bg-white p-4 text-right transition-colors hover:border-[#1F1E1C]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="mono text-[10px] font-bold uppercase text-[#3A4FD1]">Next</div>
                    <div className="font-display truncate text-sm font-semibold text-[#1F1E1C]">
                      {nextPage.title}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#3A4FD1]" />
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
