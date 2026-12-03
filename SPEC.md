# Fuse — Product Specification

> **Tagline:** The cryptographic circuit breaker for autonomous AI agents on Concordium.  
> **10-Second Problem:** Autonomous agents get prompt-injected, stuck in retry loops, or tricked into paying spoofed endpoints—and once an agent holds signing keys, nothing external stops it from draining its wallet.

---

## 1. Problem Statement

In 2026, AI agents are shifting from read-only assistants to autonomous economic actors (via MCP tools, A2A protocols, and HTTP `402` payments). That shift exposed three severe production failures:

1. **Prompt Injection Becomes Financial Theft:** An agent reading a malicious webpage, email, or GitHub issue can be hijacked via indirect prompt injection into calling a paid API or sending an x402 payment to an attacker-controlled address. Software-level LLM guardrails ("please don't pay strangers") fail deterministically against adversarial prompts.
2. **Runaway Loops & Unbounded Spend:** Buggy reasoning loops or tool retries can burn through an agent's balance in seconds because agents either hold raw private keys directly or rely on un-enforced client-side prompts.
3. **Zero Counterparty or Human Accountability:** When an agent pays an unknown server over HTTP `402` or interacts with external services, neither side has cryptographic proof of:
   - which verified human authorized the agent and under what exact spend limits,
   - whether the receiving counterparty actually has a verified identity (`CIS-8004`) or matches its published `Agent Card`, or
   - a tamper-evident audit log satisfying **EU AI Act Article 12 (Record-Keeping)** and **Article 14 (Human Oversight)**.

**Why Concordium Is Load-Bearing (Not Decorative):**
- **CIS-8004 Agent Registry & CIS-8 External Key Registry (`<12802,0>` / `<12801,0>` on Testnet):** Provides on-chain verification of both the **acting agent** (including cross-chain EVM/Solana agents linked via CIS-8 external keys) and the **receiving counterparty's `payTo` address & Agent Card SHA-256 hash**, stopping prompt-injected payments to spoofed or unverified recipients before a transaction is ever signed.
- **Concordium ID / Verify & Access (ZK Proofs):** Anchors every Fuse Policy, step-up human approval, and emergency Kill Switch action to a cryptographically verified human without storing PII on the proxy or exposing personal data to counterparties.
- **x402 v2 (`@x402/concordium`) + Protocol-Level Tokens (`USDR` / `CCD`) + Protocol-Level Sponsored Transactions:** Separates signing custody from the LLM while letting in-policy payments settle gaslessly (`signatures.sender` + `signatures.sponsor`) with ~10s deterministic ConcordiumBFT finality and verifiable `ccdexplorer.io` transaction hashes (`getExplorerTxUrl`).

---

## 2. Target Users

1. **AI Agent Builders & Power Users (Claude Desktop, Cursor, OpenClaw, LangChain, Vercel AI SDK, EVM/Solana agents):** Need a drop-in MCP proxy / `fetch` wrapper so their agents can pay for real APIs via x402 without ever holding raw private keys or risking wallet drain.
2. **Enterprise AI Ops, Fintech & Compliance Teams:** Need hard external spend caps, rolling velocity limits, counterparty allowlists, an instant kill switch, and exportable EU AI Act Articles 12 & 14 forensic audit logs.
3. **x402 / MCP API Sellers & Service Operators:** Need assurance that incoming paid requests come from accountable, policy-bound agents rather than rogue scrapers or compromised bots.

---

## 3. Core Features

1. **Custody-Separated Signing & Secret Proxy (`@fuse/proxy`):**
   - The AI agent / LLM **never** possesses the Concordium private key **or** raw upstream API keys (e.g. GitHub, OpenRouter, Stripe, Firecrawl). Instead, the human gives the agent a scoped `fuse_sk_...` API key (stored as a SHA-256 hash).
   - **Vaulted Upstream API Key Injection:** Humans can bind encrypted upstream API keys (`AES-256-GCM`) to exact `targetOrigin` + `allowedMethods` inside Fuse's vault. When the agent calls a real external API, Fuse validates policy/scope, injects the real upstream key server-side (never across `3xx` redirects), and scrubs echoed secrets from responses.
   - All outbound HTTP/x402 calls pass through Fuse. Fuse only signs an `@x402/concordium` V1 transaction (`ExactConcordiumScheme`) after every deterministic circuit-breaker check passes.
2. **Human-Bound Cryptographic Fuse Policies (`@fuse/core`):**
   - Humans create Ed25519-signed `FusePolicyV1` policies anchored to their Concordium account + Verify & Access ZK commitment (`humanity`, optional `age_over_18` / jurisdiction, zero PII stored).
   - Configurable hard limits: `maxPerTxAmount`, `maxTotalBudget`, rolling `velocityWindow` (max spend & max tx count per N seconds), `allowedOrigins`, `allowedPathPatterns`, `allowedMethods`, `requireVerifiedCounterparty`, `allowUnverifiedFallback` (default `false`), and `expiresAt`.
