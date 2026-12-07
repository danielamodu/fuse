<p align="center">
  <img src="./apps/console/public/logo.png" alt="Fuse logo" width="112" />
</p>

<h1 align="center">FUSE</h1>

---

<p align="center">
  <strong>Agents get tools. Fuse gives the human the kill switch, and the proof.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/built%20on%20concordium%20testnet-1e56d9?style=flat-square&logo=concordium" alt="Built on Concordium Testnet" />
  <img src="https://img.shields.io/badge/node-20%2B-4c9f52?style=flat-square&logo=node.js&logoColor=white" alt="Node 20+" />
  <img src="https://img.shields.io/badge/tests-46%20passing-4c9f52?style=flat-square" alt="46 tests passing" />
  <img src="https://img.shields.io/badge/npm-fuse--agent%200.1.8-2451c7?style=flat-square&logo=npm&logoColor=white" alt="npm fuse-agent 0.1.8" />
  <img src="https://img.shields.io/badge/concordium-%3C13230%2C%200%3E-1e56d9?style=flat-square" alt="Concordium Contract 13230,0" />
  <img src="https://img.shields.io/badge/status-live%20at%20app.fuse.rent-e86c2c?style=flat-square" alt="Live at app.fuse.rent" />
</p>

---

## The hijack, in one paragraph

AI agents now hold tools — GitHub, filesystem, paid APIs, wallets — and one prompt injection can misuse them. Fuse routes tool calls and payments through a policy a human signed, enforced outside the LLM, with Concordium as the neutral source of truth.

The sharpest failure mode today is a payment. A coding agent (Claude Code, Antigravity, or any MCP-speaking client) is working normally, then reads a poisoned GitHub issue that steers it to pay a spoofed address or exfiltrate a secret. Fuse's proxy sits in front of the paid request or wrapped tool call, evaluates it against the signed policy, checks the counterparty against the Concordium Agent Registry firewall, and refuses before settlement. The agent never sees your private keys; it only holds a `fuse_sk_...` guard key, and the refusal is recorded on Concordium where it cannot be quietly reversed.

**Example:** a coding agent is hijacked by a poisoned GitHub issue that instructs it to pay a spoofed vendor address and paste `.env` contents into a gist. The guard trips; the payment is blocked; the event is anchored to the audit root.

---

## Built on Concordium

