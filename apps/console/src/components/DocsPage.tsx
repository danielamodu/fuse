'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-react';

type SimKey = 'safe' | 'trap' | 'stepup' | 'kill';
type McpPresetKey = 'filesystem' | 'browser' | 'postgres' | 'custom';
type ApiKey = 'create' | 'task' | 'fetch' | 'tasks' | 'approve' | 'kill' | 'audit';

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
    explorerLabel: 'Inspect live Testnet payment tx',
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
    explorerLabel: 'Inspect live Testnet trip_fuse tx',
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
    explorerLabel: 'Inspect live Testnet kill_fuse tx',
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
      'Creates a new Fuse guard, binds spend limits & CIS-8004 counterparty rules, registers the guard on Concordium <13230, 0>, and returns a one-time fuse_sk_... API key.',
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
  approve: {
    tab: 'POST /approvals/:id/approve',
    method: 'POST',
    path: '/api/fuses/:id/approvals/:approvalId/approve',
    auth: 'OperatorSignature (Human Wallet)',
    summary:
      'Grants a single-use human signature for a paused 202 PENDING_HUMAN_APPROVAL request, allowing the client to retry once with approvalId.',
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
    curl: `# Signed directly by your wallet from app.fuse.rent/console (Approvals tab)`,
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
    "operatorSignature": { "type": "concordium-account", "...": "..." }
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

const NAV_GROUPS = [
  {
    group: 'GETTING STARTED',
    items: [
      { id: 'overview', title: 'Overview & Architecture' },
      { id: 'quickstart', title: 'Quickstart (3 Steps)' },
      { id: 'simulator', title: 'Request Simulator' },
    ],
  },
  {
    group: 'CORE SECURITY',
    items: [
      { id: 'policy', title: 'Policy & Spend Caps' },
      { id: 'firewall', title: 'CIS-8004 & CIS-8 Firewall' },
      { id: 'tasks', title: 'Task-Scoped Execution' },
    ],
  },
  {
    group: 'DEVELOPER GUIDES',
    items: [
      { id: 'mcp', title: 'MCP Wrapper Builder' },
      { id: 'sdk', title: 'TypeScript SDK & CLI' },
      { id: 'api', title: 'REST API Explorer' },
    ],
  },
  {
    group: 'ON-CHAIN & AUDIT',
    items: [
      { id: 'contract', title: 'Smart Contract <13230, 0>' },
      { id: 'proofs', title: 'Audit Chain & Live Proofs' },
    ],
  },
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

  const query = search.trim().toLowerCase();
  const filteredGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) => i.title.toLowerCase().includes(query) || g.group.toLowerCase().includes(query),
    ),
  })).filter((g) => g.items.length > 0);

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
    <div className="min-h-screen bg-[#F3F1EC] text-[#1F1E1C]">
      {/* STANDALONE DOCS TOP BAR */}
      <header className="sticky top-0 z-40 h-14 border-b border-[#DAD6CD] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <a href="#overview" className="flex items-center gap-2.5">
              <img src="/logo.png" alt="Fuse" className="h-7 w-7 object-cover" />
              <span className="font-display text-base font-semibold tracking-[-0.02em]">Fuse</span>
            </a>
            <span className="mono bg-[#E4EBFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
              DOCS
            </span>
            <span className="mono hidden border border-[#DAD6CD] bg-[#FBF6ED] px-2.5 py-0.5 text-[10px] font-semibold text-[#54524E] sm:inline-block">
              TESTNET &lt;13230, 0&gt;
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6F76]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search docs sections..."
                className="mono h-8 w-56 border border-[#DAD6CD] bg-[#FBF6ED] pr-3 pl-8 text-xs outline-none focus:border-[#3A4FD1]"
              />
            </div>
            <Link
              href="https://fuse.rent"
              className="mono hidden text-xs font-medium text-[#54524E] transition-colors hover:text-[#3A4FD1] sm:inline-block"
            >
              Main Site
            </Link>
            <a
              href="https://ccdexplorer.io/testnet/contract/13230/0"
              target="_blank"
              rel="noreferrer"
              className="mono hidden items-center gap-1 border border-[#DAD6CD] bg-[#FBF6ED] px-3 py-1.5 text-[11px] font-semibold text-[#1F1E1C] transition-colors hover:border-[#3A4FD1] hover:text-[#3A4FD1] sm:inline-flex"
            >
              Explorer <ExternalLink className="h-3 w-3" />
            </a>
            <Link
              href="/console"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#3A4FD1] px-4 text-xs font-medium text-white transition-colors hover:bg-[#3245AC]"
            >
              Open Console
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* STANDALONE TWO-COLUMN WORKSPACE */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col lg:flex-row">
        {/* LEFT STICKY SIDEBAR */}
        <aside className="border-b border-[#DAD6CD] bg-[#FBF6ED] lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 xl:w-72">
          <div className="p-4 lg:p-5">
            <div className="relative md:hidden">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6F76]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search docs sections..."
                className="mono w-full border border-[#DAD6CD] bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-[#3A4FD1]"
              />
            </div>

            <nav className="mt-4 space-y-5 lg:mt-0">
              {filteredGroups.map((group) => (
                <div key={group.group}>
                  <div className="mono px-2.5 text-[10px] font-bold uppercase tracking-widest text-[#6B6F76]">
                    {group.group}
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    {group.items.map((item) => (
                      <a
                        key={item.id}
                        href={`#${item.id}`}
                        className="flex items-center justify-between border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#1F1E1C] transition-colors hover:border-[#DAD6CD] hover:bg-white hover:text-[#3A4FD1]"
                      >
                        <span>{item.title}</span>
                        <ChevronRight className="h-3 w-3 text-[#6B6F76]" />
                      </a>
                    ))}
                  </div>
                </div>
              ))}
            </nav>

            <div className="mt-6 hidden border border-[#1F1E1C] bg-white p-4 shadow-[3px_3px_0px_#3A4FD1] lg:block">
              <div className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                ON-CHAIN CIRCUIT BREAKER
              </div>
              <div className="font-display mt-1 text-base font-semibold">&lt;13230, 0&gt;</div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#6B6F76]">
                Zero wallet funds in contract. Tracks Active/Tripped/Killed state + Article 12 roots.
              </p>
              <a
                href="https://ccdexplorer.io/testnet/contract/13230/0"
                target="_blank"
                rel="noreferrer"
                className="mono mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F1E1C] hover:text-[#3A4FD1]"
              >
                Inspect on ccdexplorer <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </aside>

        {/* RIGHT IN-DEPTH CONTENT CANVAS */}
        <main className="min-w-0 flex-1 divide-y divide-[#DAD6CD] bg-white">
          {/* 01. OVERVIEW & ARCHITECTURE */}
          <section id="overview" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <div className="blueprint-grid border border-[#1F1E1C] bg-[#F3F1EC] p-6 sm:p-8">
              <span className="mono inline-block border border-[#DAD6CD] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                01 · ARCHITECTURE &amp; SECURITY MODEL
              </span>
              <h1 className="font-display mt-4 text-3xl leading-[1.1] font-medium tracking-[-0.035em] sm:text-5xl">
                Cryptographic circuit breakers for autonomous AI agents.
              </h1>
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#54524E] sm:text-base">
                Fuse isolates private keys away from prompts and LLMs. Your agent only holds a scoped
                Bearer key (<code className="mono bg-white px-1.5 py-0.5 text-xs">fuse_sk_...</code>). Every payment, MCP tool call, or API fetch passes
                through a deterministic 5-stage proxy verified against Concordium smart contract
                <code className="mono bg-white px-1.5 py-0.5 text-xs">&lt;13230, 0&gt;</code> and CIS-8004 counterparty identity records before any funds move.
              </p>

              {/* 5-Stage Pipeline */}
              <div className="mt-7 grid grid-cols-1 gap-px border border-[#1F1E1C] bg-[#DAD6CD] sm:grid-cols-5">
                {[
                  ['01 · AGENT', 'Sends HTTP or MCP request with fuse_sk_ key'],
                  ['02 · ON-CHAIN', 'Verifies contract <13230, 0> is ACTIVE (not Tripped/Killed)'],
                  ['03 · LIMITS', 'Checks max/tx, remaining budget, velocity & step-up'],
                  ['04 · FIREWALL', 'Probes seller x402 quote & CIS-8004 identity hash'],
                  ['05 · SETTLE', 'Custody wallet sponsors tx + chains Art. 12 receipt'],
                ].map(([stage, desc]) => (
                  <div key={stage} className="bg-white p-4">
                    <div className="mono text-[10px] font-bold text-[#3A4FD1]">{stage}</div>
                    <p className="mt-1.5 text-xs leading-snug text-[#54524E]">{desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Threat Model Matrix */}
            <div className="mt-8">
              <h2 className="font-display text-xl font-medium tracking-[-0.02em]">
                Threat Model &amp; Automatic Defenses
              </h2>
              <div className="mt-4 overflow-x-auto border border-[#DAD6CD]">
                <table className="w-full text-left text-xs">
                  <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#54524E]">
                    <tr>
                      <th className="px-4 py-3">Attack Vector</th>
                      <th className="px-4 py-3">How It Happens</th>
                      <th className="px-4 py-3">Fuse Enforcement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DAD6CD]">
                    {[
                      [
                        'Prompt Injection Drain',
                        'Malicious site injects a hidden instruction to pay an attacker address.',
                        'Fails CIS-8004 identity/card check -> trips fuse on-chain with 0 CCD lost.',
                      ],
                      [
                        'Runaway Spending Loop',
                        'Agent retries a paid tool repeatedly inside a reasoning error.',
                        'Velocity window (maxTxCount / windowSec) + cumulative budget cap block & trip.',
                      ],
                      [
                        'Key Extraction / Exfil',
                        'User or attacker asks agent to print environment secrets.',
                        'Agent never holds wallet mnemonic or private key; only scoped proxy API key.',
                      ],
                      [
                        '3xx Open Redirect Spoof',
                        'Allowlisted host redirects x402 payment hop to an untrusted origin.',
                        'manual redirect policy inspects Location origin before forwarding and blocks/trips.',
                      ],
                      [
                        'Out-of-Policy Overpayment',
                        'API dynamically raises price above comfortable autonomous range.',
                        'Pauses with 202 PENDING_HUMAN_APPROVAL requiring wallet-signed approval.',
                      ],
                    ].map(([vec, how, enf]) => (
                      <tr key={vec} className="bg-white">
                        <td className="px-4 py-3 font-semibold text-[#1F1E1C]">{vec}</td>
                        <td className="px-4 py-3 text-[#54524E]">{how}</td>
                        <td className="mono px-4 py-3 text-[11px] text-[#3A4FD1]">{enf}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* 02. QUICKSTART */}
          <section id="quickstart" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              02 · QUICKSTART
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Protect any agent in under 2 minutes
            </h2>

            <div className="mt-6 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-3">
              {[
                [
                  'STEP 01',
                  'Create a Guard',
                  'Open the Console, set per-tx cap, total budget & approval threshold, and copy your one-time fuse_sk_... key.',
                ],
                [
                  'STEP 02',
                  'Wrap MCP or Wrap Fetch',
                  'Wrap Claude/Cursor tools via npx fuse wrap -- ..., or route HTTP calls through fuse.executeTask().',
                ],
                [
                  'STEP 03',
                  'Monitor & Kill Switch',
                  'Approve oversized requests in Approvals, verify hashes on-chain, or freeze all execution instantly with Emergency Stop.',
                ],
              ].map(([badge, title, body]) => (
                <div key={badge} className="bg-[#FBF6ED] p-5">
                  <span className="mono text-[10px] font-bold text-[#3A4FD1]">{badge}</span>
                  <h3 className="font-display mt-1.5 text-base font-semibold">{title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#6B6F76]">{body}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border border-[#1F1E1C] bg-[#1F1E1C] px-5 py-3.5 text-[#F3F1EC]">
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

            <div className="mt-6 overflow-x-auto border border-[#DAD6CD]">
              <table className="w-full text-left text-xs">
                <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#54524E]">
                  <tr>
                    <th className="px-4 py-2.5">Env Variable</th>
                    <th className="px-4 py-2.5">Example Value</th>
                    <th className="px-4 py-2.5">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DAD6CD]">
                  {[
                    ['FUSE_PROXY_URL', 'https://app.fuse.rent', 'Policy proxy & custody signer endpoint'],
                    ['FUSE_ID', '0x91ab...', 'On-chain Fuse identifier bound to agent token'],
                    ['FUSE_API_KEY', 'fuse_sk_...', 'Scoped secret held by AI — zero wallet custody rights'],
                  ].map(([k, v, r]) => (
                    <tr key={k}>
                      <td className="mono px-4 py-2.5 font-bold text-[#1F1E1C]">{k}</td>
                      <td className="mono px-4 py-2.5 text-[#3A4FD1]">{v}</td>
                      <td className="px-4 py-2.5 text-[#54524E]">{r}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 03. INTERACTIVE REQUEST SIMULATOR */}
          <section id="simulator" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              03 · INTERACTIVE REQUEST SIMULATOR
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Trace every possible Fuse response
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#54524E]">
              Select a scenario to inspect the exact HTTP code, task state transition, response headers, and Concordium settlement proof.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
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

            <div key={simKey} className="corner-ticks animate-panel-enter mt-5 border border-[#1F1E1C] bg-[#FBF6ED]">
              <div className="corner-ticks-bottom p-6">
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
                      className="mono inline-flex items-center gap-1.5 text-xs font-semibold text-[#3A4FD1] hover:underline"
                    >
                      {sim.explorerLabel}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                <p className="mt-4 text-sm leading-relaxed text-[#1F1E1C]">{sim.plainVerdict}</p>

                <div className="mono mt-4 space-y-1.5 border border-[#DAD6CD] bg-[#1F1E1C] p-4 text-xs text-[#E4EBFE]">
                  {sim.headers.map((h) => (
                    <div key={h}>{h}</div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 04. POLICY & SPEND CAPS */}
          <section id="policy" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              04 · POLICY ENGINE &amp; SPEND CAPS
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Deterministic rules stored in micro-units
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#54524E]">
              All CCD amounts are evaluated with exact integer arithmetic (`1 CCD = 1,000,000 microCCD`) to eliminate floating-point drift.
            </p>

            <div className="mt-6 overflow-x-auto border border-[#DAD6CD]">
              <table className="w-full text-left text-xs">
                <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#54524E]">
                  <tr>
                    <th className="px-4 py-2.5">Field</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Enforcement Rule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DAD6CD]">
                  {[
                    ['maxPerTxAmount', 'string (BigInt)', 'Max single payment allowed. Larger quotes fail immediately with CAP_EXCEEDED and trip the guard.'],
                    ['maxTotalAmount', 'string (BigInt)', 'Cumulative ceiling across all settled payments plus in-flight reservations.'],
                    ['stepUpThresholdAmount', 'string | null', 'Amount above which requests pause with 202 PENDING_HUMAN_APPROVAL instead of auto-settling.'],
                    ['velocityLimit', '{ maxTxCount, windowSec }', 'Sliding window tx-rate guard that trips runaway retry loops automatically.'],
                    ['allowedOrigins', 'string[]', 'Explicit HTTP origin allowlist; unknown hosts are denied cleanly or trip if tripOnScopeViolation is true.'],
                    ['requireCounterpartyVerification', 'boolean', 'Enforces on-chain CIS-8004 agent status + wallet match + agentUri SHA-256 card hash.'],
                  ].map(([f, t, desc]) => (
                    <tr key={f}>
                      <td className="mono px-4 py-2.5 font-bold text-[#1F1E1C]">{f}</td>
                      <td className="mono px-4 py-2.5 text-[#3A4FD1]">{t}</td>
                      <td className="px-4 py-2.5 text-[#54524E]">{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 05. CIS-8004 & CIS-8 COUNTERPARTY FIREWALL */}
          <section id="firewall" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#E2664B]">
              05 · CIS-8004 COUNTERPARTY FIREWALL
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Cryptographic seller verification before signing
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#54524E]">
              When an upstream endpoint returns `HTTP 402 Payment Required` with `@x402/concordium` payment requirements, Fuse never blindly pays the quoted `payTo` address. It runs 5 strict checks against Concordium&apos;s on-chain CIS-8004 Agent Registry (`&lt;12802, 0&gt;`):
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                ['1. Identity Header', 'Reads verified agent token address from seller response or policy'],
                ['2. Registry Query', 'Invokes get_agent_info view on Concordium CIS-8004 contract'],
                ['3. Active Status', 'Confirms seller agent token is currently active and not revoked'],
                ['4. PayTo Binding', 'Verifies quote.payTo strictly matches on-chain agent_wallet'],
                ['5. Card Hash Match', 'Fetches agent_uri JSON & asserts SHA-256 equals on-chain hash'],
              ].map(([t, d]) => (
                <div key={t} className="border border-[#DAD6CD] bg-[#FBF6ED] p-4">
                  <div className="mono text-[10px] font-bold text-[#3A4FD1]">{t}</div>
                  <p className="mt-1.5 text-xs leading-snug text-[#54524E]">{d}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 06. TASK-SCOPED EXECUTION */}
          <section id="tasks" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              06 · TASK-SCOPED EXECUTION
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Atomic budget reservation &amp; terminal states
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#54524E]">
              Using `POST /api/proxy/task` binds every execution step to an explicit `taskId`. Budget reservations prevent concurrent agent calls from overshooting `maxTotalAmount`, free 200 OK calls resolve cleanly to `SETTLED`, 3xx redirects are blocked, denied `approvalId` tokens lock retries with `403`, and an operator `kill_fuse` transitions every `PENDING` or `EXECUTING` task to `CANCELLED`.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                ['EXECUTING', 'Active + on-chain check running'],
                ['SETTLED', 'Free call or verified x402 paid'],
                ['PENDING', 'Paused for 202 human approval'],
                ['BLOCKED', 'Origin or redirect policy denial'],
                ['TRIPPED', 'Budget, velocity, or scam tripped'],
                ['CANCELLED', 'Cancelled via owner kill_fuse'],
              ].map(([st, d]) => (
                <div key={st} className="border border-[#DAD6CD] bg-[#FBF6ED] p-3.5">
                  <div className="mono text-[11px] font-bold text-[#1F1E1C]">{st}</div>
                  <p className="mt-1 text-[11px] leading-snug text-[#54524E]">{d}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 07. INTERACTIVE MCP WRAPPER BUILDER */}
          <section id="mcp" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#E2664B]">
              07 · INTERACTIVE MCP BUILDER
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Wrap Claude, Cursor, or any stdio MCP server
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#54524E]">
              `npx fuse wrap` proxies stdio MCP JSON-RPC traffic, injects Fuse&apos;s safety tools (`fuse_task`, `fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`), and blocks upstream tool calls if the guard is Tripped or Killed.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 border border-[#DAD6CD] bg-[#FBF6ED] p-5 sm:grid-cols-3">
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

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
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
                <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#E4EBFE]">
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
                <pre className="mono mt-3 overflow-x-auto text-xs leading-relaxed text-[#DEF2DB]">
                  {claudeConfig}
                </pre>
              </div>
            </div>
          </section>

          {/* 08. TYPESCRIPT SDK & CLI */}
          <section id="sdk" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              08 · TYPESCRIPT SDK &amp; CLI
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              FuseClient, createFuseFetch &amp; CLI commands
            </h2>

            <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="border border-[#1F1E1C] bg-[#1F1E1C] p-5 text-[#F3F1EC] lg:col-span-7">
                <div className="mono mb-3 border-b border-white/10 pb-2 text-xs text-white/75">
                  FuseClient.executeTask &amp; createFuseFetch
                </div>
                <pre className="mono overflow-x-auto text-xs leading-relaxed text-[#E4EBFE]">{`import { FuseClient, createFuseFetch } from 'fuse';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: '${fuseIdVal}',
  apiKey: '${apiKeyVal}',
});

// Option A: Task-scoped execution with lifecycle tracking
const res = await fuse.executeTask({
  taskId: 'task_intel_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
  method: 'GET',
});

// Option B: Drop-in replacement for global fetch()
const guardedFetch = createFuseFetch(fuse);`}</pre>
              </div>

              <div className="border border-[#DAD6CD] bg-[#FBF6ED] p-5 lg:col-span-5">
                <div className="mono text-[10px] font-bold uppercase tracking-widest text-[#3A4FD1]">
                  CLI REFERENCE
                </div>
                <div className="mt-4 space-y-3 text-xs">
                  {[
                    ['npx fuse wrap -- <cmd>', 'Interpose stdio MCP server & enforce active breaker state'],
                    ['npx fuse status <fuseId>', 'Print remaining budget, tx count & on-chain state'],
                    ['npx fuse audit verify <file.json>', 'Verify SHA-256 hash chain + Ed25519 signatures offline'],
                  ].map(([cmd, desc]) => (
                    <div key={cmd} className="border border-[#DAD6CD] bg-white p-3">
                      <code className="mono text-[11px] font-bold text-[#1F1E1C]">{cmd}</code>
                      <p className="mt-1 text-[#54524E]">{desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 09. REST API EXPLORER */}
          <section id="api" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              09 · INTERACTIVE REST API EXPLORER
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Full Proxy API specification
            </h2>

            <div className="mt-5 flex flex-wrap gap-2">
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

            <div key={apiTab} className="animate-panel-enter mt-5 border border-[#1F1E1C] bg-[#FBF6ED] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DAD6CD] pb-4">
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

          {/* 10. SMART CONTRACT <13230, 0> */}
          <section id="contract" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#3A4FD1]">
              10 · CONCORDIUM RUST SMART CONTRACT &lt;13230, 0&gt;
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Non-custodial on-chain circuit breaker state machine
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#54524E]">
              `contracts/fuse-breaker` is intentionally zero-fund: it holds no user CCD, only cryptographic guard metadata, `Active | Tripped | Killed` status, cumulative spend anchors, and EU AI Act Article 12 SHA-256 hash roots.
            </p>

            <div className="mt-6 overflow-x-auto border border-[#DAD6CD]">
              <table className="w-full text-left text-xs">
                <thead className="mono border-b border-[#DAD6CD] bg-[#FBF6ED] text-[10px] font-bold uppercase tracking-wider text-[#54524E]">
                  <tr>
                    <th className="px-4 py-2.5">Entrypoint</th>
                    <th className="px-4 py-2.5">Caller</th>
                    <th className="px-4 py-2.5">State Effect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DAD6CD]">
                  {[
                    ['register_fuse', 'Owner', 'Creates guard entry, sets Active state & binds CIS-8004 agent token'],
                    ['trip_fuse', 'Proxy / Owner', 'Transitions Active -> Tripped with reason code & anchors audit root'],
                    ['kill_fuse', 'Owner only', 'Permanently locks guard to Killed state across all agents & MCP tools'],
                    ['reset_fuse', 'Owner only', 'Returns Tripped or Killed guard back to Active after review'],
                    ['anchor_audit_root', 'Proxy / Owner', 'Writes latest 32-byte SHA-256 hash-chain root on Concordium'],
                    ['get_fuse_state', 'View (Public)', 'Returns current status, spend total, trip code & latest audit root'],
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
          </section>

          {/* 11. AUDIT TRAIL, EU AI ACT & LIVE TESTNET PROOFS */}
          <section id="proofs" className="scroll-mt-14 p-6 sm:p-10 lg:p-12">
            <span className="mono text-[11px] font-semibold uppercase tracking-widest text-[#6E8A6A]">
              11 · AUDIT CHAIN, EU AI ACT &amp; LIVE PROOFS
            </span>
            <h2 className="font-display mt-2 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">
              Verified live on Concordium Testnet
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#54524E]">
              Every guard event (`FUSE_CREATED`, `PAYMENT_SETTLED`, `COUNTERPARTY_VIOLATION`, `HUMAN_APPROVAL`, `FUSE_KILLED`) links via `previousEventHash -&gt; eventHash` and carries an Ed25519 proxy signature for EU AI Act Articles 12 (record-keeping) and 14 (human oversight).
            </p>

            <div className="mt-6 grid grid-cols-1 gap-px border border-[#DAD6CD] bg-[#DAD6CD] sm:grid-cols-2">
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
                  className="group flex flex-col justify-between bg-[#FBF6ED] p-6 transition-colors hover:bg-[#E4EBFE]/60"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="mono text-[10px] font-bold uppercase tracking-wider text-[#3A4FD1]">
                        {card.tag}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-[#6B6F76] group-hover:text-[#3A4FD1]" />
                    </div>
                    <h3 className="font-display mt-2 text-lg font-medium text-[#1F1E1C]">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#54524E]">{card.desc}</p>
                  </div>
                  <div className="mono mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1E1C] group-hover:text-[#3A4FD1]">
                    View on ccdexplorer.io
                    <ExternalLink className="h-3.5 w-3.5" />
                  </div>
                </a>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border border-[#1F1E1C] bg-[#1F1E1C] p-6 text-[#F3F1EC]">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-6 w-6 text-[#DEF2DB]" />
                <div>
                  <div className="font-display text-lg font-medium">Ready to protect your agent?</div>
                  <p className="text-xs text-white/70">
                    Create your first guard in the Console or run Sandbox Mode immediately.
                  </p>
                </div>
              </div>
              <Link
                href="/console"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#3A4FD1] px-6 text-xs font-semibold text-white transition-colors hover:bg-white hover:text-[#1F1E1C]"
              >
                Open Console
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>

          {/* MINIMAL DOCS FOOTER */}
          <footer className="flex flex-wrap items-center justify-between gap-3 bg-[#FBF6ED] px-6 py-4 text-xs text-[#6B6F76] sm:px-10 lg:px-12">
            <span className="mono">Fuse Docs · Concordium Testnet &lt;13230, 0&gt;</span>
            <div className="mono flex items-center gap-4">
              <Link href="https://fuse.rent" className="hover:text-[#3A4FD1]">
                fuse.rent
              </Link>
              <Link href="/console" className="hover:text-[#3A4FD1]">
                app.fuse.rent
              </Link>
              <a
                href="https://ccdexplorer.io/testnet/contract/13230/0"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-[#3A4FD1]"
              >
                ccdexplorer <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
