# Fuse — Product Specification

> **Tagline:** The on-chain cryptographic circuit breaker for autonomous AI agents on Concordium.  
> **10-Second Problem:** Autonomous agents get prompt-injected, stuck in retry loops, or tricked into paying spoofed endpoints—and once an agent holds signing keys, nothing external or verifiable stops it from draining its wallet.

---

## 1. Problem Statement

In 2026, AI agents are shifting from read-only assistants to autonomous economic actors (via MCP tools, A2A protocols, and HTTP `402` payments). That shift exposed three severe production failures:

1. **Prompt Injection Becomes Financial Theft:** An agent reading a malicious webpage, email, or GitHub issue can be hijacked via indirect prompt injection into calling a paid endpoint or sending an x402 payment to an attacker-controlled address. Software-level LLM guardrails ("please don't pay strangers") fail deterministically against adversarial prompts.
2. **Runaway Loops & Soft Kill Switches:** Buggy reasoning loops can burn through an agent's balance in seconds, and off-chain "kill switches" stored in a local JSON file or app database fail if the agent runtime or proxy host is compromised or wiped.
3. **Zero Counterparty or Human Accountability:** When an agent pays an unknown server over HTTP `402` or interacts with external MCP tools, neither side has cryptographically verifiable proof of:
   - which verified human authorized the agent and whether that human has blown its on-chain circuit breaker,
   - whether the receiving counterparty actually has a verified identity (`CIS-8004`) or matches its published `Agent Card`, or
   - an immutable, on-chain-anchored audit trail satisfying **EU AI Act Article 12 (Record-Keeping)** and **Article 14 (Human Oversight)**.

**Why Concordium Is 100% Load-Bearing (Not Decorative):**
- **On-Chain `fuse-breaker` Smart Contract (`contracts/fuse-breaker` on Concordium Testnet):** Stores authoritative breaker state (`ACTIVE | TRIPPED | KILLED`), policy hash, CIS-8004 token binding, and latest Article 12 forensic SHA-256 audit root on-chain. Even if a proxy is compromised or restarted, **an on-chain Kill Switch (`kill_fuse`) freezes the agent globally with a publicly verifiable `ccdexplorer.io` transaction.**
- **CIS-8004 Agent Registry & CIS-8 External Key Registry (`<12802,0>` / `<12801,0>` on Testnet):** Verifies both the **acting agent** (including EVM/Solana agents via CIS-8 external keys) and the **receiving counterparty's `payTo` address & Agent Card SHA-256 hash** before any transaction is ever signed.
- **Concordium ID / Verify & Access (ZK Proofs):** Anchors every human policy binding, step-up approval, and emergency Kill Switch action to a cryptographically verified human without storing PII.
- **x402 v2 (`@x402/concordium`) + Protocol-Level Tokens (`USDR` / `CCD`) + Protocol-Level Sponsored Transactions:** Separates signing custody from the LLM while letting in-policy payments settle gaslessly (`signatures.sender` + `signatures.sponsor`) with ~10s ConcordiumBFT finality.

---

## 2. Target Users

1. **AI Agent Builders & Power Users (Claude Desktop, Cursor, OpenClaw, Custom MCP/SDK Agents):** Need a **zero-code-rewrite transparent MCP wrapper (`fuse wrap -- <any-mcp-server>`)** or drop-in `createFuseFetch()` so existing agents gain hard spend caps, counterparty firewalling, and an on-chain kill switch without holding raw keys.
2. **Enterprise AI Ops, Fintech & Compliance Teams:** Need verifiable on-chain circuit breakers, rolling velocity limits, step-up human overrides, and tamper-evident **EU AI Act Articles 12 & 14** forensic bundles anchored on Concordium.
3. **x402 / MCP Tool & API Sellers:** Need cryptographic assurance that incoming paid requests come from accountable, policy-bound agents backed by verified humans.

---

## 3. Core Architecture (3 Laser-Sharp Components)

