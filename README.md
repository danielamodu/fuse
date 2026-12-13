<p align="center">
  <img src="./apps/console/public/logo.png" alt="Fuse logo" width="104" />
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

AI assistants now call paid APIs and external tools on your behalf. If you put a wallet key inside the AI, **one hidden prompt injection or retry loop can drain the account in seconds.**

**Fuse keeps wallet keys completely outside the AI** and uses **Concordium** as the neutral source of truth:
- Your AI only holds a scoped, per-client `fuse_sk_...` guard key — never your private keys.
- Every payment must pass your spending/speed rules and **Concordium's CIS-8004 seller check** before money moves.
- One click on **Emergency Stop** locks every connected AI tool globally on Concordium smart contract [`<13230, 0>`](https://ccdexplorer.io/testnet/contract/13230/0) with a signed, hash-chained audit trail.

---

## How Fuse Uses Concordium

| Concordium Primitive | Role in Fuse | Status |
|---|---|---|
| **Rust/Wasm Smart Contract (`<13230, 0>`)** | Zero-fund circuit breaker storing `Active / Tripped / Killed` state and SHA-256 audit roots on-chain | Live on Testnet |
| **CIS-8004 Agent Registry & MCP** | Verifies seller status, `payTo == agent_wallet`, badge validity, and Agent Card SHA-256 (`#1846`) before paying | Live on Testnet |
| **`@x402/concordium` Sponsored Tx** | Gasless CCD settlement (USDR PLT ready) so AI agents pay verified APIs without holding gas or keys | Live on Testnet |
| **Concordium Wallet & Verify & Access** | Owner-signed policies, per-client guard keys, kill/reset controls, and zero-PII human ZK commitment | Live (mainnet ZK verifier ready) |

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

# Wrap any existing stdio MCP server
npx fuse-agent install -- npx -y @modelcontextprotocol/server-filesystem .
```

### 2. Use in TypeScript / Node.js

```bash
npm install fuse-agent
```

```ts
import { FuseClient } from 'fuse-agent';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: process.env.FUSE_ID!,
  apiKey: process.env.FUSE_API_KEY!,
});

const res = await fuse.executeTask({
  taskId: 'task_research_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/JyP9UuXw1zJ82Dvvozd1f',
  method: 'GET',
});
```

---

## Live Concordium Testnet Proofs

Judges and auditors can verify live on-chain state, hash-chained logs, and CIS-8004 checks with **zero wallet required** at **[app.fuse.rent/verify](https://app.fuse.rent/verify)**.

| Proof | Reference | Link |
|---|---|---|
| **Breaker Contract (`fuse-breaker`)** | `<13230, 0>` | [View on ccdexplorer.io](https://ccdexplorer.io/testnet/contract/13230/0) |
| **Sponsored `@x402/concordium` Payment** | `714a5845...1cdb6` | [View Tx](https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6) |
| **Firewall Trip (`trip_fuse` + Root Anchor)** | `36854af5...4e576` | [View Tx](https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576) |
| **Emergency Stop (`kill_fuse`)** | `ce84dcce...8eedf` | [View Tx](https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf) |
| **Verified CIS-8004 Seller (`#1846`)** | `JyP9UuXw1zJ82Dvvozd1f` | [Live Registry Lookup](https://app.fuse.rent/api/registry/agents?tokenAddress=JyP9UuXw1zJ82Dvvozd1f) |

---

## Repository & Local Tests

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

---

## Mainnet Roadmap

1. **KMS / HSM Custody:** Upgrade per-guard AES-256-GCM vaults into hardware-backed KMS/HSM sub-accounts with user-funded CCD & USDR allowances.
2. **Contract Audit & Mainnet Deploy:** Third-party audit of `contracts/fuse-breaker` (~200 lines of `concordium-std` Rust) with multi-sig recovery controls.
3. **Production Identity & Teams:** Wire live mainnet Concordium Verify & Access attestation, org multi-approver workflows, and Article 12 compliance exports.

---

## License

MIT — see [LICENSE](./LICENSE).
