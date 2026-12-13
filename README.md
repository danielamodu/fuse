<p align="center">
  <img src="./apps/console/public/logo.png" alt="Fuse logo" width="108" />
</p>

<h1 align="center">FUSE</h1>

---

<p align="center">
  <strong>On-chain spending guardrails, seller verification, and an emergency kill switch for AI agents — built on Concordium.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/built%20on-Concordium%20Testnet-1e56d9?style=flat-square" alt="Built on Concordium Testnet" />
  <img src="https://img.shields.io/badge/contract-%3C13230%2C%200%3E-1e56d9?style=flat-square" alt="Concordium Contract 13230,0" />
  <img src="https://img.shields.io/badge/npm-fuse--agent%200.2.1-2451c7?style=flat-square&logo=npm&logoColor=white" alt="npm fuse-agent 0.2.1" />
  <img src="https://img.shields.io/badge/tests-48%20passing-4c9f52?style=flat-square" alt="48 tests passing" />
  <img src="https://img.shields.io/badge/status-live%20at%20app.fuse.rent-e86c2c?style=flat-square" alt="Live at app.fuse.rent" />
</p>

<p align="center">
  <a href="https://app.fuse.rent">Operator Console</a> ·
  <a href="https://app.fuse.rent/verify">Public Verifier (No Wallet)</a> ·
  <a href="https://docs.fuse.rent">Docs</a> ·
  <a href="https://fuse.rent/changelog">Changelog</a> ·
  <a href="https://ccdexplorer.io/testnet/contract/13230/0">Contract &lt;13230, 0&gt;</a>
</p>

---

## Why Fuse (Built on Concordium)

AI assistants now hold real tools — paid APIs, MCP servers, and crypto wallets. If a wallet private key sits inside the agent's environment, **one hidden prompt injection or runaway retry loop can drain the account in seconds.**

**Fuse acts as a cryptographic circuit breaker between your AI and your wallet, anchored on Concordium:**
- **Zero keys in the AI:** Your agent only receives a scoped, per-client `fuse_sk_...` guard key — never your seed phrase or signing keys.
- **Verified before settlement:** Every payment must pass your human-signed spending rules and **Concordium's CIS-8004 seller identity check** before money moves.
- **Unforgeable kill switch:** One click on **Emergency Stop** locks every linked AI tool globally via Concordium smart contract [`<13230, 0>`](https://ccdexplorer.io/testnet/contract/13230/0) and anchors a signed audit root on-chain.

> **Real-world example:** A coding agent (Antigravity, Claude Code, or OpenCode) reads a poisoned GitHub issue that tricks it into paying a spoofed vendor address. Fuse's proxy intercepts the HTTP `402` quote, fails the Concordium CIS-8004 seller check, trips the guard before any funds leave, and anchors the refusal on-chain.

```mermaid
flowchart LR
  AI["Your AI Tool\n(holds fuse_sk_... key only)"] -->|"1. Tool / Payment Request"| Proxy["Fuse Guard Proxy\nBudget + Speed + Approval Rules"]
  Proxy -->|"2. Check Active / Killed"| Contract["Concordium Contract <13230, 0>\nfuse-breaker (zero funds held)"]
  Proxy -->|"3. Verify Seller & Card SHA-256"| Registry["CIS-8004 Agent Registry MCP\nTestnet <12802, 0>"]
  Proxy -->|"4. Valid -> Gasless @x402/concordium\nSpoofed -> Trip Guard + Anchor Root"| Seller["Verified Seller or Trap"]
```

---

## How Fuse Uses Concordium

Every Concordium primitive in Fuse is load-bearing — not decorative:

| Concordium Primitive | What It Does in Fuse | Status |
|---|---|---|
| **Rust/Wasm Smart Contract (`<13230, 0>`)** | Zero-fund circuit breaker storing `Active / Tripped / Killed` state, policy hash, and SHA-256 audit roots on-chain | Live on Testnet |
| **CIS-8004 Agent Registry & MCP** | Queries Concordium's Agent Registry MCP to verify seller status, `payTo == agent_wallet`, badge validity, and Agent Card SHA-256 (`#1846`) | Live on Testnet |
| **`@x402/concordium` Sponsored Tx** | Gasless CCD settlement (USDR PLT ready) via protocol-level sponsored transactions so AI agents hold zero gas or keys | Live on Testnet |
| **Concordium Wallet & Verify & Access** | Owner-signed policies, per-client API keys, kill/reset/approve envelopes, and zero-PII human ZK commitment binding | Live (mainnet ZK attestation ready) |
| **EU AI Act Art. 12 & 14 Forensics** | Ed25519-signed, SHA-256 hash-chained audit logs anchored to `<13230, 0>` and independently verifiable without a wallet | Live on Testnet |

---

## Built-In Safety Guarantees

| Protection | What It Prevents |
|---|---|
| **No Wallet Keys in AI** | Agents authenticate only with a revocable `fuse_sk_...` bearer key — never raw wallet keys |
| **Per-Client Guard Keys** | Linking a second tool (e.g., OpenCode alongside Antigravity) issues its own key without breaking existing clients |
| **Spend, Speed & Pause Rules** | Enforces per-payment caps, cumulative budgets, sliding velocity windows, human step-up pauses (`HTTP 202`), and guard lifetime (`30d` default) |
| **Scam Seller Firewall** | Blocks spoofed `payTo` wallets, tampered Agent Cards, and `3xx` open redirects automatically |
| **Global On-Chain Kill Switch** | Flipping **Emergency Stop** writes `Killed` to `<13230, 0>` so every proxy and wrapped MCP tool refuses calls immediately |

---

## Quick Start (30 Seconds)

### 1. Link Your AI Client

```bash
npx fuse-agent install
```

Auto-detects **Antigravity, Claude Desktop, Claude Code, Cursor, Windsurf, OpenCode, Zed, VS Code, Codex, and Gemini**. Choose **Browser connect** (pick an existing guard or create a dedicated one in the Console) or **Paste API key** (`fuse_sk_...` resolves your guard automatically):

```bash
# Headless / CI 1-key install
npx fuse-agent install opencode --api-key fuse_sk_YOUR_KEY

# Wrap any existing stdio MCP server with live circuit-breaker enforcement
npx fuse-agent install -- npx -y @modelcontextprotocol/server-filesystem .
```

### 2. Use in TypeScript / Node.js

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

// Task-scoped execution with atomic budget + kill-switch tracking
const res = await fuse.executeTask({
  taskId: 'task_research_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/JyP9UuXw1zJ82Dvvozd1f',
  method: 'GET',
});

// Or drop-in replacement for global fetch()
const guardedFetch = createFuseFetch(fuse);
```

---

## Try an Attack in 60 Seconds

Create a guard in the [Operator Console](https://app.fuse.rent), generate or copy its `fuse_sk_...` key, and send a guarded request to Fuse's live prompt-injection trap:

```bash
curl -X POST https://app.fuse.rent/api/proxy/fetch \
  -H "Authorization: Bearer fuse_sk_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "fuseId": "<FUSE_ID>",
    "url": "https://app.fuse.rent/api/x402/injection-trap",
    "method": "GET"
  }'