1. **`contracts/fuse-breaker` — Minimal Concordium Rust/Wasm Smart Contract:**
   - Pure on-chain state truth (holds **zero CCD/PLT**, eliminating contract drain surface):
     - `register_fuse(fuse_id, cis8004_token_id, policy_hash, proxy_account)`
     - `trip_fuse(fuse_id, reason_code, audit_root)` (callable by `owner` or authorized `proxy_account`)
     - `kill_fuse(fuse_id, audit_root)` / `reset_fuse(fuse_id, new_policy_hash)` (callable **only** by `owner`)
     - `anchor_audit_root(fuse_id, audit_root, event_count)` (anchors Article 12 forensic root on-chain)
     - View entrypoints: `get_fuse_state(fuse_id)` and `is_active(fuse_id)`
2. **`packages/fuse` (`fuse`) — Unified Engine, Embedded x402 Facilitator, Transparent MCP Wrapper & CLI:**
   - **Custody-Separated Signing Proxy:** Agent runtime never sees private keys; authenticates only with a scoped `fuse_sk_...` bearer token.
   - **Human-Bound Policies & Velocity Caps:** Ed25519 / Concordium-account-signed `FusePolicyV1` verified against `policy_hash` on-chain (`maxPerTxAmount`, `maxTotalBudget`, rolling `velocityWindow`, `stepUpThresholdAmount`, `allowedOrigins`, `allowedPathPatterns`, `allowedMethods`, `tripOnScopeViolation`, `expiresAt`).
   - **Live On-Chain State Gate:** Before every paid settlement (and periodically/fresh on pre-flight), checks `is_active(fuse_id)` on the `fuse-breaker` contract via Testnet gRPC so an on-chain Kill Switch stops all proxies immediately.
   - **CIS-8004 & CIS-8 Counterparty Firewall:** Queries `https://agent-registry-mcp.concordium.com/mcp` (`<12802,0>` / `<12801,0>`). Verifies active status, *Verified by Concordium* badge, `Agent Card` SHA-256 hash (`verify_agent_card`), origin alignment, and `payTo` bound to `agent_wallet` or `owner`. Any mismatch **trips the fuse** locally AND anchors `trip_fuse` + forensic root on-chain.
   - **Transparent MCP-in-the-Middle Wrapper (`fuse wrap -- <command>`) + Native MCP Server:**
     - `fuse wrap` transparently proxies *any* existing stdio MCP server (intercepting `tools/list` & `tools/call` without rewriting the agent or upstream MCP server, enforcing fuse policy + budget/velocity + kill-switch checks on every tool invocation) **and** exposes Fuse's native x402 & audit tools (`fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`, `fuse_list_events`, `fuse_verify_audit_chain`, `fuse_request_override`).
   - **Embedded `@x402/concordium` Sponsored Facilitator:** Co-signs `SignableV1Transaction` sponsor slots (`USDR` PLT and native `CCD`), serialized via per-account nonce mutexes.
   - **Agent SDK (`createFuseFetch`) & CLI (`fuse`):** Drop-in TypeScript helper and terminal operator CLI.
3. **`apps/console` — Single Unified Deployable App (Operator Console + Live x402 Target & Injection Trap):**
   - Runs as **one unified persistent Node + Next.js 15 server** (no multi-service CORS or split-state issues).
   - **Operator Console (`/`):** Concordium Browser Wallet connect + Verify & Access ZK commitment binding (plus clearly labeled **Sandbox Operator Session** fallback), live CIS-8004 Testnet Agent Inspector, Fuse Policy Creator + `fuse wrap` / MCP config export, real-time budget & velocity gauges, **1-Click On-Chain Kill Switch**, Step-Up Approval/Deny Queue, Interactive Live Attack Runner, and EU AI Act Art. 12/14 Forensic Ledger with `ccdexplorer.io` links.
   - **Real Protected x402 Endpoints (`/api/x402/*`, `/api/well-known/agent-card/[id]`):** Live CIS-8004 verified x402 Seller (`GET /api/x402/agent-intel/[tokenAddress]`) and live Adversarial Injection Trap (`POST /api/x402/injection-trap`) returning a spoofed `payTo` to demonstrate real-time firewall tripping.

