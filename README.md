<p align="center">
  <img src="./apps/console/public/logo.png" alt="Fuse logo" width="112" />
</p>

<h1 align="center">FUSE</h1>

---

<p align="center">
  <strong>Spending guardrails, verified seller checks, and an on-chain kill switch for AI agents on Concordium</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-20%2B-4c9f52?style=flat-square&logo=node.js&logoColor=white" alt="Node 20+" />
  <img src="https://img.shields.io/badge/tests-46%20passing-4c9f52?style=flat-square" alt="46 tests passing" />
  <img src="https://img.shields.io/badge/npm-fuse--agent%200.1.8-2451c7?style=flat-square&logo=npm&logoColor=white" alt="npm fuse-agent 0.1.8" />
  <img src="https://img.shields.io/badge/concordium-%3C13230%2C%200%3E-1e56d9?style=flat-square" alt="Concordium Contract 13230,0" />
  <img src="https://img.shields.io/badge/status-live%20at%20app.fuse.rent-e86c2c?style=flat-square" alt="Live at app.fuse.rent" />
</p>

---

## What is Fuse?

If you give an AI assistant your crypto wallet key so it can pay for APIs or tools, **one trick prompt or runaway loop can drain your account in seconds.**

**Fuse acts like a circuit breaker between your AI and your wallet.** Your AI never touches your private keys — it only holds a revocable `fuse_sk_...` guard key. Every payment is checked against your spending rules and verified on Concordium first, and if anything looks wrong, Fuse stops it automatically or lets you hit an **Emergency Stop** locked on-chain.

