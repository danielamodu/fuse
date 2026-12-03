# Fuse — System Architecture

## 1. High-Level Architecture

Fuse enforces a **hard cryptographic boundary** between an untrusted LLM/agent runtime and Concordium signing keys + on-chain settlement.

```mermaid
flowchart LR
    Human["Human Operator\n(Concordium Wallet / ID App)"] -->|"1. ZK Proof + Signed Fuse Policy\n& 1-Click Kill Switch"| Console["Operator Console\n(apps/console)"]
    Console -->|"Persist Policy / Kill State"| Core["@fuse/core\nPolicy, Velocity, Registry, Forensics"]

    Agent["AI Agent / LLM\n(Claude, Cursor, SDK, Custom)"] -->|"2. Tool / HTTP Call\n(agentToken, NO Signing Key Held)"| Proxy["@fuse/mcp-server / @fuse/agent-sdk\n-> @fuse/proxy"]
    Proxy -->|"3. Check Policy, Budget,\nVelocity & Kill State"| Core
    Proxy -->|"4. Forward Request\n(redirect: manual)"| Target["Target x402 Endpoint\n(Real Live API or Attacker)"]
    Target -->|"5. HTTP 402 PAYMENT-REQUIRED\n(payTo, amount, asset, feePayer)"| Proxy

    Proxy -->|"6. Verify Counterparty Badge,\nCard Hash & payTo Binding"| Registry["Concordium Agent Registry MCP\n(agent-registry-mcp.concordium.com)\nTestnet CIS-8004 <12802,0> / CIS-8 <12801,0>"]

    Proxy -->|"7a. FAIL: Trip Fuse!\nFreeze Policy + Log Forensic Event"| Core
    Proxy -->|"7b. PASS: Sign V1 Sender Tx & Retry\nwith PAYMENT-SIGNATURE"| Target
    Target -->|"8. POST /verify & /settle\n(x402 Resource Server)"| Fac["@fuse/facilitator\n(@x402/concordium/exact/facilitator)"]
    Fac -->|"9. Co-sign Sponsor + Submit"| Node["Concordium Testnet gRPC\ngrpc.testnet.concordium.com:20000"]
    Node -->|"10. Finalized Tx Hash\n(ccdexplorer.io)"| Fac
    Fac -->|"11. Settlement Receipt"| Target
    Target -->|"12. 200 OK + PAYMENT-RESPONSE\n-> Record Art. 12 Receipt"| Proxy
```

---

## 2. Verified Concordium Protocol & SDK Primitives

Inspected directly from installed `@x402/concordium@2.33.0` and live `agent-registry-mcp.concordium.com`:

- **Network (Testnet CAIP-2):** `ccd:4221332d34e1694168c2a0c0b3fd0f27`
- **gRPC Node (Testnet):** `grpc.testnet.concordium.com:20000` (TLS)
- **Explorer Base:** `https://ccdexplorer.io/testnet/transaction/<txHash>` via `getExplorerTxUrl(network, txHash)` from `@x402/concordium` (also `https://testnet.ccdscan.io`)
- **Testnet Contracts:**
  - `CIS-8004` Agent Registry: `<12802,0>`
  - `CIS-8` External Key Registry: `<12801,0>`
- **Hosted Agent Registry MCP:** `https://agent-registry-mcp.concordium.com/mcp`
  - Requires `POST` with `Content-Type: application/json` and `Accept: application/json, text/event-stream`
  - Verified tools: `contract_info`, `agent_by_token_address`, `agent_of`, `check_badge`, `check_account_badges`, `verify_agent_card`, `is_active`, `agent_by_external_reference`, `list_agents`, `recent_registrations`, `agent_history`, `get_agent_wallet`
