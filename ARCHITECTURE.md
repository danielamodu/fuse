# Fuse — System Architecture (Concordium-Native On-Chain Architecture)

## 1. High-Level Architecture (3 Components)

Fuse separates agent reasoning from signing custody and anchors breaker truth + forensic roots directly onto **Concordium Testnet**.

```mermaid
flowchart LR
    Human["Human Operator\n(Concordium Wallet / ID App)"] -->|"1. ZK Commitment + Policy\n& 1-Click On-Chain Kill Switch"| Console["apps/console\n(Unified Next.js + Node Host)"]
    Console -->|"2. register_fuse / kill_fuse /\nanchor_audit_root"| Contract["contracts/fuse-breaker\n(Concordium Rust/Wasm Contract)"]

    Agent["AI Agent / LLM\n(Claude, Cursor, SDK)"] -->|"3. fuse wrap -- <mcp-server>\nor fuse_sk_... (NO Wallet Key)"| FusePkg["packages/fuse\nPolicy, Velocity, Proxy, Wrapper, Embedded Facilitator"]
    FusePkg -->|"4. Check On-Chain is_active()\n& Verify policy_hash"| Contract
    FusePkg -->|"5. Forward Tool / HTTP Call"| Target["Target x402 Endpoint or MCP Tool\n(Live Seller / Injection Trap)"]
    Target -->|"6. HTTP 402 PAYMENT-REQUIRED\n(payTo, amount, asset, feePayer)"| FusePkg

    FusePkg -->|"7. Verify Counterparty Badge,\nCard SHA-256 & payTo Binding"| Registry["Concordium Agent Registry MCP\n(agent-registry-mcp.concordium.com)\nTestnet CIS-8004 <12802,0> / CIS-8 <12801,0>"]

    FusePkg -->|"8a. FAIL: Trip Fuse Locally +\nTx trip_fuse(audit_root) On-Chain"| Contract
    FusePkg -->|"8b. PASS: Sign V1 Sender + Sponsor\n(@x402/concordium)"| Node["Concordium Testnet gRPC\ngrpc.testnet.concordium.com:20000"]
    Node -->|"9. Finalized Tx Hash\n(ccdexplorer.io)"| FusePkg
    FusePkg -->|"10. Retry PAYMENT-SIGNATURE\n& Anchor Art. 12 Root"| Target
```

---

## 2. Verified Concordium Protocol & SDK Primitives

- **Network (Testnet CAIP-2):** `ccd:4221332d34e1694168c2a0c0b3fd0f27`
- **gRPC Node (Testnet):** `grpc.testnet.concordium.com:20000` (TLS) — verified live at finalized block `51640113`
- **Explorer Base:** `https://ccdexplorer.io/testnet/transaction/<txHash>` via `getExplorerTxUrl(network, txHash)`
- **Testnet Registry Contracts:** `CIS-8004` `<12802,0>`, `CIS-8` `<12801,0>`
- **Hosted Agent Registry MCP:** `https://agent-registry-mcp.concordium.com/mcp` (`Accept: application/json, text/event-stream`, 1,716 live testnet agents verified)
- **x402 v2 (`@x402/concordium@2.33.0` + `@concordium/web-sdk@12.1.0`):**
  - `ExactConcordiumScheme` (`./exact/client`, `./exact/server`, `./exact/facilitator`), `toConcordiumFacilitatorSigner`
  - Supports `CCD` (`6` decimals) and `USDR` PLT (`6` decimals, verified live via `getTokenInfo`)
  - Consensus & PLT SDK helpers: `getConsensusStatus()` and `TokenId` from `@concordium/web-sdk/plt`

---

## 3. Component Breakdown & Interfaces

