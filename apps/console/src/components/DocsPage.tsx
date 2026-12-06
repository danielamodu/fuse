'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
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
      'A malicious webpage attempted to redirect payment to an unverified address. Fuse blocks execution before signing, logs 0.00 CCD spent, and trips the contract on Concordium.',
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
  const [simKey, setSimKey] = useState<SimKey>('safe');
  const [mcpPreset, setMcpPreset] = useState<McpPresetKey>('filesystem');
  const [customFuseId, setCustomFuseId] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [apiTab, setApiTab] = useState<ApiKey>('task');

  useEffect(() => {
    const hash = window.location.hash.replace('#', '') as DocPageId;
    if (DOC_PAGES.some((p) => p.id === hash)) {
      setActivePage(hash);
    }
  }, []);

  function selectPage(id: DocPageId) {
    setActivePage(id);
    setMobileNavOpen(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${id}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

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
  const preset = MCP_PRESETS[mcpPreset];
  const fuseIdVal = customFuseId.trim() || 'YOUR_GUARD_ID';
  const apiKeyVal = customApiKey.trim() || 'fuse_sk_YOUR_KEY';

  const wrapCmd = `FUSE_PROXY_URL=https://app.fuse.rent \\\nFUSE_ID=${fuseIdVal} \\\nFUSE_API_KEY=${apiKeyVal} \\\nnpx fuse wrap -- ${preset.cmd.join(' ')}`;

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        [`fuse-${mcpPreset}`]: {
          command: 'npx',
          args: ['fuse', 'wrap', '--', ...preset.cmd],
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

  const policyExample = JSON.stringify(
    {
      agentTokenAddress: '12802,0:1',
      asset: 'CCD',
      maxPerTxAmount: '50000',
      maxTotalAmount: '250000',
      stepUpThresholdAmount: '20000',
      velocityLimit: { maxTxCount: 5, windowSec: 60 },
      allowedOrigins: ['https://app.fuse.rent'],
      requireCounterpartyVerification: true,
      tripOnScopeViolation: false,
    },
    null,
    2,
  );

  const api = API_ENDPOINTS[apiTab];

  return (
    <div className="blueprint-grid relative flex min-h-screen w-full bg-[#F3F1EC] text-[#1F1E1C]">
      {/* Dim architectural backdrop matching Console */}
      <img
        src="/art/console-arch.webp"
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-[0.10] mix-blend-multiply"
      />

      {/* DOCKED LEFT SIDEBAR (Desktop) */}
      <aside className="sticky top-0 z-30 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-[#DAD6CD] bg-[#FFFFFF]/95 backdrop-blur-sm md:flex">
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Brand Header */}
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

          {/* Search */}
          <div className="shrink-0 border-b border-[#DAD6CD] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6F76]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter docs..."
                className="mono h-8 w-full border border-[#DAD6CD] bg-[#FBF6ED] pr-2.5 pl-8 text-xs outline-none focus:border-[#3A4FD1]"
              />
            </div>
          </div>

          {/* Grouped Multi-Page Nav */}
          <nav className="flex-1 space-y-4 overflow-y-auto p-3">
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

        {/* Sidebar Footer */}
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
          <aside className="relative z-10 flex h-full w-72 flex-col border-r border-[#DAD6CD] bg-white">
            <div className="flex h-14 items-center justify-between border-b border-[#DAD6CD] px-4">
              <div className="flex items-center gap-2">
                <img src="/logo.png" alt="Fuse" className="h-6 w-6 object-cover" />
                <span className="font-display text-base font-semibold">Fuse Docs</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="flex h-8 w-8 items-center justify-center border border-[#DAD6CD]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-3">
              {GROUP_ORDER.map((groupName) => {
                const items = DOC_PAGES.filter((p) => p.group === groupName);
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

      {/* MAIN WORKSPACE */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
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

        {/* PAGE BODY */}
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-8 sm:py-10">
          <div key={activePage} className="animate-panel-enter space-y-6">
            {/* ========== PAGE 1: OVERVIEW ========== */}
            {activePage === 'overview' && (
              <>
                <div className="corner-ticks border border-[#1F1E1C] bg-white shadow-[3px_3px_0px_#3A4FD1]">
                  <div className="corner-ticks-bottom p-6 sm:p-8">
                    <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                      GETTING STARTED · OVERVIEW
                    </span>
                    <h1 className="font-display mt-4 text-3xl leading-[1.12] font-medium tracking-[-0.035em] sm:text-4xl">
                      Cryptographic circuit breakers for AI agents.
                    </h1>
                    <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#6B6F76] sm:text-base">
                      Fuse keeps private keys completely outside AI prompts and runtimes. Agents only
                      hold a scoped Bearer token (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">fuse_sk_...</code>).
                      Every request passes through a deterministic 5-stage proxy checked against
                      Concordium contract <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">&lt;13230, 0&gt;</code> and CIS-8004 identity records.
                    </p>

                    <div className="mt-6 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-5">
                      {[
                        ['01 · AGENT', 'Calls HTTP / MCP with fuse_sk_ key'],
                        ['02 · CHAIN', 'Checks <13230, 0> is ACTIVE'],
                        ['03 · LIMITS', 'Enforces cap, budget & rate'],
                        ['04 · SELLER', 'Verifies CIS-8004 + SHA-256 card'],
                        ['05 · SETTLE', 'Sponsors tx + chains Art. 12 log'],
                      ].map(([stage, desc]) => (
                        <div key={stage} className="bg-[#FBF6ED] p-3.5">
                          <div className="mono text-[10px] font-bold text-[#3A4FD1]">{stage}</div>
                          <p className="mt-1 text-xs leading-snug text-[#54524E]">{desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Threat Model */}
                <div className="border border-[#DAD6CD] bg-white p-6">
                  <h2 className="font-display text-lg font-semibold">Threat Model</h2>
                  <div className="mt-4 overflow-x-auto border border-[#DAD6CD]">
                    <table className="w-full text-left text-xs">
                      <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        <tr>
                          <th className="px-4 py-2.5">Threat</th>
                          <th className="px-4 py-2.5">What Fuse Enforces</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DAD6CD]">
                        {[
                          [
                            'Prompt Injection Drain',
                            'Fails CIS-8004 counterparty verification and trips <13230, 0> with 0 CCD spent.',
                          ],
                          [
                            'Runaway Retry Loop',
                            'Sliding velocity window (maxTxCount / windowSec) and total budget ceiling block excess calls.',
                          ],
                          [
                            'Key Extraction from Context',
                            'Agent never has access to wallet mnemonics or signing keys — only a revocable proxy token.',
                          ],
                          [
                            'Open Redirect Origin Spoof',
                            'Manual redirect inspection rejects 3xx redirects leaving allowlisted origins.',
                          ],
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

                {/* Interactive Simulator */}
                <div className="border border-[#DAD6CD] bg-white p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                        INTERACTIVE SIMULATOR
                      </span>
                      <h2 className="font-display mt-1 text-lg font-semibold">
                        Trace proxy outcomes
                      </h2>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(SIM_SCENARIOS) as SimKey[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setSimKey(k)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                            simKey === k
                              ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                              : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                          }`}
                        >
                          {SIM_SCENARIOS[k].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div key={simKey} className="animate-panel-enter mt-4 border border-[#DAD6CD] bg-[#FBF6ED] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] pb-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`mono px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            sim.tone === 'sage'
                              ? 'bg-[#DEF2DB] text-[#2E402C]'
                              : sim.tone === 'amber'
                                ? 'bg-[#FFE7C7] text-[#6F4A03]'
                                : 'bg-[#FFE4E1] text-[#C23B3B]'
                          }`}
                        >
                          {sim.http} · {sim.outcome}
                        </span>
                        <span className="mono border border-[#DAD6CD] bg-white px-2.5 py-0.5 text-[10px] font-semibold">
                          Task: {sim.taskStatus}
                        </span>
                      </div>
                      {sim.explorerUrl && (
                        <a
                          href={sim.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mono inline-flex items-center gap-1 text-xs font-semibold text-[#3A4FD1] hover:underline"
                        >
                          {sim.explorerLabel}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <p className="mt-3 text-sm text-[#1F1E1C]">{sim.verdict}</p>
                    <div className="mono mt-3 space-y-1 bg-[#1F1E1C] p-3.5 text-xs text-[#F3F1EC]">
                      {sim.headers.map((h) => (
                        <div key={h}>{h}</div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ========== PAGE 2: QUICKSTART ========== */}
            {activePage === 'quickstart' && (
              <>
                <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    GETTING STARTED · QUICKSTART
                  </span>
                  <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                    Protect any AI agent in 3 steps
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                    Deploy a spending guard without changing your LLM prompts or exposing Concordium private keys.
                  </p>

                  <div className="mt-6 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                    {[
                      ['STEP 01', 'Create a Guard', 'Open /console, set per-tx & total CCD sliders, sign once, and copy your fuse_sk_... key.'],
                      ['STEP 02', 'Wrap or Integrate', 'Run npx fuse wrap around any MCP server, or call fuse.executeTask() in TypeScript.'],
                      ['STEP 03', 'Supervise Live', 'Approve big spends in Approvals, verify hashes, or freeze everything via Emergency Stop.'],
                    ].map(([step, title, desc]) => (
                      <div key={step} className="bg-[#FBF6ED] p-5">
                        <div className="mono text-[10px] font-bold text-[#3A4FD1]">{step}</div>
                        <h2 className="font-display mt-1.5 text-base font-semibold">{title}</h2>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-3 border border-[#1F1E1C] bg-[#1F1E1C] px-5 py-3.5 text-[#F3F1EC]">
                    <code className="mono text-xs sm:text-sm">npm install fuse</code>
                    <button
                      type="button"
                      onClick={() => copy('install', 'npm install fuse')}
                      className="mono inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-[11px] font-semibold text-[#1F1E1C] hover:bg-[#E4EBFE]"
                    >
                      {copiedKey === 'install' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedKey === 'install' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <div className="border border-[#DAD6CD] bg-white p-6">
                  <h2 className="font-display text-lg font-semibold">Environment Variables</h2>
                  <div className="mt-4 overflow-x-auto border border-[#DAD6CD]">
                    <table className="w-full text-left text-xs">
                      <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                        <tr>
                          <th className="px-4 py-2.5">Variable</th>
                          <th className="px-4 py-2.5">Example</th>
                          <th className="px-4 py-2.5">Purpose</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DAD6CD]">
                        {[
                          ['FUSE_PROXY_URL', 'https://app.fuse.rent', 'Policy proxy and custody signer URL'],
                          ['FUSE_ID', '0x91ab...', 'On-chain Fuse identifier on <13230, 0>'],
                          ['FUSE_API_KEY', 'fuse_sk_...', 'Scoped bearer key with zero key custody'],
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
              </>
            )}

            {/* ========== PAGE 3: POLICY & SPEND CAPS ========== */}
            {activePage === 'policy' && (
              <>
                <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    CORE SECURITY · POLICY ENGINE
                  </span>
                  <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                    Policy Schema &amp; Spend Caps
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                    Every policy amount uses exact BigInt micro-units (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">1 CCD = 1,000,000 microCCD</code>) so floating-point precision drift is impossible.
                  </p>

                  <div className="mt-6 overflow-x-auto border border-[#DAD6CD]">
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
                          ['maxPerTxAmount', 'string (BigInt)', 'Ceiling per individual payment; larger quotes trip the fuse'],
                          ['maxTotalAmount', 'string (BigInt)', 'Cumulative ceiling including settled + reserved tasks'],
                          ['stepUpThresholdAmount', 'string | null', 'Requires wallet approval above this amount (returns 202)'],
                          ['velocityLimit', '{ maxTxCount, windowSec }', 'Sliding window rate cap blocking runaway retry loops'],
                          ['allowedOrigins', 'string[]', 'Strict destination HTTP origins permitted for proxy calls'],
                          ['requireCounterpartyVerification', 'boolean', 'Mandates live CIS-8004 seller check prior to payment'],
                          ['tripOnScopeViolation', 'boolean', 'Automatically trips guard on out-of-scope domain attempts'],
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

                <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC]">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <span className="mono text-xs text-white/60">Sample FusePolicy JSON</span>
                    <button
                      type="button"
                      onClick={() => copy('policyJson', policyExample)}
                      className="mono inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                    >
                      {copiedKey === 'policyJson' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#F3F1EC]">
                    {policyExample}
                  </pre>
                </div>
              </>
            )}

            {/* ========== PAGE 4: CIS-8004 FIREWALL ========== */}
            {activePage === 'firewall' && (
              <>
                <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    CORE SECURITY · COUNTERPARTY FIREWALL
                  </span>
                  <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                    CIS-8004 &amp; CIS-8 Counterparty Verification
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                    When a seller returns <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">HTTP 402 Payment Required</code> with <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">@x402/concordium</code> requirements, Fuse validates the payee against Concordium&apos;s CIS-8004 Registry (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">&lt;12802, 0&gt;</code>) before signing anything.
                  </p>

                  <div className="mt-6 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-5">
                    {[
                      ['01 · TOKEN', 'Extracts seller CIS-8004 token ID from response headers or quote'],
                      ['02 · VIEW', 'Calls get_agent_info on Concordium Testnet registry'],
                      ['03 · ACTIVE', 'Confirms seller agent is active and not suspended'],
                      ['04 · WALLET', 'Asserts quote.payTo strictly matches on-chain agent_wallet'],
                      ['05 · CARD HASH', 'Fetches agent_uri JSON and verifies SHA-256 matches hash'],
                    ].map(([st, desc]) => (
                      <div key={st} className="bg-[#FBF6ED] p-4">
                        <div className="mono text-[10px] font-bold text-[#3A4FD1]">{st}</div>
                        <p className="mt-1.5 text-xs leading-snug text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border border-[#DAD6CD] bg-white p-6">
                  <h2 className="font-display text-lg font-semibold">3xx Open-Redirect Guard</h2>
                  <p className="mt-2 text-sm text-[#54524E]">
                    All proxy fetches run with <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">redirect: &apos;manual&apos;</code>. If an allowlisted website responds with a 3xx redirect pointing to an untrusted origin, Fuse terminates the request immediately as <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">BLOCKED</code> (or trips on-chain when <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">tripOnScopeViolation</code> is enabled).
                  </p>
                </div>
              </>
            )}

            {/* ========== PAGE 5: TASK-SCOPED EXECUTION ========== */}
            {activePage === 'tasks' && (
              <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  CORE SECURITY · TASKS
                </span>
                <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                  Task-Scoped Execution &amp; Budget Locking
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                  Every call sent through <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">POST /api/proxy/task</code> tracks an explicit lifecycle so concurrent agent requests cannot race past total budget limits.
                </p>

                <div className="mt-6 overflow-x-auto border border-[#DAD6CD]">
                  <table className="w-full text-left text-xs">
                    <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#6B6F76]">
                      <tr>
                        <th className="px-4 py-2.5">Task Status</th>
                        <th className="px-4 py-2.5">When It Happens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DAD6CD]">
                      {[
                        ['EXECUTING', 'Task claimed and active state verified on Concordium <13230, 0>'],
                        ['SETTLED', 'Upstream returned free 200 OK or verified x402 payment settled cleanly'],
                        ['PENDING', 'Quote exceeded stepUpThresholdAmount (returns 202 with approvalId)'],
                        ['BLOCKED', 'Origin allowlist or 3xx redirect check denied the call safely'],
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
            )}

            {/* ========== PAGE 6: MCP WRAPPER BUILDER ========== */}
            {activePage === 'mcp' && (
              <>
                <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                  <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    DEVELOPER GUIDES · MCP WRAPPER
                  </span>
                  <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                    Wrap Claude, Cursor, or any MCP Server
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                    <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">npx fuse wrap</code> proxies stdio JSON-RPC traffic, exposes safety tools, and blocks upstream tool execution instantly if your guard is Tripped or Killed.
                  </p>

                  <div className="mt-6 grid grid-cols-1 gap-4 border border-[#DAD6CD] bg-[#FBF6ED] p-5 sm:grid-cols-3">
                    <div>
                      <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                        1. Pick Server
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

                    <label className="block">
                      <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                        2. Guard ID
                      </span>
                      <input
                        type="text"
                        value={customFuseId}
                        onChange={(e) => setCustomFuseId(e.target.value)}
                        placeholder="YOUR_GUARD_ID"
                        className="mono mt-2 w-full border border-[#DAD6CD] bg-white px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                      />
                    </label>

                    <label className="block">
                      <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                        3. API Key
                      </span>
                      <input
                        type="text"
                        value={customApiKey}
                        onChange={(e) => setCustomApiKey(e.target.value)}
                        placeholder="fuse_sk_YOUR_KEY"
                        className="mono mt-2 w-full border border-[#DAD6CD] bg-white px-3 py-2 text-xs outline-none focus:border-[#3A4FD1]"
                      />
                    </label>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC]">
                      <div className="flex items-center justify-between border-b border-white/10 pb-3">
                        <span className="mono flex items-center gap-2 text-xs text-white/60">
                          <Terminal className="h-3.5 w-3.5" />
                          Terminal Command
                        </span>
                        <button
                          type="button"
                          onClick={() => copy('wrapCmd', wrapCmd)}
                          className="mono rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                        >
                          {copiedKey === 'wrapCmd' ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#F3F1EC]">
                        {wrapCmd}
                      </pre>
                    </div>

                    <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC]">
                      <div className="flex items-center justify-between border-b border-white/10 pb-3">
                        <span className="mono text-xs text-white/60">
                          claude_desktop_config.json
                        </span>
                        <button
                          type="button"
                          onClick={() => copy('claudeCfg', claudeConfig)}
                          className="mono rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                        >
                          {copiedKey === 'claudeCfg' ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#F3F1EC]">
                        {claudeConfig}
                      </pre>
                    </div>
                  </div>
                </div>

                <div className="border border-[#DAD6CD] bg-white p-6">
                  <h2 className="font-display text-lg font-semibold">Built-In MCP Tools</h2>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      ['fuse_task', 'Execute a task-scoped paid or free HTTP action'],
                      ['fuse_fetch', 'Policy-enforced fetch with approvalId retry support'],
                      ['fuse_status', 'Check live remaining budget, velocity, and on-chain status'],
                      ['fuse_verify_counterparty', 'Verify a CIS-8004 seller identity prior to calling'],
                    ].map(([tool, desc]) => (
                      <div key={tool} className="border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                        <code className="mono text-xs font-bold text-[#3A4FD1]">{tool}</code>
                        <p className="mt-1 text-xs text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* ========== PAGE 7: SDK & CLI ========== */}
            {activePage === 'sdk' && (
              <>
                <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] sm:p-8">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <span className="mono text-xs text-white/60">
                      TypeScript SDK — FuseClient.executeTask &amp; createFuseFetch
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copy(
                          'sdkSnippet',
                          `import { FuseClient, createFuseFetch } from 'fuse';\n\nconst fuse = new FuseClient({\n  proxyUrl: 'https://app.fuse.rent',\n  fuseId: '${fuseIdVal}',\n  apiKey: '${apiKeyVal}',\n});\n\nconst res = await fuse.executeTask({\n  taskId: 'task_intel_001',\n  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',\n  method: 'GET',\n});\n\nconst guardedFetch = createFuseFetch(fuse);`,
                        )
                      }
                      className="mono rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                    >
                      {copiedKey === 'sdkSnippet' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mono mt-4 overflow-x-auto text-xs leading-relaxed text-[#F3F1EC]">{`import { FuseClient, createFuseFetch } from 'fuse';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: '${fuseIdVal}',
  apiKey: '${apiKeyVal}',
});

// Option A: Task-scoped atomic execution
const res = await fuse.executeTask({
  taskId: 'task_intel_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
  method: 'GET',
});

// Option B: Drop-in replacement for global fetch()
const guardedFetch = createFuseFetch(fuse);`}</pre>
                </div>

                <div className="border border-[#DAD6CD] bg-white p-6">
                  <h2 className="font-display text-lg font-semibold">CLI Reference</h2>
                  <div className="mt-4 space-y-2.5">
                    {[
                      ['npx fuse wrap -- <cmd>', 'Wrap any stdio MCP server with live circuit breaker enforcement'],
                      ['npx fuse status <fuseId>', 'Inspect remaining budget, velocity slots & contract status'],
                      ['npx fuse audit verify <bundle.json>', 'Verify SHA-256 hash chain + Ed25519 signatures offline'],
                    ].map(([cmd, desc]) => (
                      <div key={cmd} className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                        <code className="mono text-xs font-bold text-[#3A4FD1]">{cmd}</code>
                        <p className="mt-1 text-xs text-[#54524E]">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* ========== PAGE 8: REST API REFERENCE ========== */}
            {activePage === 'api' && (
              <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  DEVELOPER GUIDES · REST API
                </span>
                <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                  Interactive Proxy API Reference
                </h1>

                <div className="mt-5 flex flex-wrap gap-1.5">
                  {(Object.keys(API_ENDPOINTS) as ApiKey[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setApiTab(k)}
                      className={`mono rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                        apiTab === k
                          ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                          : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                      }`}
                    >
                      {API_ENDPOINTS[k].tab}
                    </button>
                  ))}
                </div>

                <div key={apiTab} className="animate-panel-enter mt-5 border border-[#1F1E1C] bg-[#FBF6ED] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="mono bg-[#3A4FD1] px-2.5 py-0.5 text-[10px] font-bold text-white">
                        {api.method}
                      </span>
                      <code className="mono text-sm font-semibold">{api.path}</code>
                    </div>
                    <span className="mono text-[11px] text-[#6B6F76]">Auth: {api.auth}</span>
                  </div>

                  <p className="mt-3 text-sm text-[#54524E]">{api.summary}</p>

                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                      <div className="mono mb-2 text-[10px] font-bold uppercase text-white/55">
                        Request Body
                      </div>
                      <pre className="mono overflow-x-auto text-xs text-[#F3F1EC]">{api.request}</pre>
                    </div>
                    <div className="bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                      <div className="mono mb-2 text-[10px] font-bold uppercase text-white/55">
                        Sample Response
                      </div>
                      <pre className="mono overflow-x-auto text-xs text-[#F3F1EC]">{api.response}</pre>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-[#DAD6CD] bg-white p-3.5">
                    <pre className="mono overflow-x-auto text-xs text-[#1F1E1C]">{api.curl}</pre>
                    <button
                      type="button"
                      onClick={() => copy('curl', api.curl)}
                      className="mono inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1F1E1C] px-3.5 py-1.5 text-[10px] font-bold text-white hover:bg-[#3A4FD1]"
                    >
                      {copiedKey === 'curl' ? 'Copied!' : 'Copy curl'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ========== PAGE 9: SMART CONTRACT ========== */}
            {activePage === 'contract' && (
              <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  ON-CHAIN &amp; AUDIT · CONCORDIUM RUST
                </span>
                <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                  Smart Contract &lt;13230, 0&gt;
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                  The <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">contracts/fuse-breaker</code> contract holds zero CCD funds. It acts purely as the authoritative state machine (<code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">Active | Tripped | Killed</code>) and immutable audit root anchor.
                </p>

                <div className="mt-6 overflow-x-auto border border-[#DAD6CD]">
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
                        ['kill_fuse', 'Owner only', 'Permanently sets Killed across proxy & wrapped MCP servers'],
                        ['reset_fuse', 'Owner only', 'Returns Tripped or Killed guard back to Active after review'],
                        ['anchor_audit_root', 'Proxy / Owner', 'Records 32-byte SHA-256 hash-chain head on Concordium'],
                        ['get_fuse_state', 'View (Public)', 'Returns live status, spend tally, trip reason & audit root'],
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
            )}

            {/* ========== PAGE 10: AUDIT TRAIL & LIVE PROOFS ========== */}
            {activePage === 'proofs' && (
              <div className="border border-[#DAD6CD] bg-white p-6 sm:p-8">
                <span className="mono inline-block bg-[#E4EBFE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  ON-CHAIN &amp; AUDIT · VERIFIED TESTNET PROOFS
                </span>
                <h1 className="font-display mt-4 text-3xl font-medium tracking-[-0.03em]">
                  EU AI Act Articles 12/14 &amp; Live Concordium Proofs
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-[#6B6F76]">
                  Every event links via <code className="mono bg-[#FBF6ED] px-1.5 py-0.5 text-xs text-[#1F1E1C]">previousEventHash -&gt; eventHash</code> with Ed25519 signatures for EU AI Act Art. 12 logging &amp; Art. 14 human oversight.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-2">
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
            )}

            {/* PREVIOUS / NEXT PAGE FOOTER BAR */}
            <div className="grid grid-cols-1 gap-3 border-t border-[#DAD6CD] pt-6 sm:grid-cols-2">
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