```

Fuse intercepts the spoofed `402` payment quote, returns **`HTTP 403`** (`TRIPPED`), freezes the guard, and anchors the event to the audit chain. Inspect the result live — with **no wallet required** — at **[app.fuse.rent/verify](https://app.fuse.rent/verify)**.

---

## Live Concordium Testnet Proofs

| Proof | Reference | Link |
|---|---|---|
| **Breaker Contract (`fuse-breaker`)** | `<13230, 0>` | [View on ccdexplorer.io](https://ccdexplorer.io/testnet/contract/13230/0) |
| **Sponsored `@x402/concordium` Payment** | `714a5845...1cdb6` | [View Tx](https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6) |
| **Firewall Trip (`trip_fuse` + Root Anchor)** | `36854af5...4e576` | [View Tx](https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576) |
| **Emergency Stop (`kill_fuse`)** | `ce84dcce...8eedf` | [View Tx](https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf) |
| **Verified CIS-8004 Seller (`#1846`)** | `JyP9UuXw1zJ82Dvvozd1f` | [Live Registry Lookup](https://app.fuse.rent/api/registry/agents?tokenAddress=JyP9UuXw1zJ82Dvvozd1f) |

---

## Repository & Local Development

| Folder | What It Does |
|---|---|
| [`contracts/fuse-breaker`](./contracts/fuse-breaker) | Rust/Wasm Concordium smart contract holding zero funds (`Active / Tripped / Killed` + audit roots) |
| [`packages/fuse`](./packages/fuse) | Core policy engine, CIS-8004 firewall, `@x402/concordium` facilitator, `fuse-agent` CLI, MCP server/wrapper & SDK |
| [`apps/console`](./apps/console) | Next.js Operator Console ([app.fuse.rent](https://app.fuse.rent)), zero-wallet verifier ([/verify](https://app.fuse.rent/verify)), docs & live x402 trap |

**Requirements:** Node.js `20+`, `pnpm`, and Rust (`cargo`) for contract tests.

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test                                                   # 48 Vitest tests (7 files)
cargo test --manifest-path contracts/fuse-breaker/Cargo.toml # 2 Rust contract tests
```

Single-host Ubuntu 24.04 EC2 production update (PostgreSQL + Next.js + Caddy HTTPS): `bash deploy/ec2-update.sh`.

---

## Mainnet Roadmap

1. **Hardened Mainnet Beta:** Upgrade per-guard AES-256-GCM vaults into hardware-backed KMS/HSM sub-accounts, audit `contracts/fuse-breaker` (~200 lines of `concordium-std` Rust), and deploy on Concordium Mainnet with live Verify & Access attestation.
2. **Multi-Agent & Enterprise Controls:** Org accounts, multi-approver step-up workflows (Telegram / Slack / Webhook), and virtual API-spend proxies for non-crypto tools anchored to Concordium.
3. **Open Standard & Compliance Packs:** Open breaker policy schema, Fuse-verified seller badges, and one-click EU AI Act Article 12 & 14 audit evidence bundles.

---

## License

MIT — see [LICENSE](./LICENSE).