### 3.1 `contracts/fuse-breaker` (Concordium Rust/Wasm Smart Contract)
Minimal, auditable `concordium-std` contract (~150–250 lines) holding **zero CCD/PLT**.
- **On-Chain State per `fuse_id: [u8; 32]`:**
  - `owner: AccountAddress` (human principal)
  - `proxy_account: AccountAddress` (authorized custody-proxy reporter)
  - `cis8004_token_id: String` (bound agent identity)
  - `status: FuseStatus` (`Active = 0`, `Tripped = 1`, `Killed = 2`)
  - `policy_hash: [u8; 32]` (SHA-256 of canonical `FusePolicyV1`)
  - `latest_audit_root: [u8; 32]` (latest Article 12 hash-chain tip)
  - `event_count: u64`, `updated_at: Timestamp`
- **Entrypoints & Auth Invariants:**
  - `register_fuse(fuse_id, cis8004_token_id, policy_hash, proxy_account)` — caller becomes `owner`, initializes `Active`
  - `trip_fuse(fuse_id, reason_code, audit_root)` — callable **only** by `owner` or `proxy_account`; sets `status = Tripped` and updates `latest_audit_root`
  - `kill_fuse(fuse_id, audit_root)` — callable **only** by `owner`; sets `status = Killed` (irreversible by proxy or agent)
  - `reset_fuse(fuse_id, new_policy_hash, audit_root)` — callable **only** by `owner`; transitions `Tripped`/`Killed` -> `Active` with updated policy hash
  - `anchor_audit_root(fuse_id, audit_root, event_count)` — callable by `owner` or `proxy_account`; anchors forensic log root without changing active status
  - Views: `get_fuse_state(fuse_id)` and `is_active(fuse_id) -> bool`

### 3.2 `packages/fuse` (`fuse` — Unified TypeScript Package)
One cohesive package organized into clean internal modules (`src/core/*`, `src/contract/*`, `src/x402/*`, `src/proxy/*`, `src/mcp/*`, `src/sdk/*`, `src/cli/*`):

1. **Core Policy, State & Forensics (`src/core/*`):**
   - `types.ts` & `crypto.ts`: Zod schemas (`FusePolicyV1` with `tripOnScopeViolation` default `false`, `SignedFusePolicyV1`, `OperatorSignature` tagged union `ed25519` | `concordium-account`, `FuseRuntimeState`, `FuseForensicEventV1`, `HumanZkCommitment`, `PendingApprovalRequest`), `canonicalJson`, `sha256Hex`, Ed25519 + Concordium signature helpers, `fuse_sk_...` API key generator + SHA-256 hash.
   - `policy.ts` & `state-store.ts`: `MemoryFuseStore` + `JsonFileFuseStore` (atomic temp-file rename with Windows `EPERM`/`EBUSY` retry + in-process mutex). Persistent rolling velocity history, atomic `reserveBudgetAndVelocity()`, crash-safe `markSettlementPending()`, `commitSettlement()`, `rollbackReservation()`, and step-up approval lifecycle (`createPendingApproval`, `approvePendingApproval`, `denyPendingApproval`, `consumeApprovedApproval`).
   - `registry.ts`: `ConcordiumRegistryClient` calling `agent-registry-mcp.concordium.com/mcp` with exponential-backoff retry, `15s` TTL cache (`bypassCache: true` option), CIS-8004 + CIS-8 (`agent_by_external_reference`) lookups, `verify_agent_card` SHA-256 verification, origin alignment, and `payTo` binding to `get_agent_wallet` / `owner`.
   - `zk-anchor.ts`: `HumanZkCommitment` (Concordium Browser Wallet / Verify & Access statements `humanity` / `age_over_18`, optional `CONCORDIUM_VERIFIER_URL`, zero PII stored).
   - `forensics.ts`: Ed25519-signed SHA-256 hash-chained `FuseForensicEventV1` records, `verifyChain()`, and `exportArticle12Bundle()`.

2. **On-Chain Contract Client (`src/contract/fuse-contract.ts`):**
   - Wraps `@concordium/web-sdk` to invoke & query `contracts/fuse-breaker` on Testnet gRPC (`registerFuse`, `tripFuse`, `killFuse`, `resetFuse`, `anchorAuditRoot`, `getFuseState`, `isActive`).
   - Supports `testnet` mode (real on-chain transactions & view queries) and `local-test` in-memory contract simulator for deterministic CI unit/adversarial tests.