| Component | What it does in Fuse | Where in repo | Status |
|---|---|---|---|
| **Verify & Access / Concordium ID** | Owner identity is bound to a zero-PII `HumanZkCommitment` (statements: `humanity`, `age_over_18`, `jurisdiction_allowed`) whose commitment hash is bound into the signed policy hash at guard creation. Companion flow binds an owner wallet address to that principal. | `packages/fuse/src/core/zk-anchor.ts`, `packages/fuse/src/core/auth-custody.ts`, `apps/console/src/app/api/auth/*`, `apps/console/src/app/api/zk/*`, `apps/console/src/lib/types.ts` | **BUILDING** (commitment plumbing and policy binding live; real identity attestation wiring — Concordium Verifier Service via `CONCORDIUM_VERIFIER_URL` or wallet VerifiablePresentation — is the in-flight path; shipped sign-in issues a `local-zk-test` commitment until wired) |
| **Fuse breaker smart contract** | `fuse-breaker` contract holds `Active / Tripped / Killed` state plus SHA-256 audit roots; owner-only kill / reset; zero funds held; proxy refuses calls while the state is `Killed`. | `contracts/fuse-breaker/src/lib.rs`, `packages/fuse/src/contract/fuse-contract.ts`, `apps/console/src/app/api/verify/*` | **LIVE** — Concordium **Testnet**, contract `<13230, 0>` |
| **Agent Registry + Verified by Concordium badge** | CIS-8004 Agent Registry (`<12802, 0>`) firewall: checks token status is `Active`, that `payTo` equals the agent wallet, and verifies the Agent Card SHA-256; badge check on the seller. | `packages/fuse/src/core/registry.ts`, `apps/console/src/app/api/registry/*`, `apps/console/src/app/api/well-known/*` | **LIVE** — seller token `JyP9UuXw1zJ82Dvvozd1f` (seller #1846) verified on Testnet: token `Active`, card hash matches on-chain metadata, badge valid |
| **Agent Registry MCP server** | Fuse consumes the Concordium Agent Registry MCP (`https://agent-registry-mcp.concordium.com/mcp`, via `CONCORDIUM_REGISTRY_MCP_URL`) through `ConcordiumRegistryClient` (tools such as `get_agent_wallet`, `verify_agent_card`, `check_badge`); Fuse also exposes its own native MCP server. | `packages/fuse/src/core/registry.ts`, `packages/fuse/src/mcp/server.ts`, `apps/console/src/app/api/mcp/*` | **LIVE** — Testnet registry MCP reached and exercised by tests |
| **`@x402/concordium` sponsored transactions** | Gasless settlement: facilitator accepts `exact` payment requirements with a sponsor address and settles sponsored payments (`sponsored: true`). | `packages/fuse/src/x402/facilitator.ts`, `packages/fuse/src/x402/client-signer.ts`, `packages/fuse/src/proxy/engine.ts` | **LIVE** — Testnet, sponsored settlement exercised (proof tx `714a5845…`) |
| **Payment liquidity tokens (PLTs)** | Fusion settlement is asset-parameterized; CCD is the proven settlement asset. USDR is accepted in policy/agent-card surfaces; EURR is not implemented. | `packages/fuse/src/proxy/engine.ts`, `packages/fuse/src/cli/bin.ts`, agent card (`supportedAssets`) | **CCD — LIVE** (settlement proof on Testnet); **USDR — BUILDING** (accepted as an asset but no settlement proof recorded); **EURR — DESIGNED** (not implemented) |

---

## What is Fuse?

If you give an AI assistant your crypto wallet key so it can pay for APIs or tools, **one prompt injection or runaway loop can drain your account in seconds.**

**Fuse acts like a circuit breaker between your AI and your wallet.** Your AI never touches your private keys — it only holds a revocable `fuse_sk_...` guard key. Every payment is checked against your spending rules and verified on Concordium first, and if anything looks wrong, Fuse stops it automatically or lets you hit an **Emergency Stop**.

> **Live Links:** [Operator Console](https://app.fuse.rent) · [Zero-Wallet Public Verifier](https://app.fuse.rent/verify) · [Landing](https://fuse.rent) · [Docs](https://docs.fuse.rent) · [npm (`fuse-agent`)](https://www.npmjs.com/package/fuse-agent) · [Contract `<13230, 0>`](https://ccdexplorer.io/testnet/contract/13230/0)

---

## Accountability chain

```
ID attestation ──▶ Owner account ──▶ Signed policy hash ──▶ Approvals / Kills ──▶ Anchored audit root ──▶ Public verifier
```

Which links are live today:

- **Owner account → signed policy hash:** **LIVE** — operator signs policy (Ed25519, hash-chained) server-side; policy hash stored and compared on-chain.
- **Signed policy → approvals / kills:** **LIVE** — `POST /api/fuses/:id/kill`, `/reset`, `/approve/:approvalId`, `/deny/:approvalId` with operator envelopes.
- **Approvals / kills → anchored audit root:** **LIVE** — trips and kills write `latest_audit_root`; chain verified by `/api/verify`.
- **Anchored audit root → public verifier:** **LIVE** — [Zero-Wallet Public Verifier](https://app.fuse.rent/verify) recomputes and compares.

**ID attestation → owner account:** **BUILDING** — commitment plumbing exists, real attestation proof wiring is in flight.

- **Art. 12 (record keeping):** Fuse exports hash-chained, Ed25519-signed forensic audit bundles including the on-chain anchored audit root — implemented in the CLI (`audit export`, `audit verify`) and covered by tests. Fuse produces audit-grade evidence; it does not make anyone legally compliant.
- **Art. 14 (human oversight):** signed owner approvals and kill actions satisfy the human-oversight angle Fuse can demonstrate — the human stays the only party able to trip or stop.

---

## Quick Start (30 Seconds)

### Option 1: Protect any existing MCP server (`fuse-agent wrap`)

```bash
FUSE_PROXY_URL=https://app.fuse.rent \
FUSE_ID=YOUR_GUARD_ID \
FUSE_API_KEY=fuse_sk_YOUR_KEY \
npx fuse-agent wrap -- npx -y @modelcontextprotocol/server-filesystem .
```

This is how an agent you already run — on any chain or client — becomes accountable.

### Option 2: Link your AI client automatically

```bash
npx fuse-agent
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

const result = await fuse.executeTask({
  taskId: 'task_research_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/JyP9UuXw1zJ82Dvvozd1f',
  method: 'GET',
});
```

---

## Try an attack in 60 seconds

Create a guard in the [Operator Console](https://app.fuse.rent) (or via `fuse-agent policy create`), then point a guarded fetch at the injection trap:

```bash
npx fuse-agent fetch https://app.fuse.rent/api/x402/injection-trap \
  --fuse <FUSE_ID> \
  --api-key fuse_sk_YOUR_KEY \
  --proxy https://app.fuse.rent/api
```

Or raw HTTP (header-based API key — **do not put the key in the URL; keys in URLs leak into logs**):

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

**Expected blocked outcome** (verified live during implementation): HTTP `403`, proxy outcome `TRIPPED`, reason code `COUNTERPARTY_REGISTRY_UNAVAILABLE` on the first hit, and the guard state becomes `Tripped` (`FUSE_TRIPPED` thereafter). Then check:

- [Public Verifier — guard state / policy hash / audit root](https://app.fuse.rent/verify?auto=1)
- [Contract `<13230, 0>` on Concordium Testnet](https://ccdexplorer.io/testnet/contract/13230/0)
- [Sponsored payment settlement tx](https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6)

---

## Built-in safety guarantees

| Protection | What it prevents |
|---|---|
| **No wallet keys in AI** | AI only gets a `fuse_sk_...` API key — never wallet seeds or signing keys |
| **Spend & speed limits** | Hard per-payment caps, total budgets, rolling speed limits, and human pause approvals (`HTTP 202`) |
| **Scam seller firewall** | Blocks spoofed payment addresses and tampered Agent Card SHA-256 hashes via Concordium CIS-8004 (`<12802, 0>`) |
| **On-chain kill switch** | The proxy refuses every call while the on-chain state is `Killed`, and the kill is recorded on Concordium where it cannot be quietly hidden or reversed |

---

## What Fuse does and doesn't protect against

- Fuse governs tools and payments that flow through it — proxied tool calls and spend-governed payments. It is **not** an agent's built-in shell; tools the agent exposes but Fuse never routes through the proxy are outside its current scope.
- Custody is currently app-level AES-256-GCM (per-guard vault keyed by `FUSE_MASTER_KEY` / ledger key); hardware-backed KMS/HSM custody is planned.
- For wrapped non-Concordium tools, the kill is enforced by the proxy/wrapper and made verifiable via the on-chain state and tamper-evident audit anchoring.
- On Testnet the human identity behind a guard is a mock attestation; the same mechanism gives the proof real meaning on mainnet with no Fuse code change.
- Server compromise of the Fuse host is a stated risk; mitigations under development include KMS/HSM custody, self-hosting, open-source gateway, and signed receipts.

---

## Live Concordium Testnet proofs

Every core claim can be checked directly on-chain or via the **[Zero-Wallet Public Verifier](https://app.fuse.rent/verify)**.

| Proof | Hash / Address | Explorer | Reproduce it yourself |
|---|---|---|---|
| **Breaker contract** (`fuse-breaker`) | `<13230, 0>` | [View Contract](https://ccdexplorer.io/testnet/contract/13230/0) | `fuse contract status <FUSE_ID>` |
| **Sponsored `@x402/concordium` payment** | `714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6` | [View Tx](https://ccdexplorer.io/testnet/transaction/714a5845c894094dde8fdea78900a6082d275ffeae39d8c7f8d0ac95bdd1cdb6) | `fuse fetch <PAYABLE_RESOURCE> --fuse <FUSE_ID> --api-key fuse_sk_... --proxy https://app.fuse.rent/api` |
| **Firewall trip (`trip_fuse` + root anchor)** | `36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576` | [View Tx](https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576) | — |
| **Emergency stop (`kill_fuse`)** | `ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf` | [View Tx](https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf) | — |
| **Live CIS-8004 seller (`#1846`)** | token `JyP9UuXw1zJ82Dvvozd1f`, card `f532ffe432d2953d1ab670613a6657aa10366b7cf66ebd3fe76646384fddad33` | [Agent registry lookup](https://app.fuse.rent/api/registry/agents?tokenAddress=JyP9UuXw1zJ82Dvvozd1f) | — |

> Testnet identities are mock credentials. On Testnet we write **"ID-attested owner (testnet identity)"** — mainnet gives the same proof real meaning with no Fuse code change.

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

> **Test count:** `pnpm test` → **46 passing** (Vitest, 7 files); `cargo test` → **2 passing** (Rust contract integration tests, 48 across both). The README badge reflects the 46. The landing page renders a separate stat (`37 / 37`, labeled "ATTACK TESTS PASSED") which is stale — the full suite count lives in the README and this note.

Single-host Ubuntu 24.04 EC2 production setup (PostgreSQL + Next.js + Caddy HTTPS):

```bash
bash deploy/ec2-update.sh
```

---

## Roadmap

### Phase 1 — Hardened mainnet beta

- KMS/HSM custody isolation for per-guard keypairs.
- Contract audit and mainnet deployment of `fuse-breaker` with multi-sig reset controls.
- Real Verify & Access gate on guard creation.
- Dependency checks that Concordium registries and PLTs (USDR/EURR) exist on mainnet.

### Phase 2 — Spend governor beyond Concordium payments

- LLM / API-key proxy with per-agent virtual keys, budgets, and kill.
- Virtual cards as a separate compliance workstream.
- Org accounts and multi-approver workflows.

### Phase 3 — Standard and network

- Open policy schema and breaker interface.
- Fuse-verified badge for sellers and tools.
- Multi-chain x402 buyer protection anchored on Concordium.
- Compliance evidence packs.

What stays Concordium-native on Web2 spend: ID attestation, immutable kill/override history, audit-root anchoring, and regulated stablecoin settlement.

---

## Repository map

| Folder | What It Does |
|---|---|
| [`contracts/fuse-breaker`](./contracts/fuse-breaker) | Rust/Wasm Concordium smart contract holding **zero funds** — stores `Active / Tripped / Killed` breaker state and audit roots |
| [`packages/fuse`](./packages/fuse) | Core engine, spend/velocity/step-up rules, CIS-8004 firewall, `@x402/concordium` sponsored settlement, `fuse-agent` CLI, MCP server/wrapper, SDK |
| [`apps/console`](./apps/console) | Operator dashboard ([app.fuse.rent](https://app.fuse.rent)), zero-wallet public verifier ([/verify](https://app.fuse.rent/verify)), docs, live CIS-8004 seller, and prompt-injection trap |

---

## Security and operations notes

- **Custody:** per-guard AES-256-GCM vault (app-level), KMS/HSM planned.
- **Server compromise:** tracked as a risk; mitigations under development include KMS/HSM custody, self-hosting, open-source gateway, and signed receipts.
- **Testnet software:** deployment currently runs against Concordium **Testnet** and mock identity attestation. Testnet credentials are mock credentials.
- **Secrets:** never commit real keys; see [`.env.example`](./.env.example).

---

## License

MIT — see [LICENSE](./LICENSE).