3. **CIS-8004 Counterparty Firewall:**
   - Queries `https://agent-registry-mcp.concordium.com/mcp` (and/or direct contract state on Testnet `<12802,0>` / `<12801,0>`) before signing any `402` payment.
   - Verifies counterparty `CIS-8004` registration, `active === true`, *Verified by Concordium* badge validity, `Agent Card` SHA-256 integrity (`verify_agent_card`), and that the `402` `payTo` address matches the on-chain `agent_wallet` or `owner_account` (or explicitly allowlisted seller).
   - Immediately **trips the fuse** if an attacker tries to redirect payment to an unverified address, revoked agent, or tampered Agent Card.
4. **Prompt-Injection & Velocity Circuit Breakers:**
   - **Pre-Flight Scope Blocking (`BLOCKED`):** Out-of-scope domain/path/method or cross-origin `3xx` redirects are rejected before payment as `BLOCKED` by default (or immediately trip the fuse if `tripOnScopeViolation: true` is configured on the policy).
   - **Auto-Trip Triggers (`TRIPPED`):**
     - Per-tx cap exceeded
     - Total budget exceeded (atomic reservation prevents concurrent race conditions)
     - Velocity burst exceeded (e.g., >N payments or >X amount in 60s)
     - Counterparty failed CIS-8004 / `payTo` / Agent Card verification
     - Untrusted/high-risk payload anomalies (e.g., `402` redirect or `payTo` mismatch vs requested origin's attested CIS-8004 card)
   - **Fail-Closed Behavior:** When a fuse trips (`status: "TRIPPED"`), **all subsequent payments under that policy are frozen** until the human explicitly inspects the forensic alert and resets or replaces the fuse.
5. **1-Click Emergency Kill Switch & Cryptographically Authenticated Human Override:**
   - Human operator can blow any active fuse in 1 click (Console UI or CLI), taking effect immediately across all in-flight and future proxy/MCP calls.
   - **Operator Authentication Invariant:** `kill`, `reset`, `approve`, and `deny` endpoints strictly require a replay-protected human signature (`OperatorSignature` supporting both Concordium Browser Wallet `AccountTransactionSignature` verified against on-chain account credentials via `@concordium/web-sdk`, and Ed25519 operator keypairs for CLI/automated tests), and never accept agent credentials—guaranteeing a prompt-injected agent can **never** un-trip its own fuse or self-approve a step-up request. `apps/console` also provides a clearly labeled **Sandbox Operator Session** fallback so judges without the browser wallet extension can test the live UI.
   - Optional `stepUpThresholdAmount`: payments between `autoApproveLimit` and `maxPerTxAmount` pause in `PENDING_HUMAN_APPROVAL` until the human approves or denies in the Console.
6. **x402 Sponsored Settlement (`@fuse/facilitator`):**
   - Full `@x402/concordium/exact/facilitator` implementation co-signing `SignableV1Transaction` as sponsor (`signatures.sponsor`), supporting both `USDR` (PLT) and `CCD` on Concordium Testnet (`ccd:4221332d34e1694168c2a0c0b3fd0f27`), returning live `https://ccdexplorer.io/testnet/transaction/<txHash>` links.
7. **Real Agent Plugins & Integrations (`@fuse/mcp-server`, `@fuse/agent-sdk`, `@fuse/cli`):**
   - **MCP Plugin (`@fuse/mcp-server`):** Drops into Claude Desktop / Cursor with 6 tools: `fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`, `fuse_list_events`, `fuse_verify_audit_chain`, `fuse_request_override`.
   - **Framework Plugins (`@fuse/agent-sdk`):** `createFuseFetch()` drop-in wrapper + native tool plugins for **Vercel AI SDK**, **LangChain**, and **OpenAI Agents / function-calling** schemas (authenticating solely via `fuse_sk_...`).
   - **CLI (`@fuse/cli`):** Manage agents, vaulted API keys, issue/inspect/trip/reset fuses, probe endpoints, run live payment tests, and verify Article 12 forensic chains.
8. **Live Operator Console & Real Protected Target Testbed (`apps/console`):**
   - **Operator Console:** Bind Concordium ID / Browser Wallet, inspect live CIS-8004 Testnet agents, issue Fuse Policies, watch real-time burn/velocity meters, hit the 1-click Kill Switch, approve step-up transactions, and export EU AI Act Art. 12/14 forensic logs.
   - **Real Live Test Target (Not Mocked):** Publicly reachable x402-enabled endpoints (e.g., live Concordium Threat & Agent Intelligence API backed by real chain/MCP data, PLUS a live adversarial injection target route that simulates an indirect prompt-injected `402` redirect / spoofed `payTo` wallet) so anyone—judges, CLI, or MCP clients—can test real Fuse trips and real Concordium Testnet settlements end-to-end.
9. **Tamper-Evident EU AI Act Article 12 & 14 Forensic Ledger:**
   - Every attempt (`SETTLED`, `TRIPPED`, `BLOCKED`, `KILLED`, `STEP_UP_DENIED`) is hash-chained (`prevEventHash` -> `eventHash`) and Ed25519-signed, linking human policy commitment, CIS-8004 agent & counterparty identities, request/response digests, and real `ccdexplorer.io` tx hashes.

---

## 4. Explicit Non-Goals

- **Not a pure LLM prompt-classifier or regex guardrail:** Fuse does not try to "guess" malicious intent using another LLM. It enforces deterministic cryptographic, financial, and on-chain identity invariants at the signing/settlement boundary.
- **Not a replacement for Concordium's CIS-8004 Agent Registry:** Fuse consumes Concordium's live CIS-8004 / CIS-8 contracts and hosted MCP server (`agent-registry-mcp.concordium.com`).
- **Not a mainnet custodial wallet for real user funds during the hackathon:** Hackathon deployment targets **Concordium Testnet** (`ccd:4221332d34e1694168c2a0c0b3fd0f27`) with test CCD / test PLT, with clear mainnet configuration paths documented for post-hackathon production.
- **Not an enterprise multi-sig DAO / treasury suite:** Single verified human principal -> agent(s) policy model first; multi-approver enterprise RBAC is a post-hackathon extension.
- **Not an arbitrary smart-contract transaction firewall:** Scope for v1 is HTTP / MCP / A2A x402 payments (`CCD` and `PLT` transfers via `@x402/concordium`); arbitrary Concordium WASM contract invoke payloads are out of scope for v1.

---

## 5. Whole-Project Acceptance Criteria

Fuse is considered **done and submission-ready** only when ALL of the following are true:

### A. Technical & Functional Acceptance
1. **Clean Build & Typecheck:** `pnpm build` and `pnpm typecheck` succeed with zero errors across all packages and `apps/console`.
2. **Real Concordium Testnet Integration:**
   - Verified agent (plus CIS-8 cross-chain key binding example) registered on Concordium Testnet CIS-8004 (`<12802,0>`) and verifiable via `https://agent-registry-mcp.concordium.com/mcp`.
   - At least one **real, finalized Concordium Testnet x402 sponsored transaction** (`signatures.sender` + `signatures.sponsor`) with a valid, publicly verifiable `https://ccdexplorer.io/testnet/transaction/<txHash>` link (generated via `@x402/concordium`'s `getExplorerTxUrl`).
   - Human policy binding verifies a real Concordium Browser Wallet / Verify & Access ZK proof flow (with zero PII stored in Fuse's state or logs).
3. **Circuit Breaker & Adversarial Suite (`vitest`):**
   - 100% pass on unit, concurrency, adversarial injection, MCP stdio E2E, and live testnet registry tests:
     - Custody isolation: agent process has zero access to signing key.
     - Spoofed `payTo` / unverified CIS-8004 counterparty -> fuse trips (`403 COUNTERPARTY_UNVERIFIED`) + policy freezes.
     - Agent Card SHA-256 mismatch -> fuse trips (`403 COUNTERPARTY_CARD_TAMPERED`).
     - Velocity burst & total budget exhaustion -> strictly bounded; 10 parallel concurrent requests against a 1-tx remaining budget allow **at most 1** settlement.
     - 1-click Kill Switch -> freezes policy immediately; next request fails closed (`403 FUSE_TRIPPED_OR_KILLED`).
     - Forensic hash-chain catches any 1-byte tamper in exported Article 12 logs.
4. **Live Deployed Product:**
   - Publicly accessible URL for the Operator Console + live x402 target endpoints + working MCP server package tested against the live URL.

### B. Encode Club / Concordium Checkpoint 2 Submission Acceptance (Deadline: Wed Dec 9, 2026 @ 23:59 UTC)
All 8 Checkpoint 2 submission items prepared and verified:
1. **Description:** Clear 10s problem, architecture, and Concordium integration summary (`README.md` + submission text).
2. **Public Code Repository:** Clean public GitHub repo with reproducible setup, tests, and zero committed secrets.
3. **Demo Video (<= 3 minutes):** Tight recording showing real prompt injection / rogue spend being tripped by Fuse + real x402 Testnet settlement + live CCDExplorer verification + Kill Switch + Article 12 audit export.
4. **Testnet Link:** Live `ccdexplorer.io` link(s) to settled Fuse x402 sponsored transaction(s) and CIS-8004 agent registration.
5. **Concordium Components List:** Explicit breakdown of CIS-8004, CIS-8, Agent Registry MCP, Concordium ID / Verify & Access, `@x402/concordium`, PLT/CCD, and Protocol-Level Sponsored Transactions.
6. **Path to Mainnet:** Concrete GTM, security hardening (HSM/KMS/Dfns WaaS custody, verifier service SLA), and monetization plan for the 75M CCD Grants Program.
7. **Slides:** Concise pitch/architecture deck.
8. **Live Demo:** Working live URL.