3. **Embedded x402 Facilitator & Custody-Isolated Proxy (`src/x402/*`, `src/proxy/*`):**
   - **Embedded Facilitator (`src/x402/facilitator.ts`):** `@x402/concordium/exact/facilitator` + `toConcordiumFacilitatorSigner` with serialized sponsor nonce mutex, IP rate-limiting, and configurable seller allowlist.
   - **Signing Proxy (`src/proxy/engine.ts` + `src/proxy/server.ts`):**
     - Agent plane (`Authorization: Bearer fuse_sk_...`): `POST /proxy/fetch`, `GET /fuses/:id/status`, `GET /fuses/:id/audit`, `GET /fuses/:id/approvals/:approvalId`.
     - Operator plane (`OperatorSignature` + replay-proof nonce/timestamp): `GET /fuses`, `GET /fuses/:id`, `POST /fuses`, `POST /fuses/:id/kill`, `POST /fuses/:id/reset`, `POST /fuses/:id/approve/:approvalId`, `POST /fuses/:id/deny/:approvalId`.
     - **Pipeline:** Pre-flight scope + `redirect: "manual"` cross-origin redirect blocking -> On-chain `fuse-breaker` `isActive()` & `policy_hash` check -> HTTP request -> If `402`: CIS-8004/CIS-8 Counterparty Firewall -> Step-up `202` check (`X-Fuse-Approval-Id`) -> Atomic budget & velocity reserve -> Per-account nonce-serialized `@x402/concordium/exact/client` signing & sponsored settlement -> Commit spend + Art. 12 forensic log (+ `trip_fuse` / `anchor_audit_root` on-chain when tripped or configured).

4. **Transparent MCP Wrapper (`fuse wrap`) + Native MCP Server + SDK + CLI (`src/mcp/*`, `src/sdk/*`, `src/cli/*`):**
   - **`fuse wrap -- <cmd> [args...]` (`src/mcp/wrapper.ts`):** Spawns any upstream stdio MCP server as a child process, acts as a transparent stdio MCP proxy for Claude Desktop / Cursor, enforces Fuse's on-chain active check + kill switch + policy tool rules + rolling velocity cap on every `tools/call` **before** forwarding to the child MCP server, and injects Fuse's native tools (`fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`, `fuse_list_events`, `fuse_verify_audit_chain`, `fuse_request_override`) alongside the wrapped server's tools.
   - **Standalone MCP Server (`fuse-mcp`):** Exposes the 6 native Fuse tools directly over stdio.
   - **Agent SDK (`createFuseFetch`):** Drop-in `fetch` wrapper + Vercel AI / LangChain / OpenAI tool schemas authenticating solely via `fuse_sk_...`.
   - **CLI (`fuse`):** `contract deploy-info`, `agent verify`, `policy create`, `kill`, `reset`, `anchor`, `fetch`, `wrap`, `audit export`, `audit verify`, `mcp config`.

### 3.3 `apps/console` (Unified Next.js 15 + Node Deployment)
Runs in **one unified persistent Node server** (Next.js custom/standalone server or shared in-process `FuseRuntime` singleton + BFF routes) so state, gRPC clients, and embedded Facilitator live in one cohesive deployment:
1. **Operator Control Plane (`/`):**
   - Connect Concordium Browser Wallet (`@concordium/browser-wallet-api-helpers`) & bind Verify & Access ZK commitment (plus clearly labeled **Sandbox Operator Session** fallback).
   - Live CIS-8004 Testnet Agent Inspector + On-Chain `fuse-breaker` Status Card (with contract index `<index,0>` & live `is_active` badge).
   - Issue Policy & Register Fuse On-Chain + 1-click export for **`fuse wrap -- ...`** / `claude_desktop_config.json`.
   - Live Budget & Velocity Telemetry + **1-Click ON-CHAIN KILL SWITCH** (`kill_fuse` tx link) + Step-Up Approve/Deny Queue + On-Chain Audit Root Anchor button.
   - Interactive Live Attack & Settlement Console + EU AI Act Art. 12/14 Forensic Ledger.