---

## 4. Explicit Non-Goals

- **Not a general Web2 SaaS secret manager / API key vault:** v1 drops Web2 upstream API key vaulting so 100% of architecture, security guarantees, and demo time focus on **Concordium-native** verifiable trust (on-chain `fuse-breaker` state, CIS-8004/CIS-8, Verify & Access ZK, and x402 sponsored settlement).
- **Not a pure LLM prompt-classifier or regex guardrail:** Fuse enforces deterministic cryptographic, financial, and on-chain identity invariants at the execution/settlement boundary.
- **Not a funds-holding escrow contract:** `fuse-breaker` stores zero CCD/PLT; x402 payments settle directly peer-to-peer via Concordium protocol-level sponsored transactions.
- **Not a mainnet custodial wallet for real user funds during the hackathon:** Targets **Concordium Testnet** (`ccd:4221332d34e1694168c2a0c0b3fd0f27`), with clear mainnet path documented for the 75M CCD Grants Program.
- **Not an arbitrary smart-contract transaction firewall:** Scope for v1 covers MCP tool calls and HTTP x402 payments (`CCD` / `USDR` PLT).

---

## 5. Whole-Project Acceptance Criteria

Fuse is **done and submission-ready** only when ALL of the following are true:

### A. Technical & Functional Acceptance
1. **Clean Contract + TypeScript Build:** `cargo concordium build` (or verified Wasm build), `pnpm build`, and `pnpm typecheck` succeed with zero errors.
2. **Three Distinct Live Concordium Testnet Proofs (all verifiable on `https://ccdexplorer.io/testnet/...`):**
   - **Proof 1 — On-Chain Contract & Kill Switch:** `contracts/fuse-breaker` deployed on Concordium Testnet + real `register_fuse`, `trip_fuse` / `anchor_audit_root`, and `kill_fuse` transactions finalized on-chain.
   - **Proof 2 — CIS-8004 / CIS-8 Identity:** Verified agent (plus CIS-8 cross-chain binding example) & live x402 Seller registered on Testnet `<12802,0>` and passing `verify_agent_card` via `agent-registry-mcp.concordium.com/mcp`.
   - **Proof 3 — Gasless x402 Settlement:** At least one finalized Concordium Testnet `@x402/concordium` sponsored transaction (`signatures.sender` + `signatures.sponsor`).
3. **Verify & Access ZK Flow:** Human policy binding supports Concordium Browser Wallet + Verify & Access ZK commitment with **zero PII stored**.
4. **Exhaustive Automated & Adversarial Suite (`vitest` + `cargo test`):**
   - Rust contract unit tests (`register`, `trip`, `kill`, `reset`, `anchor_audit_root`, unauthorized caller rejection).
   - 14 adversarial scenarios (spoofed `payTo`, card SHA-256 mismatch, `302` cross-origin redirect block, velocity burst, 10-way concurrent race, step-up `202` approve/deny, on-chain Kill Switch freeze, agent `/reset` auth rejection, custody isolation, Article 12 hash-chain tamper detection).
   - Real spawned **Transparent MCP Wrapper (`fuse wrap`)** & native MCP E2E tests over stdio.
5. **Single-Host Public Deployment:** Live public HTTPS URL serving Console, Operator API, x402 Seller, Injection Trap, and Facilitator cleanly.

### B. Encode Club / Concordium Checkpoint 2 Submission Acceptance (Deadline: Wed Dec 9, 2026 @ 23:59 UTC)
All 8 Checkpoint 2 fields verified: Description, Public GitHub Repo (`danielamodu/fuse`), `<= 3 min` Demo Video, CCDExplorer Testnet Link(s), Concordium Components List, Path to Mainnet (for 75M CCD Grants), Slides, and Live Demo URL.