> **Live Links:** [Operator Console](https://app.fuse.rent) · [Zero-Wallet Public Verifier](https://app.fuse.rent/verify) · [Landing](https://fuse.rent) · [Docs](https://docs.fuse.rent) · [npm (`fuse-agent`)](https://www.npmjs.com/package/fuse-agent) · [Contract `<13230, 0>`](https://ccdexplorer.io/testnet/contract/13230/0)

---

## How It Works

1. **You set simple rules** in [app.fuse.rent](https://app.fuse.rent) — max per payment, total budget, speed limit, pause-for-approval limit, and guard lifetime (30 days by default).
2. **You link your AI in one command** (`npx fuse-agent`) — supports Antigravity, Claude Desktop, Claude Code, Cursor, Windsurf, OpenCode, and Zed without putting wallet keys in prompts or config files.
3. **Fuse checks every request before paying** — verifies the seller's on-chain identity on Concordium's **CIS-8004 Agent Registry**, checks your rules, and pays gaslessly via `@x402/concordium`.
4. **Automatic trip & 1-click Emergency Stop** — fake seller wallets trigger an immediate freeze, and flipping **Emergency Stop** locks the guard globally via Concordium smart contract `<13230, 0>`.

```mermaid
flowchart LR
  AI["Your AI Tool\n(holds fuse_sk_... key only)"] -->|"1. Tool / Pay Request"| Proxy["Fuse Guard Proxy\nBudget + Speed + Approval Rules"]
  Proxy -->|"2. Check Active / Killed"| Contract["Concordium Contract <13230, 0>\nfuse-breaker (zero funds held)"]
  Proxy -->|"3. Check Seller Identity"| Registry["CIS-8004 / CIS-8 Registry\nSeller Wallet + Card SHA-256"]
  Proxy -->|"4. Safe -> Pay Gaslessly\nUnsafe -> Trip Guard"| Seller["Verified Seller or Alert Trap"]
```

---

## Quick Start (30 Seconds)

### Option 1: Link Your AI Client Automatically

Run one command in your terminal and pick **Paste guard key** or **Connect in browser**:

```bash
npx fuse-agent
```

Fuse auto-detects installed AI apps on your machine (`Antigravity`, `Claude Desktop`, `Claude Code`, `Cursor`, `Windsurf`, `OpenCode`, `Zed`), writes the MCP config cleanly, and remembers linked clients in your console.

### Option 2: Protect Any Existing MCP Server

Wrap any stdio MCP server with live circuit-breaker and spend enforcement:

```bash
FUSE_PROXY_URL=https://app.fuse.rent \
FUSE_ID=YOUR_GUARD_ID \
FUSE_API_KEY=fuse_sk_YOUR_KEY \
npx fuse-agent wrap -- npx -y @modelcontextprotocol/server-filesystem .
```

### Option 3: Use in TypeScript / Node.js

```bash
npm install fuse-agent
```

```ts
import { FuseClient, createFuseFetch } from 'fuse-agent';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: process.env.FUSE_ID!,
  apiKey: process.env.FUSE_API_KEY!,
});

// Task-scoped execution with budget + on-chain kill protection
const result = await fuse.executeTask({
  taskId: 'task_research_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/JyP9UuXw1zJ82Dvvozd1f',
  method: 'GET',
});

// Or wrap standard fetch()
const guardedFetch = createFuseFetch(fuse);
```

---

## Built-In Safety Guarantees

| Protection | What It Prevents |
|---|---|
| **No Wallet Keys in AI** | AI only gets a `fuse_sk_...` API key — never wallet seeds or signing keys |
| **Spend & Speed Limits** | Hard per-payment caps, total budgets, rolling speed limits, and human pause approvals (`HTTP 202`) |
| **Scam Seller Firewall** | Blocks spoofed payment addresses and tampered `Agent Card` SHA-256 hashes via Concordium CIS-8004 (`<12802, 0>`) |
| **On-Chain Kill Switch** | One click freezes all linked AI sessions globally via `<13230, 0>` with signed, hash-chained audit logs (EU AI Act Art. 12 & 14) |

---

## What's In This Repo

| Folder | What It Does |
|---|---|
| [`contracts/fuse-breaker`](./contracts/fuse-breaker) | Rust/Wasm Concordium smart contract holding **zero funds** — stores `Active / Tripped / Killed` breaker state and audit roots |
| [`packages/fuse`](./packages/fuse) | Core engine, spend/velocity/step-up rules, CIS-8004 firewall, `@x402/concordium` sponsored settlement, `fuse-agent` CLI, MCP server/wrapper, and SDK |
| [`apps/console`](./apps/console) | Operator dashboard ([app.fuse.rent](https://app.fuse.rent)), zero-wallet public verifier ([/verify](https://app.fuse.rent/verify)), docs, live CIS-8004 seller, and prompt-injection trap |

---

## Live Concordium Testnet Proofs (`ccdexplorer.io`)

Every core claim can be checked directly on-chain or via the **[Zero-Wallet Public Verifier](https://app.fuse.rent/verify)**:

| Proof | Hash / Address | Explorer |
|---|---|---|
| **Breaker Contract (`fuse-breaker`)** | `<13230, 0>` (`ea425061...55aea`) | [View Contract](https://ccdexplorer.io/testnet/contract/13230/0) |
| **Sponsored `@x402/concordium` Payment** | `714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6` | [View Tx](https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6) |
| **Firewall Trap (`trip_fuse` + Root Anchor)** | `36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576` | [View Tx](https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576) |
| **Emergency Stop (`kill_fuse`)** | `ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf` | [View Tx](https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf) |
| **Live CIS-8004 Seller (`#1846`)** | `JyP9UuXw1zJ82Dvvozd1f` (`<12802, 0>`) | Registered on Testnet Agent Registry |

---

## Run & Test Locally

**Requirements:** Node.js `20+`, `pnpm`, and Rust (`cargo`) for contract tests.

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
cargo test --manifest-path contracts/fuse-breaker/Cargo.toml
```

Single-host Ubuntu 24.04 EC2 production setup (PostgreSQL + Next.js + Caddy HTTPS):

```bash
bash deploy/ec2-setup.sh
```

---

## Mainnet Roadmap

1. **KMS Custody Isolation:** Move per-guard AES-256-GCM keypairs into hardware-backed cloud KMS/HSM sub-accounts for user-funded CCD and USDR allowances.
2. **Contract Audit & Mainnet Rollout:** Security audit of `contracts/fuse-breaker` and deployment to Concordium Mainnet with multi-sig recovery controls.
3. **Native Ecosystem Plugins:** First-class `fuse-agent` integrations across AI IDEs and agent frameworks with instant Telegram/Webhook approvals and Article 12 compliance exports.