2. **Live Protected x402 Endpoints & Agent Card (`/api/x402/*`, `/api/well-known/*`, `/api/facilitator/*`):**
   - `GET /api/well-known/agent-card/[id]` — Seller Agent Card JSON matching on-chain SHA-256.
   - `GET /api/x402/agent-intel/[tokenAddress]` — Verified CIS-8004 x402 Seller returning live Testnet agent & card dossier.
   - `POST /api/x402/injection-trap` — Live `402` endpoint returning an unverified attacker `payTo` / tampered card to trigger a live Counterparty Firewall trip + on-chain `trip_fuse`.

---

## 4. Tech Choices & Reasons

| Choice | Reason |
|---|---|
| **`contracts/fuse-breaker` (Concordium Rust/Wasm)** | Makes the Kill Switch and Forensic Root unforgeable and globally verifiable on-chain (`ccdexplorer.io`) with zero funds-custody attack surface. |
| **Single unified `packages/fuse` TS package** | Eliminates multi-package glue/build overhead while preserving crisp internal module boundaries (`core`, `contract`, `x402`, `proxy`, `mcp`, `sdk`, `cli`). |
| **Transparent MCP Wrapper (`fuse wrap`)** | Protects *any* existing MCP server (GitHub, filesystem, Playwright, DeFi) with zero rewrite of the agent or upstream tools. |
| **`@x402/concordium@2.33.0` + `@concordium/web-sdk@12.1.0`** | Official Concordium sponsored x402 V2 and gRPC SDKs; verified live on Testnet. |
| **Single unified `apps/console` Node deployment** | Zero Vercel-vs-Render split-brain, zero cross-service CORS debugging, persistent in-process gRPC & state. |

---

## 5. Folder Structure

```text
concordium/
├── SPEC.md
├── ARCHITECTURE.md
├── TASKS.md
├── DEPENDENCIES.md
├── RISKS.md
├── DECISIONS.md
├── GEMINI.md
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── vitest.config.ts
├── .env.example
├── contracts/
│   └── fuse-breaker/       # Concordium Rust/Wasm contract (`concordium-std`) + cargo tests
├── packages/
│   └── fuse/               # Unified TypeScript package (`fuse` CLI, `fuse-mcp`, wrapper, proxy, facilitator, core, SDK)
│       └── src/
│           ├── core/       # types, crypto, policy, state-store, registry, zk-anchor, forensics
│           ├── contract/   # Concordium `fuse-breaker` gRPC client & local simulator
│           ├── x402/       # Embedded `@x402/concordium` facilitator & client signer helpers
│           ├── proxy/      # Custody-isolated signing proxy & Hono server
│           ├── mcp/        # `fuse wrap` transparent MCP proxy + native 6-tool MCP server
│           ├── sdk/        # `createFuseFetch()` + Vercel AI / LangChain / OpenAI tool adapters
│           └── cli/        # `fuse` CLI binary
├── apps/
│   └── console/            # Unified Next.js 15 + Node Operator Console + live x402 Seller & Injection Trap
└── tests/
    ├── core.test.ts        # Policy, velocity, atomic store, contract sim & Art. 12 hash-chain tests
    ├── registry.test.ts    # CIS-8004/CIS-8 counterparty firewall negative & live lookup tests
    ├── adversarial.test.ts # 14-scenario adversarial prompt-injection, concurrency & auth tests
    ├── mcp-e2e.test.ts     # Spawned stdio `fuse wrap` + native MCP server E2E tests
    └── live-testnet.test.ts# Live Testnet contract, CIS-8004/CIS-8 MCP & sponsored x402 tx proofs
```