- **x402 v2 Concordium Implementation (`@x402/concordium@2.33.0`):**
  - Client: `ExactConcordiumScheme` (`@x402/concordium/exact/client`), accepts `ClientConcordiumSigner` (`{ accountAddress, signer }`)
  - Server: `ExactConcordiumScheme` (`@x402/concordium/exact/server`), supports `CCD` (`6` decimals) and PLTs (e.g., `USDR` default, `EURR`)
  - Facilitator: `ExactConcordiumScheme` (`@x402/concordium/exact/facilitator`) + `toConcordiumFacilitatorSigner(sponsorAddress, privateKey, { host, port, useTls: true, network })`
  - Payload shape: `ExactConcordiumPayloadV2` containing `SignableV1Transaction` (`version: 1`, `header.sponsor.address`, `signatures.sender` signed by Fuse's custody-isolated agent key, `signatures.sponsor` populated by Facilitator)
  - Constraints: `MAX_EXPIRY_OFFSET_SECONDS = 600`, `DEFAULT_FINALIZATION_TIMEOUT_MS = 60000`, `TokenUpdatePayload` must have strictly 1 operation.

---

## 3. Component Breakdown & Interfaces

### 3.1 `@fuse/core` (`packages/core`)
Pure, deterministic policy engine, cryptography, state store, Concordium registry client, and forensic ledger.
- **`types.ts`**: Zod schemas for `FusePolicyV1`, `VaultedCredentialBinding`, `SignedFusePolicyV1`, `OperatorSignature` (`ed25519` | `concordium-account`), `VelocityWindowConfig`, `FuseRuntimeState` (`ACTIVE | TRIPPED | KILLED | EXPIRED | EXHAUSTED`), `CounterpartyPolicy`, `FuseForensicEventV1`, `HumanZkCommitment`, `PendingApprovalRequest`.
- **`crypto.ts`**: Deterministic `canonicalJson`, `sha256Hex`, Ed25519 key generation/derivation/signing/verification, Concordium `AccountTransactionSignature` verification helper (`@concordium/web-sdk`), `fuse_sk_...` API key generator + SHA-256 hash, AES-256-GCM secret encryption/decryption & response secret scrubber, base64url token helpers.
- **`vault.ts`**: `CredentialVault` — stores AES-256-GCM encrypted upstream API keys (`VaultedCredentialBinding`) bound to exact `targetOrigin` + `allowedMethods`; injects headers only on exact match and redacts raw secrets from downstream responses.
- **`policy.ts`**:
  - `issueFusePolicy(...)` / `verifyFusePolicySignature(...)`
  - `evaluatePreRequest(policy, state, requestCtx)` -> checks active/tripped/killed status, expiry, origin/path/method allowlist (returns `BLOCKED` by default on scope violation, or `TRIPPED` when `policy.tripOnScopeViolation === true`).
  - `evaluatePaymentQuote(policy, state, quote, counterpartyCheck)` -> checks asset match, `amount <= maxPerTxAmount`, `spent + reserved + amount <= maxTotalBudget`, velocity window (`txCountInWindow + 1 <= maxTxPerWindow`, `amountInWindow + amount <= maxAmountPerWindow`), step-up threshold, and counterparty firewall verdict.
- **`state-store.ts`**:
  - `FuseStateStore` interface + `MemoryFuseStore` + `JsonFileFuseStore` (with atomic temp-file rename + Windows-safe `EPERM`/`EBUSY` retry + in-process mutex queue).
  - **Persistent Rolling Velocity Log:** Stores settled/reserved timestamps + amounts inside persisted fuse state so velocity windows survive proxy restarts.
  - **Atomic `reserveBudgetAndVelocity()` + Crash-Safe Write-Ahead Settlement:** Synchronizes concurrent requests so parallel bursts cannot exceed `maxTotalBudget` or `velocityWindow` caps, records `PENDING_SETTLEMENT` before broadcast, and commits/rolls back deterministically.
  - `commitSettlement()`, `rollbackReservation()`, `tripFuse(fuseId, reason, evidence)`, `killFuse(fuseId, humanSig)`, `resetFuse(fuseId, humanSig)`, plus `createPendingApproval()`, `approvePendingApproval()`, `denyPendingApproval()`, `consumeApprovedApproval()`.
- **`registry.ts`**:
  - `ConcordiumRegistryClient`: calls `https://agent-registry-mcp.concordium.com/mcp` JSON-RPC 2.0 with exponential-backoff retry on transient `5xx`/timeouts and fail-closed behavior.
  - Supports both native Concordium `CIS-8004` token addresses and `CIS-8` external chain references (`agent_by_external_reference` for EVM/Solana agents).
  - `verifyCounterparty({ payTo, agentTokenAddress?, externalReference?, expectedOrigin?, network, bypassCache? })`:
    1. Resolves counterparty deterministically: first via `agent_by_token_address` (when `X-Concordium-Agent` / `agentTokenAddress` is provided) or `agent_by_external_reference` (`CIS-8`), else falls back to looking up `payTo` via `agent_of` + `check_account_badges` (or explicit policy `allowedPayTo` allowlist).
    2. Verifies `active === true`, `badgeValid === true`, and `verify_agent_card` (`match === true` when card URI exists); if `expectedOrigin` is provided and the Agent Card declares service/endpoint URLs, verifies origin alignment.
    3. Confirms `payTo` equals the agent's on-chain `get_agent_wallet` or `owner` (prevents prompt-injected `payTo` address substitution!).
    4. Short TTL cache (e.g., 15s, bypassable with `bypassCache: true` on high-risk or step-up checks).
- **`zk-anchor.ts`**:
  - Manages `HumanZkCommitment`: integrates with `@concordium/web-sdk` / Concordium Verify & Access statement descriptors (`humanity`, `age_over_18`) and optional external Verifier Service (`CONCORDIUM_VERIFIER_URL`) so a policy carries cryptographic proof of a verified human without storing PII.
- **`forensics.ts`**:
  - `ForensicLedger`: creates Ed25519-signed, SHA-256 hash-chained `FuseForensicEventV1` records for every `SETTLED`, `TRIPPED`, `BLOCKED`, `KILLED`, and `STEP_UP` event.
  - `verifyChain(events, publicKey)` + `exportArticle12Bundle(events)` (EU AI Act Articles 12 & 14 structured export).

### 3.2 `@fuse/facilitator` (`packages/facilitator`)
- Standalone Hono HTTP server (also embeddable in tests/local dev) wrapping `@x402/concordium/exact/facilitator`.
- Routes:
  - `GET /health`
  - `GET /supported` — returns supported `exact` Concordium Testnet scheme, `feePayer` sponsor address, and supported assets (`CCD`, `USDR`).
  - `POST /verify` — runs `ExactConcordiumScheme.verify(payload, requirements)` against Testnet gRPC.
  - `POST /settle` — runs `ExactConcordiumScheme.settle(payload, requirements)`, co-signs sponsor slot, submits to Concordium Testnet, waits for finalization, and returns `{ success, transaction, network, payer, explorerUrl, mode }`.
- **Execution Modes:**
  - `testnet`: real `toConcordiumFacilitatorSigner` connected to `grpc.testnet.concordium.com:20000` (requires `CONCORDIUM_SPONSOR_ADDRESS` + `CONCORDIUM_SPONSOR_PRIVATE_KEY`).
  - `local-test`: deterministic in-memory verifier/settler for CI unit & adversarial tests (explicitly marked `mode: "local-test"`, never emits fake `ccdexplorer.io` URLs).

### 3.3 `@fuse/proxy` (`packages/proxy`)
The **custody-separated Fuse Signing Proxy**—the heart of the system.
- Holds the agent's Concordium `ClientConcordiumSigner` inside a protected boundary (never exposed to the LLM, prompt context, or MCP client).
- Exposes both programmatic API (`FuseProxyEngine`) and HTTP proxy server:
  - **Agent plane** (protected by `Authorization: Bearer <agentToken>`): `POST /proxy/fetch`, `GET /fuses/:id/status`, `GET /fuses/:id/audit`, `GET /fuses/:id/approvals/:approvalId`.
  - **Human-signed Operator plane** (strictly rejects unsigned or agent-signed calls): `GET /fuses`, `GET /fuses/:id`, `POST /fuses`, `POST /fuses/:id/kill`, `POST /fuses/:id/reset`, `POST /fuses/:id/approve/:approvalId`, `POST /fuses/:id/deny/:approvalId` (verified against `OperatorSignature`: tagged union `ed25519` | `concordium-account` verified against `policy.payload.principalPublicKey` or on-chain Concordium account credentials + replay-proof timestamp/nonce).
- **Execution Pipeline for every outbound request:**
  1. `Pre-Flight`: Verify `Authorization: Bearer fuse_sk_...` (SHA-256 matched against policy key hash), `FusePolicyV1` signature + `ACTIVE` state + origin/path/method scope. If scope fails -> log `BLOCKED` forensic event and return `403` (or trip the fuse `TRIPPED` if `policy.tripOnScopeViolation === true`).
  2. `Vault Injection & Outbound Request`: Resolve any `CredentialVault` headers matching the exact `targetOrigin` + `method` (e.g. `Authorization` / `x-api-key` for external REST APIs). Execute HTTP request with `redirect: "manual"` (stripping all vaulted & internal Fuse secrets). Reject or re-validate any `3xx` cross-origin redirect so an allowed origin cannot `302`-redirect the proxy to an unverified origin or leak vaulted keys. Scrub any echoed secrets from response bodies.
  3. If target returns `200`/`2xx` (free or API-key-injected endpoint) -> return response + log `ALLOWED_FREE` forensic event.
  4. If target returns `402 Payment Required`:
     - Parse x402 `PAYMENT-REQUIRED` header (`@x402/core`).
     - Select matching Concordium payment requirement (`ccd:4221332d34e1694168c2a0c0b3fd0f27`).
     - **Counterparty Firewall Check**: verify `requirements.payTo` & optional `X-Concordium-Agent` / `X-Concordium-External-Ref` header via `ConcordiumRegistryClient` (or explicit policy allowlist). **If unverified, revoked, card-tampered, origin-mismatched, or `payTo`-mismatched -> TRIP THE FUSE immediately (`state = TRIPPED`), freeze policy, log `TRIPPED` forensic event, return `403 FUSE_TRIPPED_COUNTERPARTY`.**
     - **Step-Up Check**: if `amount > stepUpThresholdAmount` and no valid `X-Fuse-Approval-Id` header is present, park in `PENDING_HUMAN_APPROVAL` and return `202 Accepted` (`{ status: "PENDING_HUMAN_APPROVAL", approvalId, expiresAt }`). Once the human signs `POST /fuses/:id/approve/:approvalId`, the agent retries `POST /proxy/fetch` with `X-Fuse-Approval-Id: <approvalId>` to atomically consume the approval and proceed (or if human calls `POST /fuses/:id/deny/:approvalId`, record `STEP_UP_DENIED` and fail).
     - **Atomic Reserve**: atomically reserve `amount` in budget + velocity window. **If exceeded -> TRIP THE FUSE (`state = TRIPPED`), log event, return `403`.**
     - **Custody-Isolated Sign & Settle**: sign `ExactConcordiumPayloadV2` via `@x402/concordium/exact/client` (handling sender nonce serialization via per-account async mutex so concurrent requests never collide on Concordium sequence numbers), mark reservation `PENDING_SETTLEMENT`, retry target with `PAYMENT-SIGNATURE`, receive `PAYMENT-RESPONSE` + tx hash. On `402`/payment rejection before broadcast, rollback reservation; if settlement finalized on-chain, commit spend + append `SETTLED` Article 12 forensic event with `getExplorerTxUrl` link even if downstream delivery retries.

### 3.4 `@fuse/agent-sdk` (`packages/agent-sdk`)
- Lightweight client library & plugin adapters for agent frameworks (Vercel AI SDK, LangChain, OpenAI Agents / function-calling, OpenClaw, custom TypeScript agents).
- `createFuseFetch({ proxyUrl, fuseId, apiKey })`: drop-in `fetch`-compatible function authenticating with `fuse_sk_...` that routes all calls through Fuse Proxy (agent code has zero Concordium private keys and zero upstream API keys).
- `createFuseVercelTools(...)`, `createFuseLangChainTools(...)`, and `createFuseOpenAITools(...)`: ready-to-plug tool adapters with strict Zod / JSON schemas.

### 3.5 `@fuse/mcp-server` (`packages/mcp-server`)
- Real stdio/HTTP MCP server (`@modelcontextprotocol/sdk`) for Claude Desktop, Cursor, and MCP-native agents.
- Exposes 6 tools:
  - `fuse_fetch` — fetch URL / call paid API through Fuse circuit breaker
  - `fuse_status` — inspect active budget, velocity window, and fuse health (`ACTIVE | TRIPPED | KILLED`)
  - `fuse_verify_counterparty` — check any URL or `payTo` address / CIS-8004 token against Concordium Agent Registry before interacting
  - `fuse_list_events` — list recent settlements and tripped prompt-injection blocks
  - `fuse_verify_audit_chain` — cryptographically verify the Article 12 hash chain
  - `fuse_request_override` — check status of a `PENDING_HUMAN_APPROVAL` step-up request
- Includes config generator for `claude_desktop_config.json` and `.cursor/mcp.json`.

### 3.6 `@fuse/cli` (`packages/cli`)
- Operator & developer CLI (`fuse`):
  - `fuse agent verify <tokenOrAccount>` — live CIS-8004 + Agent Card verification
  - `fuse policy create` / `fuse policy inspect` — create/sign a `FusePolicyV1`
  - `fuse kill <fuseId>` / `fuse reset <fuseId>` — blow or reset a fuse from terminal
  - `fuse fetch <url> --fuse <fuseId>` — test a live x402 call through the proxy
  - `fuse audit export <fuseId>` / `fuse audit verify <file>` — export & verify EU AI Act Art. 12 bundle
  - `fuse mcp config` — print ready-to-paste Claude Desktop / Cursor MCP JSON

### 3.7 `apps/console` (Next.js 15 App Router + Tailwind CSS)
Combines the **Human Operator Control Plane** (stateless BFF proxying `/api/fuses/*`, `/api/registry/*`, `/api/zk/verify` to persistent `FUSE_PROXY_URL` / `FUSE_FACILITATOR_URL` — or unified in-process on a single persistent Node host so state & gRPC connections survive across requests) and a **Real Live x402 Protected Service + Adversarial Injection Testbed** (deployed on a real public URL):
1. **Operator Control Plane (`/`)**:
   - Connect Concordium Browser Wallet (`@concordium/browser-wallet-api-helpers`) & bind Concordium ID ZK commitment, plus a clearly labeled **Sandbox Operator Session** fallback (using an ephemeral Ed25519 demo operator keypair) so judges without the browser extension can run every control flow.
   - Live CIS-8004 Testnet Agent Search & Selector (fetches real registered agents from `agent-registry-mcp.concordium.com`).
   - Issue / configure Fuse Policy (budget, per-tx cap, velocity cap, counterparty mode, step-up threshold) + 1-click **MCP Config Export**.
   - Real-time Fuse State Monitor: remaining budget bar, velocity gauge, **1-CLICK KILL SWITCH (BLOW FUSE)**, pending step-up approval/deny queue.
   - **Live Attack & Settlement Console**: trigger real HTTP calls (or run an actual AI agent via MCP/SDK) against the live protected endpoints and watch legitimate calls settle on Testnet (`ccdexplorer.io` link) while prompt-injected/spoofed/burst calls visibly **trip the breaker**.
   - **Article 12 Forensic Ledger**: live hash-chained log, tamper-verify button, JSON export.
2. **Real Live Protected API Endpoints & Agent Card (`/api/x402/*`, `/api/well-known/*`)**:
   - `GET /api/well-known/agent-card/[id]` — Serves the Seller Agent Card JSON with deterministic SHA-256 matching our on-chain CIS-8004 registration.
   - Guarded by `@x402/concordium/exact/server` + `@fuse/facilitator`:
     - `GET /api/x402/agent-intel/[tokenAddress]` — **Legitimate Verified Seller**: carries a real CIS-8004 Testnet identity & Agent Card, returns live Concordium Testnet agent security & card integrity intelligence for `0.01 USDR` (or `10000 microCCD`) via x402.
     - `POST /api/x402/injection-trap` — **Live Adversarial Injection Simulator**: returns `402 PAYMENT-REQUIRED` pointing to an **unverified attacker `payTo` address** (or tampered Agent Card), demonstrating Fuse's Counterparty Firewall tripping in real time against an actual HTTP `402` endpoint.

---

## 4. Tech Choices & Reasons

| Choice | Reason |
|---|---|
| **pnpm TypeScript Monorepo (`tsup` + `tsc`)** | Clean package boundaries (`core`, `facilitator`, `proxy`, `agent-sdk`, `mcp-server`, `cli`, `console`), strict shared types, fast incremental builds. |
| **`@x402/concordium@2.33.0` + `@concordium/web-sdk@12.1.0`** | Official Concordium x402 V2 sponsored-transaction implementation (`ExactConcordiumScheme`) and gRPC client; zero custom wire-format reinventing. |
| **Hosted `agent-registry-mcp.concordium.com/mcp`** | Official live CIS-8004 / CIS-8 indexer & on-chain verification service for Testnet `<12802,0>` and `<12801,0>`. |
| **Node native Ed25519 + SHA-256 hash chains** | Zero external cryptography dependencies for Fuse policies, proxy custody signing assertions, and Article 12 tamper-evident logs. |
| **Hono (`@hono/node-server`)** | Ultra-lightweight Web-standard HTTP server for Facilitator & Proxy; runs identically in Node, tests, and edge runtimes. |
| **Next.js 15 App Router + Tailwind CSS** | Single deployable web app hosting both the Operator Control Plane and real live x402 endpoints on Vercel/Node. |
| **Vitest** | Fast TypeScript-native test runner supporting unit, concurrency, spawned stdio MCP E2E, and live network tests. |

---

## 5. Folder Structure

> **Note:** Task `M0-T0` cleans up the premature `mandategate` scaffold files created earlier in `packages/*` and `apps/web` before creating the Fuse workspace layout below.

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
├── .env.example
├── packages/
│   ├── core/               # @fuse/core — policies, velocity, atomic state, CIS-8004 client, ZK anchor, Art. 12 forensics
│   ├── facilitator/        # @fuse/facilitator — Concordium x402 V2 sponsor & settlement server
│   ├── proxy/              # @fuse/proxy — custody-isolated signing proxy & circuit-breaker engine
│   ├── agent-sdk/          # @fuse/agent-sdk — createFuseFetch() & LangChain/Vercel AI tool helpers
│   ├── mcp-server/         # @fuse/mcp-server — stdio/HTTP MCP server for Claude Desktop / Cursor
│   └── cli/                # @fuse/cli — operator & developer CLI (`fuse`)
├── apps/
│   └── console/            # @fuse/console — Operator Control Plane + real x402 Seller & Injection Trap API
└── tests/
    ├── core.test.ts        # Policy, velocity, custody, and forensic hash-chain unit tests
    ├── adversarial.test.ts # Prompt-injection, spoofed payTo, concurrency race, kill-switch & tamper tests
    ├── mcp-e2e.test.ts     # Real spawned stdio MCP server E2E test
    └── live-testnet.test.ts# Live Concordium Testnet CIS-8004 MCP + gRPC + real tx settlement tests
```
