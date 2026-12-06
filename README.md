# Fuse

**Cryptographic circuit breakers, spend-policy proxy, CIS-8004 counterparty firewall, and sponsored `@x402/concordium` settlement for autonomous AI agents.**

- **Landing:** [fuse.rent](https://fuse.rent)
- **Operator Console:** [app.fuse.rent](https://app.fuse.rent)
- **Documentation:** [docs.fuse.rent](https://docs.fuse.rent)
- **npm Package:** [`fuse-agent`](https://www.npmjs.com/package/fuse-agent)
- **Concordium Testnet Contract:** `<13230, 0>` ([View on ccdexplorer.io](https://ccdexplorer.io/testnet/contract/13230/0))

---

## The Problem (10 Seconds)

Autonomous AI agents cannot pay for APIs or services safely if a wallet private key sits inside their environment. A single indirect prompt injection, malicious redirect, or reasoning loop can drain the entire account in seconds.

**Fuse keeps wallet keys completely outside the AI.** Your agent only holds a revocable `fuse_sk_...` Bearer token, every payment passes through deterministic spend & seller identity gates, and one click on the **Emergency Stop** locks everything on-chain via Concordium smart contract `<13230, 0>`.

---

## Architecture

```mermaid
flowchart LR
  AI["AI Agent / Claude / Cursor\n(holds fuse_sk_... only)"] -->|"npx fuse-agent wrap\nor executeTask()"| Proxy["Fuse Policy Proxy\nSpend + Velocity + Step-Up"]
  Proxy -->|"Check Active/Tripped/Killed"| Breaker["Concordium Contract <13230, 0>\nfuse-breaker (zero custody funds)"]
  Proxy -->|"Verify seller + card SHA-256"| Registry["CIS-8004 / CIS-8 Registry\n1,722+ Testnet Agents"]
  Proxy -->|"Sponsored @x402/concordium\n(0 gas for agent)"| Seller["Verified Seller Endpoint"]
  Proxy -->|"HTTP 202 / Trip / Kill"| Alerts["Operator Console + Webhook / Telegram\nArt. 12 Hash Chain"]
```

### Three-Component Monorepo
1. **`contracts/fuse-breaker` (Rust / Wasm on Concordium):** Zero-fund circuit breaker state machine (`Active | Tripped | Killed`) and immutable EU AI Act Article 12 audit root anchor.
2. **`packages/fuse` (Published as [`fuse-agent`](https://www.npmjs.com/package/fuse-agent)):** TypeScript SDK (`FuseClient.executeTask`, `createFuseFetch`), policy/velocity/step-up engine, CIS-8004 counterparty firewall, sponsored `@x402/concordium` custody signer, transparent `npx fuse-agent wrap` MCP proxy, PostgreSQL + JSON stores, AES-256-GCM custody vault, and Webhook/Telegram alert dispatcher.
3. **`apps/console` (`fuse.rent`, `app.fuse.rent`, `docs.fuse.rent`):** Next.js Operator Console, Concordium Wallet sign-in (`/login`), and standalone multi-page interactive Docs portal (`/docs`).

---

## Quickstart (`npm install fuse-agent`)

```bash
npm install fuse-agent
```

Wrap Claude Desktop, Cursor, or any stdio MCP tool server with live circuit breaker enforcement:

```bash
FUSE_PROXY_URL=https://app.fuse.rent \
FUSE_ID=YOUR_GUARD_ID \
FUSE_API_KEY=fuse_sk_YOUR_KEY \
npx fuse-agent wrap -- npx -y @modelcontextprotocol/server-filesystem .
```

Or guard programmatic requests in TypeScript with atomic task tracking:

```ts
import { FuseClient, createFuseFetch } from 'fuse-agent';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: process.env.FUSE_ID!,
  apiKey: process.env.FUSE_API_KEY!,
});

const result = await fuse.executeTask({
  taskId: 'task_research_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
  method: 'GET',
});

// Or drop-in replacement for global fetch()
const guardedFetch = createFuseFetch(fuse);
```

---

## Concordium Components Used

| Component | Integration | Verification |
|---|---|---|
| **Concordium Smart Contract (`wasm32v1-none`)** | Zero-fund `contracts/fuse-breaker` (`register_fuse`, `trip_fuse`, `kill_fuse`, `reset_fuse`, `anchor_audit_root`, `get_fuse_state`) | [`<13230, 0>`](https://ccdexplorer.io/testnet/contract/13230/0) |
| **CIS-8004 & CIS-8 Agent Registry** | Live verification of seller status, registered `agent_wallet == payTo`, and `agentUri` SHA-256 card integrity via `agent-registry-mcp.concordium.com/mcp` | Live Testnet queries (`tests/registry.test.ts`) |
| **`@x402/concordium` Sponsored Settlement** | Custody-isolated signing + sponsor gas coverage so AI agents execute payments without holding CCD gas or wallet keys | Verified tx on Testnet |
| **Concordium Wallet / Identity Commitments** | Wallet-signed `OperatorAuthEnvelope` (kill/reset/approve/anchor) + challenge-response session auth + zero-PII ZK human anchor | Verified in `/login` & `/console` |

---

## Verified Concordium Testnet Proofs (`ccdexplorer.io`)

| Action | Transaction / Contract | Explorer Link |
|---|---|---|
| **Contract Init (`fuse-breaker <13230, 0>`)** | `ea425061...55aea` | [ccdexplorer.io/testnet/contract/13230/0](https://ccdexplorer.io/testnet/contract/13230/0) |
| **Register Guard (`register_fuse`)** | `e74f92d9...` | Logged in [`DECISIONS.md`](./DECISIONS.md) |
| **Sponsored `@x402/concordium` Settlement** | `714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6` | [View Tx](https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6) |
| **Counterparty Violation (`trip_fuse` + Root Anchor)** | `36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576` | [View Tx](https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576) |
| **Emergency Kill Switch (`kill_fuse`)** | `ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf` | [View Tx](https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf) |

---

## Local Development & Testing

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
cargo test --manifest-path contracts/fuse-breaker/Cargo.toml
```

---

## Single-Host EC2 Production Deployment (Node + PostgreSQL + Caddy HTTPS)

Provision any Ubuntu 24.04 EC2 instance with a `.env` configured for Concordium Testnet/Mainnet and run:

```bash
bash deploy/ec2-setup.sh
```

This starts PostgreSQL (`fuse_guards` + `fuse_tasks` transactional schema), the Fuse Next.js + Proxy server (`/api/health`), and Caddy automatic HTTPS (`api.fuse.rent` / `app.fuse.rent`).

---

## Path to Concordium Mainnet & 75M CCD Grant Program

1. **Multi-Tenant KMS Custody Isolation:** Promote per-guard AES-256-GCM encrypted keypairs (`CustodyVault`) to cloud KMS/HSM sub-account custody with user-deposited CCD/USDR spending allowances.
2. **Contract Security Audit & Mainnet Rollout:** Formal audit of `contracts/fuse-breaker` and deployment to Concordium Mainnet with multi-sig governance (`reset_fuse` + emergency pause controls).
3. **Agent Framework Native Plugins:** First-class `fuse-agent` plugins for Claude Desktop, Cursor, ElizaOS, and LangGraph with instant Telegram/Slack step-up approvals and EU AI Act Art. 12 compliance exports.
