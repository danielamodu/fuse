'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  OctagonAlert,
  Play,
  Search,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import { SiteFooter } from './SiteFooter';
import { SiteNav } from './SiteNav';

type SimKey = 'safe' | 'trap' | 'stepup' | 'kill';
type McpPresetKey = 'filesystem' | 'browser' | 'postgres' | 'custom';
type ApiKey = 'task' | 'fetch' | 'tasks' | 'kill' | 'audit';

const SIM_SCENARIOS: Record<
  SimKey,
  {
    label: string;
    http: string;
    outcome: string;
    taskStatus: string;
    tone: 'sage' | 'crimson' | 'amber';
    plainVerdict: string;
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
    plainVerdict:
      'Seller passes Concordium CIS-8004 identity & card SHA-256 verification and sits under your cap. Fuse signs from its isolated custody wallet with zero gas paid by the AI.',
    headers: [
      'X-Fuse-Outcome: SETTLED',
      'X-Fuse-Tx-Hash: 714a5845c894094dde8f...',
      'X-Fuse-Event-Hash: 8f3e19c4... (Art. 12 chained)',
    ],
    explorerLabel: 'See live Testnet payment tx ↗',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
  },
  trap: {
    label: 'Scam Trap',
    http: '403 FORBIDDEN',
    outcome: 'TRIPPED',
    taskStatus: 'TRIPPED',
    tone: 'crimson',
    plainVerdict:
      'A malicious webpage tricked the AI into sending CCD to an unverified address. Fuse blocks the request before signing, records 0.00 CCD lost, and trips the contract on Concordium.',
    headers: [
      'X-Fuse-Outcome: TRIPPED',
      'Reason-Code: COUNTERPARTY_UNVERIFIED',
      'On-Chain: trip_fuse() -> <13230, 0>',
    ],
    explorerLabel: 'See live Testnet trip_fuse tx ↗',
    explorerUrl:
      'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
  },
  stepup: {
    label: 'Ask Human First',
    http: '202 ACCEPTED',
    outcome: 'PENDING_HUMAN_APPROVAL',
    taskStatus: 'PENDING',
    tone: 'amber',
    plainVerdict:
      'The purchase price exceeds your auto-pay limit. Fuse holds the task in your Approvals inbox until you sign Approve (one-time) or Deny (permanently locks retries with 403).',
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
    plainVerdict:
      'You flipped the Kill Switch. Every in-flight task cancels immediately, wrapped MCP tools refuse calls, and the contract locks on Concordium until you reset it.',
    headers: [
      'X-Fuse-Outcome: KILLED',
      'Reason-Code: FUSE_TRIPPED_OR_KILLED',
      'On-Chain: kill_fuse() -> <13230, 0>',
    ],
    explorerLabel: 'See live Testnet kill_fuse tx ↗',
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
  task: {
    tab: 'POST /proxy/task',
    method: 'POST',
    path: '/api/proxy/task',
    auth: 'Bearer fuse_sk_...',
    summary:
      'Runs an agent task atomically under budget, CIS-8004 firewall, and kill-switch guarantees, tagging every receipt with taskId.',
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
      'Low-level HTTP proxy endpoint used by createFuseFetch(). Supports X-Fuse-Approval-Id retries after a 202 step-up pause.',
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
      'Lists every declared task and its current lifecycle status (PENDING, EXECUTING, SETTLED, BLOCKED, TRIPPED, or CANCELLED).',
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
  kill: {
    tab: 'POST /fuses/:id/kill',
    method: 'POST',
    path: '/api/fuses/:id/kill',
    auth: 'OperatorSignature (Human Wallet)',
    summary:
      'Writes kill_fuse() to Concordium contract <13230, 0>, cancels all pending/executing tasks, and freezes all wrapped MCP tools.',
    request: `{
  "envelope": {
    "action": "kill",
    "fuseId": "0x91ab...",
    "timestamp": "2026-12-06T01:40:00.000Z",
    "nonce": "a91f...",
    "operatorSignature": { "type": "concordium-account", "..." : "..." }
  }
}`,
    response: `{
  "status": "KILLED",
  "onChainStatus": "Killed",
  "onChainTxHash": "ce84dcce...eedf"
}`,
    curl: `# Signed directly by your wallet from app.fuse.rent/console`,
  },
  audit: {
    tab: 'GET /fuses/:id/audit',
    method: 'GET',
    path: '/api/fuses/:id/audit',
    auth: 'Bearer fuse_sk_...',
    summary:
      'Exports the complete SHA-256 hash-chained, Ed25519-signed EU AI Act Article 12 & 14 audit bundle.',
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

const NAV_SECTIONS = [
  { id: 'quickstart', title: 'Quickstart' },
  { id: 'how-it-works', title: 'How Fuse Works' },
  { id: 'mcp-wrapper', title: 'Wrap Any AI Tool' },
  { id: 'tasks-sdk', title: 'Tasks & Code SDK' },
  { id: 'api-cli', title: 'CLI & REST API' },
  { id: 'proofs', title: 'Concordium & Proofs' },
];

export function DocsPage() {
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [simKey, setSimKey] = useState<SimKey>('safe');
  const [mcpPreset, setMcpPreset] = useState<McpPresetKey>('filesystem');
  const [customFuseId, setCustomFuseId] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [apiTab, setApiTab] = useState<ApiKey>('task');

  async function copy(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey((c) => (c === id ? null : c)), 1600);
  }

  const filteredSections = NAV_SECTIONS.filter((s) =>
    s.title.toLowerCase().includes(search.trim().toLowerCase()),
  );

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

  const api = API_ENDPOINTS[apiTab];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F3F1EC] text-[#1F1E1C]">
      <SiteNav />

      {/* HERO BAND */}
      <section className="relative overflow-hidden border-b border-[#DAD6CD]">
        <div className="rail-frame blueprint-grid relative overflow-hidden px-5 py-16 sm:px-12 sm:py-24 lg:px-16">
          <img
            src="/art/hero-parthenon.webp"
            alt=""
            aria-hidden="true"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-20"
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#F3F1EC]/95 via-[#F3F1EC]/90 to-[#F3F1EC]/65"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-2xl">
            <span className="mono inline-block border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              DOCUMENTATION
            </span>
            <h1 className="font-display mt-5 text-3xl leading-[1.1] font-medium tracking-[-0.035em] sm:text-5xl">
              Learn Fuse{' '}
              <span className="inline-block bg-[#3A4FD1] px-3 py-0.5 text-white">
                in 2 minutes.
              </span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[#54524E] sm:text-lg">
              Plain-English setup for non-technical users, plus full interactive MCP, SDK, Task
              API, and Concordium smart contract references for builders.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#quickstart"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1F1E1C] px-6 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#3A4FD1]"
              >
                Start Quickstart
                <ChevronRight className="h-4 w-4" />
              </a>
              <Link
                href="/console"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-[#C9D6FE] bg-[#E4EBFE] px-6 text-sm font-medium text-[#1F1E1C] transition-colors hover:border-[#3A4FD1]"
              >
                Open Console
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* STICKY SIDEBAR + CONTENT BODY */}
      <div className="rail-frame border-b border-[#DAD6CD]">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Sidebar */}
          <aside className="border-b border-[#DAD6CD] bg-[#FBF6ED] p-6 lg:col-span-3 lg:border-r lg:border-b-0 lg:p-8">
            <div className="lg:sticky lg:top-20">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6F76]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter topics..."
                  className="mono w-full border border-[#DAD6CD] bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-[#3A4FD1]"
                />
              </div>

              <nav className="mt-6 space-y-1">
                {filteredSections.map((item, idx) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="flex items-center justify-between border border-transparent px-3 py-2 text-sm font-medium text-[#1F1E1C] transition-colors hover:border-[#DAD6CD] hover:bg-white hover:text-[#3A4FD1]"
                  >
                    <span>{item.title}</span>
                    <span className="mono text-[10px] text-[#6B6F76]">0{idx + 1}</span>
                  </a>
                ))}
              </nav>

              <div className="mt-8 border border-[#1F1E1C] bg-white p-4 shadow-[3px_3px_0px_#3A4FD1]">
                <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                  LIVE CONTRACT
                </div>
                <div className="font-display mt-1 text-base font-semibold">&lt;13230, 0&gt;</div>
                <a
                  href="https://ccdexplorer.io/testnet/contract/13230/0"
                  target="_blank"
                  rel="noreferrer"
                  className="mono mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F1E1C] hover:text-[#3A4FD1]"
                >
                  Inspect on Explorer <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="divide-y divide-[#DAD6CD] bg-white lg:col-span-9">
            {/* 01. QUICKSTART */}
            <section id="quickstart" className="scroll-mt-16 p-6 sm:p-12">
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                01 · QUICKSTART
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
                Protect any AI in 3 steps
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#54524E] sm:text-base">
                You never have to trust an AI prompt with your Concordium private key. Fuse holds
                signing authority in a separate proxy and checks every rule before money moves.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
                {[
                  [
                    'STEP 01',
                    'Create a Guard',
                    'Open the Console, drag sliders for max-per-payment & total budget, and get a scoped fuse_sk_... key.',
                  ],
                  [
                    'STEP 02',
                    'Wrap your AI tool',
                    'Run one npx fuse wrap command around Claude, Cursor, or any MCP tool server — zero code changes.',
                  ],
                  [
                    'STEP 03',
                    'Stay in control',
                    'Safe verified sellers get paid automatically; suspicious sellers freeze the agent. Kill Switch locks everything on-chain.',
                  ],
                ].map(([badge, title, body]) => (
                  <div key={badge} className="bg-[#FBF6ED] p-6">
                    <span className="mono text-[10px] font-bold text-[#3A4FD1]">{badge}</span>
                    <h3 className="font-display mt-2 text-lg font-medium">{title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#6B6F76] sm:text-sm">{body}</p>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border border-[#1F1E1C] bg-[#1F1E1C] px-5 py-4 text-[#F3F1EC]">
                <code className="mono text-xs sm:text-sm">npm install fuse</code>
                <button
                  type="button"
                  onClick={() => copy('install', 'npm install fuse')}
                  className="mono inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-[11px] font-semibold text-[#1F1E1C] hover:bg-[#E4EBFE]"
                >
                  {copiedKey === 'install' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#6E8A6A]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* 02. HOW IT WORKS + INTERACTIVE OUTCOME SIMULATOR */}
            <section id="how-it-works" className="scroll-mt-16 p-6 sm:p-12">
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                02 · INTERACTIVE WALKTHROUGH
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
                What happens on every request
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#54524E]">
                Click a scenario below to see how Fuse responds, what status your task gets, and what gets written on Concordium.
              </p>

              <div className="mt-7 flex flex-wrap gap-2">
                {(Object.keys(SIM_SCENARIOS) as SimKey[]).map((k) => {
                  const active = simKey === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setSimKey(k)}
                      className={`rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                          : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                      }`}
                    >
                      {SIM_SCENARIOS[k].label}
                    </button>
                  );
                })}
              </div>

              <div key={simKey} className="corner-ticks animate-panel-enter mt-6 border border-[#1F1E1C] bg-[#FBF6ED]">
                <div className="corner-ticks-bottom p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DAD6CD] pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`mono px-2.5 py-1 text-[10px] font-bold uppercase ${
                          sim.tone === 'sage'
                            ? 'bg-[#DEF2DB] text-[#2E402C]'
                            : sim.tone === 'amber'
                              ? 'bg-[#FFE7C7] text-[#6F4A03]'
                              : 'bg-[#FFE4E1] text-[#C23B3B]'
                        }`}
                      >
                        {sim.http} · {sim.outcome}
                      </span>
                      <span className="mono border border-[#DAD6CD] bg-white px-2.5 py-1 text-[10px] font-semibold">
                        Task: {sim.taskStatus}
                      </span>
                    </div>

                    {sim.explorerUrl && (
                      <a
                        href={sim.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mono text-xs font-semibold text-[#3A4FD1] hover:underline"
                      >
                        {sim.explorerLabel}
                      </a>
                    )}
                  </div>

                  <p className="mt-5 text-sm leading-relaxed text-[#1F1E1C] sm:text-base">
                    {sim.plainVerdict}
                  </p>

                  <div className="mono mt-5 space-y-1.5 border border-[#DAD6CD] bg-[#1F1E1C] p-4 text-xs text-[#E4EBFE]">
                    {sim.headers.map((h) => (
                      <div key={h}>{h}</div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 03. WRAP ANY AI TOOL (MCP CONFIG BUILDER) */}
            <section id="mcp-wrapper" className="scroll-mt-16 p-6 sm:p-12">
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#E2664B]">
                03 · INTERACTIVE MCP BUILDER
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
                Wrap Claude, Cursor, or any MCP server
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#54524E]">
                `fuse wrap` sits in the middle of stdio MCP traffic. It merges Fuse&apos;s built-in
                safety tools (`fuse_task`, `fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`)
                and freezes upstream tools instantly if you hit the Kill Switch.
              </p>

              <div className="mt-7 grid grid-cols-1 gap-4 border border-[#DAD6CD] bg-[#FBF6ED] p-5 sm:grid-cols-3">
                <div>
                  <span className="mono text-[10px] font-bold uppercase text-[#6B6F76]">
                    1. Pick an MCP server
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
                    2. Guard ID (optional)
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
                    3. API Key (optional)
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

              <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC]">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <span className="mono flex items-center gap-2 text-xs font-semibold text-white/80">
                      <Terminal className="h-3.5 w-3.5 text-[#C9D6FE]" />
                      Terminal Command
                    </span>
                    <button
                      type="button"
                      onClick={() => copy('wrapCmd', wrapCmd)}
                      className="mono inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                    >
                      {copiedKey === 'wrapCmd' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mono mt-4 overflow-x-auto text-xs leading-relaxed text-[#E4EBFE]">
                    {wrapCmd}
                  </pre>
                </div>

                <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC]">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <span className="mono text-xs font-semibold text-white/80">
                      claude_desktop_config.json
                    </span>
                    <button
                      type="button"
                      onClick={() => copy('claudeCfg', claudeConfig)}
                      className="mono inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#1F1E1C]"
                    >
                      {copiedKey === 'claudeCfg' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <pre className="mono mt-4 overflow-x-auto text-xs leading-relaxed text-[#DEF2DB]">
                    {claudeConfig}
                  </pre>
                </div>
              </div>
            </section>

            {/* 04. TASK-LEVEL ENFORCEMENT & CODE SDK */}
            <section id="tasks-sdk" className="scroll-mt-16 p-6 sm:p-12">
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                04 · TASKS &amp; SDK
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
                Task-scoped execution &amp; TypeScript SDK
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#54524E]">
                Every declared task gets an explicit lifecycle (`PENDING → EXECUTING → SETTLED |
                PENDING | BLOCKED | TRIPPED | CANCELLED`). If you flip the Kill Switch, all
                in-flight tasks cancel automatically and every receipt stays linked to its `taskId`.
              </p>

              <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-6 lg:col-span-5">
                  <div className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                    TASK LIFECYCLE
                  </div>
                  <ul className="mt-4 space-y-3 text-xs sm:text-sm">
                    {[
                      ['EXECUTING', 'Task starts & checks on-chain active state'],
                      ['SETTLED', 'Free call or verified x402 payment succeeded'],
                      ['PENDING', 'Paused above threshold waiting for Approve'],
                      ['BLOCKED', 'Scope or cross-origin redirect rejected'],
                      ['TRIPPED', 'Budget, velocity, or scam check tripped breaker'],
                      ['CANCELLED', 'Operator triggered on-chain kill_fuse'],
                    ].map(([st, desc]) => (
                      <li key={st} className="flex items-start gap-2.5">
                        <span className="mono w-24 shrink-0 font-bold text-[#1F1E1C]">{st}</span>
                        <span className="text-[#54524E]">{desc}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC] lg:col-span-7">
                  <div className="mono mb-3 border-b border-white/10 pb-2 text-xs text-white/75">
                    FuseClient.executeTask &amp; createFuseFetch
                  </div>
                  <pre className="mono overflow-x-auto text-xs leading-relaxed text-[#E4EBFE]">{`import { FuseClient } from 'fuse';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: '${fuseIdVal}',
  apiKey: '${apiKeyVal}',
});

const result = await fuse.executeTask({
  taskId: 'task_intel_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
  method: 'GET',
});`}</pre>
                </div>
              </div>
            </section>

            {/* 05. CLI & INTERACTIVE REST API EXPLORER */}
            <section id="api-cli" className="scroll-mt-16 p-6 sm:p-12">
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
                05 · CLI &amp; REST API EXPLORER
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
                Interactive API reference
              </h2>

              <div className="mt-6 flex flex-wrap gap-2">
                {(Object.keys(API_ENDPOINTS) as ApiKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setApiTab(k)}
                    className={`mono rounded-full border px-3.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      apiTab === k
                        ? 'border-[#1F1E1C] bg-[#1F1E1C] text-white'
                        : 'border-[#DAD6CD] bg-[#FBF6ED] text-[#1F1E1C] hover:border-[#3A4FD1]'
                    }`}
                  >
                    {API_ENDPOINTS[k].tab}
                  </button>
                ))}
              </div>

              <div key={apiTab} className="animate-panel-enter mt-6 border border-[#1F1E1C] bg-[#FBF6ED] p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] pb-4">
                  <div className="flex items-center gap-2.5">
                    <span className="mono bg-[#3A4FD1] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {api.method}
                    </span>
                    <code className="mono text-sm font-semibold">{api.path}</code>
                  </div>
                  <span className="mono text-[11px] text-[#6B6F76]">Auth: {api.auth}</span>
                </div>

                <p className="mt-4 text-sm text-[#54524E]">{api.summary}</p>

                <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                    <div className="mono mb-2 text-[10px] font-bold uppercase text-white/60">
                      Request Body
                    </div>
                    <pre className="mono overflow-x-auto text-xs text-[#E4EBFE]">{api.request}</pre>
                  </div>
                  <div className="bg-[#1F1E1C] p-4 text-[#F3F1EC]">
                    <div className="mono mb-2 text-[10px] font-bold uppercase text-white/60">
                      Sample Response
                    </div>
                    <pre className="mono overflow-x-auto text-xs text-[#DEF2DB]">{api.response}</pre>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-[#DAD6CD] bg-white p-4">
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
            </section>

            {/* 06. CONCORDIUM ARCHITECTURE & LIVE PROOFS */}
            <section id="proofs" className="scroll-mt-16 p-6 sm:p-12">
              <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#6E8A6A]">
                06 · CONCORDIUM PROOFS &amp; COMPLIANCE
              </span>
              <h2 className="font-display mt-3 text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
                Verified live on Concordium Testnet
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#54524E]">
                Built for the Concordium ecosystem: Rust smart contract circuit breaker, CIS-8004/CIS-8 counterparty verification across 1,722+ Testnet agents, gasless sponsored `@x402/concordium` payments, and EU AI Act Article 12/14 tamper-proof audit logs.
              </p>

              <div className="mt-7 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-2">
                {[
                  {
                    tag: 'SMART CONTRACT',
                    title: 'fuse-breaker <13230, 0>',
                    url: 'https://ccdexplorer.io/testnet/contract/13230/0',
                    desc: 'Holds zero funds. Stores Active/Tripped/Killed state & latest Article 12 audit root.',
                  },
                  {
                    tag: 'SPONSORED X402 PAYMENT',
                    title: 'Zero-gas agent settlement',
                    url: 'https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6',
                    desc: 'Live sponsored 0.01 CCD settlement where AI pays 0 gas.',
                  },
                  {
                    tag: 'CIRCUIT BREAKER TRIP',
                    title: 'On-chain trip_fuse + anchor',
                    url: 'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
                    desc: 'Counterparty violation automatically anchors hash root & trips on-chain.',
                  },
                  {
                    tag: 'EMERGENCY KILL SWITCH',
                    title: 'Owner kill_fuse lock',
                    url: 'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
                    desc: 'Cryptographic owner stop order verifiable publicly on ccdexplorer.io.',
                  },
                ].map((card) => (
                  <a
                    key={card.title}
                    href={card.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex flex-col justify-between bg-[#FBF6ED] p-6 transition-colors hover:bg-[#E4EBFE]/45"
                  >
                    <div>
                      <div className="mono flex items-center justify-between text-[10px] font-bold text-[#3A4FD1]">
                        <span>{card.tag}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </div>
                      <h3 className="font-display mt-2.5 text-lg font-semibold text-[#1F1E1C]">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#6B6F76]">{card.desc}</p>
                    </div>
                    <span className="mono mt-4 text-[11px] font-semibold text-[#1F1E1C] group-hover:text-[#3A4FD1]">
                      View on ccdexplorer.io ↗
                    </span>
                  </a>
                ))}
              </div>
            </section>
          </main>
        </div>
      </div>

      {/* BOTTOM CTA */}
      <section className="border-b border-[#DAD6CD] bg-[#F3F1EC] py-20 text-center">
        <div className="rail-frame border-0 px-5">
          <div className="mono inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-[#6B6F76]">
            <ShieldCheck className="h-4 w-4 text-[#3A4FD1]" />
            READY TO TRY IT
          </div>
          <h2 className="font-display mx-auto mt-4 max-w-lg text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
            Guard your first agent in 10 seconds.
          </h2>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/console"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1F1E1C] px-7 text-sm font-medium text-white transition-colors hover:bg-[#3A4FD1]"
            >
              <Play className="h-3.5 w-3.5" /> Open Console
            </Link>
            <Link
              href="/"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-[#DAD6CD] bg-white px-6 text-sm font-medium text-[#1F1E1C] hover:border-[#1F1E1C]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
