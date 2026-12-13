# Fuse — Ordered Implementation Tasks

> **Rule:** Work strictly in milestone order unless dependencies explicitly allow parallel work. Never mark a task `[x]` until its **Done when** criteria and **Verification** command/check pass.

---

## Milestone 0: Workspace Pivot, Toolchain & Environment Verification

- [x] **M0-T0: Clean premature `mandategate` scaffold, align workspace to `@fuse/*`, and initialize git repo**
  - **What to do:** Clean up earlier scaffold, initialize git (`main` branch), connect `origin` (`https://github.com/danielamodu/fuse.git`), commit planning docs + initial workspace, push to `origin/main`.
  - **Done when:** `origin/main` has clean workspace initialized.
  - **Verification:** `git status` clean and `origin/main` pushed.

- [x] **M0-T1: Probe live Concordium Testnet endpoints & verify SDK assumptions**
  - **What to do:** Probe `https://agent-registry-mcp.concordium.com/mcp` (`list_agents` on `testnet`), `grpc.testnet.concordium.com:20000` (`getConsensusStatus`), and PLT `USDR`/`EURR` (`getTokenInfo`).
  - **Done when:** Live Testnet connectivity, `1,716` registered agents, block `51640113`, and `USDR` (`decimals: 6`) verified and logged in `DECISIONS.md`.
  - **Verification:** Live probe exited 0 with verified testnet data.

- [x] **M0-T3: Pivot workspace layout to 3-component Pure Counter-Plan & set up Concordium Rust/Wasm toolchain**
  - **What to do:** Collapse unused 6-package manifests (`packages/{core,facilitator,proxy,agent-sdk,mcp-server,cli}`) into the unified `packages/fuse` (`fuse`) package manifest + `contracts/fuse-breaker` Rust crate + `apps/console` manifest; update `pnpm-workspace.yaml`, root `package.json`, `.env.example`, and `vitest.config.ts` (excluding `tests/live-testnet.test.ts` from default `pnpm test`); run `pnpm install`. Install `wasm32v1-none` target via `rustup` and install/verify `cargo-concordium` (note: `rustc 1.99.1` already detected).
  - **Done when:** `pnpm install` exits 0 with `packages/fuse` + `apps/console` workspace packages, and `cargo concordium --version` + `rustup target list --installed` show `wasm32v1-none` ready.
  - **Verification:** `pnpm install && cargo concordium --version && rustup target list --installed` exits 0.

- [x] **M0-T2: Fund Concordium Testnet wallets & register CIS-8004/CIS-8 agents** *(Encode project `fuse` already created — Checkpoint 2 unlocked)*
  - **What to do:** Create/fund Concordium Testnet accounts (Human Operator, Agent Custody Sender, Sponsor Fee-Payer) via Concordium Browser Wallet / faucet and register our protected Agent (plus a CIS-8 external key binding example on `<12801,0>`) and our live x402 Seller on Testnet CIS-8004 (`<12802,0>`).
  - **Done when:** Testnet accounts have test CCD (and USDR if available), `.env` is populated locally (gitignored), and `agent_by_token_address` + `verify_agent_card` return valid active status for our Testnet agents.
  - **Verification:** MCP `check_badge` (`id` param) and `verify_agent_card` on our registered Testnet agent token addresses return `valid: true` / `match: true` (Live Seller token `1846` / `JyP9UuXw1zJ82Dvvozd1f` finalized on `<12802, 0>`: `register` `2e1594c7...`, `setAgentURI` `bfb1bafc...`, `badge_valid: true`, `match: true`).

---

## Milestone 1: `contracts/fuse-breaker` — On-Chain Concordium Circuit Breaker Contract

- [x] **M1-T1: Write `contracts/fuse-breaker` Rust smart contract & unit tests**
  - **What to do:** Implement minimal, auditable `concordium-std` contract (`contracts/fuse-breaker/src/lib.rs`) holding zero CCD/PLT with state (`owner`, `proxy_account`, `cis8004_token_id`, `status: Active|Tripped|Killed`, `policy_hash`, `latest_audit_root`, `event_count`, `updated_at`) and entrypoints (`init`, `register_fuse`, `trip_fuse`, `kill_fuse`, `reset_fuse`, `anchor_audit_root`, `get_fuse_state`, `is_active`). Enforce strict authorization (only `owner` can `kill_fuse`/`reset_fuse`; `owner` or `proxy_account` can `trip_fuse`/`anchor_audit_root`). Write comprehensive `concordium-smart-contract-testing` tests covering happy paths and unauthorized caller rejections.
  - **Done when:** All Rust unit/contract tests pass and Wasm module builds cleanly via `cargo concordium build`.
  - **Verification:** `cargo test --manifest-path contracts/fuse-breaker/Cargo.toml && cargo concordium build --manifest-path contracts/fuse-breaker/Cargo.toml` exits 0.

- [x] **M1-T2: Deploy `contracts/fuse-breaker` to Concordium Testnet & verify on-chain entrypoints**
  - **What to do:** Deploy compiled Wasm module and initialize a `fuse-breaker` contract instance on Concordium Testnet (`M0-T2` dependency), record the deployed `<index, 0>` contract address in `.env.example`/docs/`DECISIONS.md`, and run a real `register_fuse` + `get_fuse_state` verification against Testnet.
  - **Done when:** Contract `<index, 0>` is deployed and finalized on Concordium Testnet and verifiable on `ccdexplorer.io`.
  - **Verification:** `cargo concordium` / `@concordium/web-sdk` view call `is_active` on `<13230, 0>` returns live state from `grpc.testnet.concordium.com:20000` (Init tx `ea425061...`, register `e74f92d9...`).

---

## Milestone 2: `packages/fuse` — Core Policy, Atomic State, CIS-8004 Firewall, Contract Client & Forensics

- [x] **M2-T1: Implement `packages/fuse` core types, crypto & policy/state engine (`src/core/types.ts`, `crypto.ts`, `policy.ts`, `state-store.ts`)**
  - **What to do:** Define strict Zod schemas (`FusePolicyV1` with `tripOnScopeViolation` default `false`, `SignedFusePolicyV1`, `OperatorSignature` tagged union `ed25519` | `concordium-account`, `FuseRuntimeState`, `FuseForensicEventV1`, `HumanZkCommitment`, `PendingApprovalRequest`), deterministic `canonicalJson`, `sha256Hex`, Ed25519 + Concordium `AccountTransactionSignature` verification helpers, `fuse_sk_...` API key generator & SHA-256 hash. Implement `issueFusePolicy`, `verifyFusePolicySignature`, `evaluatePreRequest`, `evaluatePaymentQuote`, and `MemoryFuseStore` + `JsonFileFuseStore` (Windows-safe rename retry + mutex) with persistent velocity history, atomic `reserveBudgetAndVelocity()`, `markSettlementPending()`, `commitSettlement()`, `rollbackReservation()`, `tripFuse()`, `killFuse()`, `resetFuse()`, and step-up approval lifecycle (`createPendingApproval`, `approvePendingApproval`, `denyPendingApproval`, `consumeApprovedApproval`). Write unit & concurrency race tests in `tests/core.test.ts`.
  - **Done when:** Concurrent calls cannot exceed `maxTotalBudget` or `velocityWindow`, velocity persists to JSON cleanly, and `tests/core.test.ts` passes 100%.
  - **Verification:** `pnpm --filter fuse typecheck && pnpm vitest run tests/core.test.ts` exits 0.

- [x] **M2-T2: Implement CIS-8004 / CIS-8 Counterparty Firewall & On-Chain `fuse-breaker` Client (`src/core/registry.ts`, `src/contract/fuse-contract.ts`)**
  - **What to do:** Probe exact schemas on `https://agent-registry-mcp.concordium.com/mcp` (`agent_of`, `check_account_badges`, `get_agent_wallet`, `agent_by_token_address`, `verify_agent_card`, `agent_by_external_reference`) and implement `ConcordiumRegistryClient` with exponential-backoff retry, `15s` TTL cache (`bypassCache`), and fail-closed `verifyCounterparty()` (checks active status, badge, Agent Card SHA-256 `match === true`, origin alignment, CIS-8 external binding, and `payTo` bound to `agent_wallet` or `owner`). Implement `FuseContractClient` (`registerFuse`, `tripFuse`, `killFuse`, `resetFuse`, `anchorAuditRoot`, `getFuseState`, `isActive`) supporting both Testnet gRPC and `local-test` simulator. Add `tests/registry.test.ts` + contract client tests in `tests/core.test.ts`.
  - **Done when:** Unregistered, revoked, card-tampered, origin-mismatched, or `payTo`-mismatched counterparties return `{ allowed: false, reasonCode }`, and `FuseContractClient` verifies/updates breaker state cleanly.
  - **Verification:** `pnpm vitest run tests/registry.test.ts tests/core.test.ts` passes 100%.

- [x] **M2-T3: Implement ZK Policy Anchor & EU AI Act Art. 12/14 Forensics (`src/core/zk-anchor.ts`, `src/core/forensics.ts`)**
  - **What to do:** Implement `HumanZkCommitment` creation/verification (Concordium Browser Wallet / Verify & Access statements `humanity` / `age_over_18`, optional `CONCORDIUM_VERIFIER_URL`, zero PII stored) and `ForensicLedger` with Ed25519-signed, SHA-256 hash-chained `FuseForensicEventV1` records, `verifyChain()`, and `exportArticle12Bundle()` (including on-chain anchored root metadata). Add ZK zero-PII and single-byte tamper tests to `tests/core.test.ts`.
  - **Done when:** `verifyChain()` catches any single-byte mutation and ZK commitments store zero PII.
  - **Verification:** `pnpm --filter fuse typecheck && pnpm vitest run tests/core.test.ts` exits 0.

---

## Milestone 3: `packages/fuse` — Embedded Facilitator, Custody Proxy, `fuse wrap` MCP & CLI

- [x] **M3-T1: Implement Embedded `@x402/concordium` Facilitator & Custody-Isolated Proxy (`src/x402/*`, `src/proxy/*`)**
  - **What to do:** Implement `FuseFacilitator` wrapping `@x402/concordium/exact/facilitator` + `toConcordiumFacilitatorSigner` with serialized sponsor nonce mutex, configurable IP rate-limiting, seller `payTo` allowlist, `testnet` mode (`https://ccdexplorer.io/testnet/transaction/<txHash>`), and `local-test` mode. Implement `FuseProxyEngine` & Hono routes:
    - Agent plane (`Authorization: Bearer fuse_sk_...`): `POST /proxy/fetch`, `GET /fuses/:id/status`, `GET /fuses/:id/audit`, `GET /fuses/:id/approvals/:approvalId`.
    - Operator plane (`OperatorSignature` + replay-proof nonce/timestamp): `GET /fuses`, `GET /fuses/:id`, `POST /fuses`, `POST /fuses/:id/kill`, `POST /fuses/:id/reset`, `POST /fuses/:id/approve/:approvalId`, `POST /fuses/:id/deny/:approvalId`.
    - Pipeline enforces `redirect: "manual"` cross-origin redirect blocking, on-chain `FuseContractClient.isActive()` gate, CIS-8004/CIS-8 counterparty firewall, `202` step-up queue (`X-Fuse-Approval-Id`), atomic reserve, per-account nonce-serialized `@x402/concordium/exact/client` signing, write-ahead settlement tracking, and auto on-chain `tripFuse` + Article 12 logging on violation. Create `tests/proxy-smoke.test.ts`.
  - **Done when:** Proxy enforces custody isolation, trips on counterparty/budget/velocity violations, respects on-chain `Killed` state, and passes `tests/proxy-smoke.test.ts`.
  - **Verification:** `pnpm --filter fuse typecheck && pnpm vitest run tests/proxy-smoke.test.ts` exits 0.

- [x] **M3-T2: Implement Transparent MCP Wrapper (`fuse wrap`), Native MCP Server & Agent SDK (`src/mcp/*`, `src/sdk/*`)**
  - **What to do:** Implement:
    - `src/mcp/wrapper.ts`: Transparent stdio MCP-in-the-middle proxy (`fuse wrap -- <command> [args...]`) spawning any child MCP server, merging Fuse's 6 native tools (`fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`, `fuse_list_events`, `fuse_verify_audit_chain`, `fuse_request_override`) with the wrapped server's tools, and gating every upstream `tools/call` against Fuse's active/on-chain kill state, tool allowlist/blocklist, and velocity limits before forwarding.
    - `src/mcp/server.ts` & `src/mcp/bin.ts`: Standalone `fuse-mcp` stdio server exposing the 6 Fuse tools.
    - `src/sdk/index.ts`: `createFuseFetch({ proxyUrl, fuseId, apiKey })`, `FuseClient`, and tool helpers for Vercel AI SDK / LangChain / OpenAI Agents.
  - **Done when:** `fuse wrap` transparently wraps a dummy/real stdio MCP server and blocks `tools/call` immediately when Fuse is killed/tripped.
  - **Verification:** `pnpm --filter fuse typecheck` exits 0; smoke test verifies `tools/list` merges upstream + Fuse tools.

- [x] **M3-T3: Implement `fuse` CLI & Export Unified `packages/fuse` (`src/cli/*`, `src/index.ts`)**
  - **What to do:** Implement `fuse` CLI (`agent verify`, `contract status`, `policy create`, `kill`, `reset`, `anchor`, `fetch`, `wrap -- <cmd>`, `audit export`, `audit verify`, `mcp config`) and clean `src/index.ts` exports + `tsup` build for library + `fuse` & `fuse-mcp` bins. Create `tests/cli-smoke.test.ts`.
  - **Done when:** `pnpm --filter fuse build` outputs clean ESM + `.d.ts` + executable binaries, and all CLI smoke tests pass.
  - **Verification:** `pnpm --filter fuse build && pnpm --filter fuse typecheck && node packages/fuse/dist/cli.js --help && pnpm vitest run tests/cli-smoke.test.ts` exits 0.

---

## Milestone 4: `apps/console` — Unified Operator Console & Live x402 Seller + Injection Trap

- [x] **M4-T1: Implement Unified Backend Runtime, Live x402 Seller, Agent Card & Injection Trap (`apps/console`)**
  - **What to do:** Configure `serverExternalPackages` in `apps/console/next.config.*` for `@concordium/web-sdk` and `@x402/concordium`. Create an in-process unified `FuseRuntime` singleton (embedding `FuseContractClient`, `FuseProxyEngine`, and `FuseFacilitator` inside the single Next.js/Node runtime) plus API routes:
    - `GET /api/well-known/agent-card/[id]` (Seller Agent Card JSON matching our on-chain CIS-8004 SHA-256)
    - `GET /api/x402/agent-intel/[tokenAddress]` (verified CIS-8004 seller guarded by `@x402/concordium/exact/server` returning live Testnet agent & card dossier)
    - `POST /api/x402/injection-trap` (real HTTP `402` endpoint returning an unverified attacker `payTo` / tampered card to trigger live Counterparty Firewall tripping)
    - `/api/fuses/*`, `/api/proxy/*`, `/api/facilitator/*`, `/api/registry/*`, `/api/zk/verify`
  - **Done when:** Single Next.js/Node process serves Console APIs, Facilitator, Proxy, Agent Card, x402 Seller (`402 PAYMENT-REQUIRED`), and Injection Trap (`402`).
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits 0; `curl -i` smoke checks confirm `402` + `PAYMENT-REQUIRED` and `200` Agent Card JSON.

- [x] **M4-T1b: Align `FusePolicyV1Schema` & `FuseForensicEventPayloadV1Schema` bounds + console ZK commitment binding (`packages/fuse`, `apps/console`)**
  - **What to do:** Lower `agentTokenAddress` minimum length from `10` to `5` (supporting 9-char CIS-8004 tokens like `12802,0:1`) and `principalZkCommitment` minimum length to `16` in both `FusePolicyV1Schema` and `FuseForensicEventPayloadV1Schema`, and store `commitment.proofCommitment` in `FuseConsole.tsx`.
  - **Done when:** Sandbox E2E `/api/zk/verify` -> `/api/sandbox` -> `POST /api/fuses` accepts `12802,0:1` and settles + trips cleanly.
  - **Verification:** `pnpm --filter fuse build && pnpm --filter @fuse/console build` + live HTTP E2E script exits 0.

- [x] **M4-T2: Build Operator Control Plane UI (`apps/console`)**
  - **What to do:** Build crisp technical Operator Console UI (dark telemetry aesthetic, zero generic template bloat):
    - Concordium Browser Wallet connect + Verify & Access ZK commitment binding **plus** a clearly labeled **Sandbox Operator Session** fallback
    - On-Chain `fuse-breaker` Contract Card (`<index, 0>`, live `is_active` badge, `ccdexplorer.io` link) + Live CIS-8004 Testnet Agent Inspector
    - Fuse Policy Creator + 1-Click Export for `fuse wrap -- <mcp-server>` & `claude_desktop_config.json`
    - Real-Time Budget & Velocity Telemetry + **1-Click ON-CHAIN KILL SWITCH (`kill_fuse`)** + **Anchor Audit Root On-Chain** + Step-Up Approve/Deny Queue + Reset
    - Interactive Live Attack Runner (Legitimate x402 Seller, Prompt-Injection Trap, Velocity Burst, Over-Budget) + EU AI Act Art. 12/14 Forensic Ledger viewer & JSON export
  - **Done when:** `next build` succeeds cleanly and all interactive flows work end-to-end in the browser under both Wallet and Sandbox modes.
  - **Verification:** `pnpm --filter @fuse/console build` exits 0; browser walkthrough of every panel shows zero console/500 errors.

- [x] **M4-T3: Restructure `apps/console` into `/` Landing, `/console` (Connect -> Agent/Human Setup -> Breaker Deck) & `/docs` per User Design Direction**
  - **What to do:** Replace direct dashboard root with a 3-route product architecture shaped to the user's explicit design direction:
    - `/` — Landing page (10s problem, breaker schematic, live `<13230, 0>` & x402 Testnet proof links, navigation to `/console` and `/docs`)
    - `/console` — Guided Login/Connect (Concordium Browser Wallet + Verify & Access ZK or Sandbox Operator) -> Fuse Setup (Agent vs. Human-Supervised Spend Policy) -> Live Breaker Control Deck, Attack Runner & Art. 12 Forensics
    - `/docs` — Clear, extensive in-app documentation (quickstart, `fuse wrap`, `fuse-mcp`, SDK, CLI, Concordium architecture, REST/x402 API, EU AI Act Art. 12/14 audit, Testnet contract & transaction proofs)
  - **Done when:** All three routes (`/`, `/console`, `/docs`) match user design direction, `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` pass, and live walkthrough confirms zero errors.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits 0; curl/browser check confirms `200` on `/`, `/console`, and `/docs`.

---

## Milestone 5: Exhaustive Adversarial, Wrapper E2E & Live Testnet Proofs

- [x] **M5-T1: Audit & finalize unit, registry & contract test suites (`tests/core.test.ts`, `tests/registry.test.ts`)**
  - **What to do:** Verify complete coverage across policy rules, velocity eviction, persistent JSON writes, CIS-8004/CIS-8 negative cases, ZK zero-PII, `FuseContractClient`, and Article 12 hash-chain tamper detection.
  - **Done when:** All unit/registry/contract tests pass with zero skipped assertions.
  - **Verification:** `pnpm vitest run tests/core.test.ts tests/registry.test.ts` passes 100%.

- [x] **M5-T2: Write & run 14-scenario adversarial suite (`tests/adversarial.test.ts`)**
  - **What to do:** Test full `FuseProxyEngine` + `FuseFacilitator` + `FuseContractClient` + `createFuseFetch` pipeline against all 14 adversarial scenarios:
    1. Indirect prompt-injection -> unverified `payTo` wallet (`TRIPPED`, frozen locally + on-chain)
    2. Spoofed `CIS-8004` token or revoked counterparty (`TRIPPED`)
    3. Tampered `Agent Card` SHA-256 hash mismatch (`TRIPPED`)
    4. Out-of-scope domain/path/method (`BLOCKED` default; `TRIPPED` when `tripOnScopeViolation: true`)
    5. Per-tx cap exceeded (`TRIPPED`)
    6. Total budget exceeded (`TRIPPED`)
    7. Velocity burst limit exceeded (`TRIPPED`)
    8. 10 parallel concurrent requests against 1-tx remaining budget (**strictly 1 settles, 9 rejected**, zero race condition)
    9. Step-up human approval pause (`202`), signed approve + `X-Fuse-Approval-Id` retry settlement, AND signed deny (`STEP_UP_DENIED`)
    10. 1-click Emergency Kill Switch (local + contract `Killed`) freezes calls immediately (`403 FUSE_TRIPPED_OR_KILLED`)
    11. Agent tries calling `/reset`, `/approve`, or `/deny` without human `OperatorSignature` -> rejected (`401/403`)
    12. Custody proof: agent SDK/MCP receives zero private keys & `/proxy/fetch` without valid `fuse_sk_...` is rejected (`401`)
    13. Single-byte mutation in Article 12 audit log caught by verifier
    14. Cross-origin `302` redirect from allowed origin to unverified origin blocked via `redirect: "manual"`
  - **Done when:** All 14 adversarial scenarios pass deterministically.
  - **Verification:** `pnpm vitest run tests/adversarial.test.ts` passes 100%.

- [x] **M5-T2b: Reject denied/consumed step-up approval retries with `403 BLOCKED` (`packages/fuse`)**
  - **What to do:** Add `'BLOCK'` action to `PaymentQuoteEvaluation`, return `{ allowed: false, action: 'BLOCK', reasonCode: 'STEP_UP_APPROVAL_DENIED' }` when `approval.status` is `'DENIED'` or `'CONSUMED'`, log a `'BLOCKED'` forensic event in `FuseProxyEngine`, and return `403` without tripping the fuse.
  - **Done when:** Retrying with a denied or consumed `approvalId` returns `403` `STEP_UP_APPROVAL_DENIED` deterministically.
  - **Verification:** `pnpm --filter fuse build && pnpm --filter fuse typecheck && pnpm vitest run tests/adversarial.test.ts` exits 0.

- [x] **M5-T3: Write & run Transparent MCP Wrapper + Native MCP E2E test (`tests/mcp-e2e.test.ts`)**
  - **What to do:** Spawn a real dummy upstream stdio MCP server wrapped by `fuse wrap` (`packages/fuse/dist/cli.js wrap -- ...`) AND test standalone `fuse-mcp` over stdio with `@modelcontextprotocol/sdk/client`: verify `tools/list` merges upstream + Fuse tools, upstream `tools/call` succeeds while active and is **hard-blocked** after `kill_fuse`, `fuse_verify_counterparty`, `fuse_fetch` (x402 settlement + injection trap trip), `fuse_request_override`, `fuse_status`, `fuse_list_events`, and `fuse_verify_audit_chain`.
  - **Done when:** Full spawned stdio wrapper & native MCP E2E suite passes 100%.
  - **Verification:** `pnpm vitest run tests/mcp-e2e.test.ts` passes 100%.

- [x] **M5-T4: Run live Concordium Testnet proofs & capture 3 `ccdexplorer.io` links (`tests/live-testnet.test.ts`)**
  - **What to do:** Execute `pnpm test:live` against Testnet capturing real finalized transaction hashes & `https://ccdexplorer.io/testnet/transaction/<txHash>` URLs for:
    1. Deployed `contracts/fuse-breaker` (`register_fuse` + `trip_fuse` / `kill_fuse` + `anchor_audit_root`)
    2. Live `agent-registry-mcp.concordium.com/mcp` (`verify_agent_card` + CIS-8 `agent_by_external_reference`)
    3. Finalized `@x402/concordium` sponsored settlement (`signatures.sender` + `signatures.sponsor`)
  - **Done when:** All 3 proof categories are finalized on Concordium Testnet and publicly visible on `ccdexplorer.io`.
  - **Verification:** `pnpm test:live` passes; every logged `ccdexplorer.io` URL resolves to a finalized transaction.

---

## Milestone 6: Single-Host Deployment & Hackathon Submission (Before Dec 9, 23:59 UTC)

- [x] **M6-T1: Deploy unified `apps/console` publicly on AWS EC2 (single persistent Node host)**
  - **What to do:** Deploy unified `apps/console` (Next.js + embedded Proxy, Facilitator, Agent Card, x402 Seller & Injection Trap) to AWS EC2 behind HTTPS (Caddy/Nginx) with `fuse_sk_...` auth, facilitator rate-limiting/seller allowlist, and capped demo budgets. Verify `fuse wrap` / MCP works against the public HTTPS URL.
  - **Done when:** Single public HTTPS URL serves Console, `/api/x402/agent-intel/...`, `/api/x402/injection-trap`, and Facilitator with zero split-deployment errors.
  - **Verification:** Live `curl` + `fuse fetch` against the public URL succeeds with a finalized testnet tx hash; unauthenticated `/api/proxy/fetch` returns `401`.

- [x] **M6-T2: Write `README.md`, Architecture Diagram, Concordium Components List, Mainnet Path & Pitch Slides**
  - **What to do:** Write crisp root `README.md` (10s problem, 3-component diagram, `fuse wrap` quickstart, Checkpoint 2 Concordium Components List, all 3 `ccdexplorer.io` proof links, GTM / Path to Mainnet for 75M CCD Grants) and concise pitch slides.
  - **Done when:** Fresh clone with zero `.env` secrets passes `cargo test && pnpm build && pnpm test`, and every claim matches verified outputs.
  - **Verification:** Clean build & offline test suite pass; all links in `README.md` resolve.

- [x] **M6-T3: Record <=3-minute Demo Video & Submit Checkpoint 2 on Encode Club**
  - **What to do:** Record a tight <=3-min video showing: (1) 10s problem, (2) agent wrapped with `fuse` hitting indirect prompt injection -> Counterparty Firewall trips & anchors on-chain `trip_fuse`, (3) legitimate verified CIS-8004 call -> gasless x402 sponsored settlement -> live `ccdexplorer.io` tx, (4) 1-click **On-Chain Kill Switch** (`kill_fuse`) immediately freezing wrapped MCP tools + EU AI Act Art. 12 export. Submit all 8 Checkpoint 2 fields on Encode Club before **Wed Dec 9, 2026 @ 23:59 UTC**.
  - **Done when:** Encode Club submission confirmation is visible with public GitHub repo, video, live URL, slides, and `ccdexplorer.io` links.
  - **Verification:** Incognito verification of all submitted public URLs + Encode portal receipt.

---

## Milestone 4 addendum

- [x] **M4-T4: Add clean first-time `/login` page (`apps/console`)**
  - **What to do:** Add `/login` (split layout: clean sign-in panel + halftone artwork). Two honest paths: **Continue with Concordium Wallet** (real `connectConcordiumWallet()`; shows a clear error + install link if the extension is missing) and **Try the sandbox** (demo operator, no wallet). Persist the choice in `sessionStorage` (`fuse.session`) via `src/lib/session.ts`; `/console` redirects to `/login` when no session exists and auto-reconnects the wallet when `mode === 'wallet'`. No passwords/emails (Concordium has no such auth).
  - **Done when:** `/login` renders on all screen sizes, both paths land on `/console`, and `/console` without a session redirects to `/login`.
  - **Verification:** `pnpm --filter @fuse/console typecheck` + `build` exit 0; `200` on `/login`; browser walkthrough of both paths.

- [x] **M4-T5: System-wide UI interaction, motion, reliability, ergonomics & typography craft upgrade**
  - **What to do:** Upgrade interaction feel, spring motion, state persistence/restoration, race-condition/optimistic reliability, ergonomics (Fitts's/Steering laws, hold-to-confirm hysteresis with pointer capture), optical/tabular typography, accessibility (`:focus-visible`, keyboard shortcuts, `aria-live`), and AI autonomy calibration across `globals.css`, `src/lib/ux.ts`, `FuseConsole.tsx`, `DocsPage.tsx`, `LandingPage.tsx`, `SiteNav.tsx`, and `LoginPage.tsx`.
  - **Done when:** All UI surfaces use shared spring/press/scroll/tabular primitives, console guards hold-to-stop with hysteresis + pointer capture, abort-guarded fetches prevent stale races, optimistic kill/approve updates work cleanly, and docs/console persist & restore state without hydration mismatch.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exit 0; production server returns HTTP `200` on `/`, `/login`, `/console`, and `/docs`.

---

## Milestone 7: Production Persistence, Auth, Custody, Alerts & EC2 Infra

- [x] **M7-T1: PostgreSQL Persistence Store (`packages/fuse`, `apps/console`)**
  - **What to do:** Add `pg` dependency to `packages/fuse`, implement `PostgresFuseStore extends MemoryFuseStore` in `packages/fuse/src/core/postgres-store.ts` with idempotent `fuse_guards`/`fuse_tasks` DDL and transactional upserts, and wire `DATABASE_URL` selection into `apps/console/src/lib/runtime.ts`.
  - **Done when:** `PostgresFuseStore` hydrates and persists guards/tasks across mocked or live Postgres instances, and `runtime.ts` exposes `storageMode: 'postgres' | 'json'`.
  - **Verification:** Unit test in `tests/production-infra.test.ts` + `pnpm --filter fuse-agent build && pnpm test`.

- [x] **M7-T2: Real-Time Webhook, Slack, Discord & Telegram Alert Dispatcher (`packages/fuse`)**
  - **What to do:** Create `packages/fuse/src/core/alerts.ts` (`AlertDispatcher`), add optional `alertWebhookUrl` to `FusePolicyV1Schema`, wire automatic alerts on `PENDING_HUMAN_APPROVAL`, `tripFuse`, and `killFuse` in `FuseProxyEngine`, and add `POST /fuses/:id/alerts/test` in `server.ts`.
  - **Done when:** Non-blocking webhook/Telegram alerts fire on critical breaker events and can be test-triggered via HTTP.
  - **Verification:** Unit tests in `tests/production-infra.test.ts` verifying payload formatting and timeout safety.

- [x] **M7-T3: Wallet-Scoped Session Auth & Per-Guard Encrypted Custody Vault (`packages/fuse`, `apps/console`)**
  - **What to do:** Create `packages/fuse/src/core/auth-custody.ts` (`SessionManager` challenge/HMAC token + `CustodyVault` AES-256-GCM keypair encryption), add `/api/auth/challenge`, `/api/auth/verify`, `/api/health`, and support `?owner=` filtering on `GET /fuses`.
  - **Done when:** Wallet challenge/verify issues signed `HttpOnly` session cookies, per-guard keypairs roundtrip with AES-256-GCM, and `/api/health` reports runtime/storage/contract health.
  - **Verification:** Unit tests in `tests/production-infra.test.ts` + `@fuse/console` typecheck & build exit 0.

- [x] **M7-T4: AWS EC2 Single-Host Deployment Package (`Dockerfile`, `docker-compose.yml`, `deploy/`)**
  - **What to do:** Author multi-stage `Dockerfile`, `docker-compose.yml` (`postgres:16-alpine` + `fuse` + `caddy:2-alpine`), `deploy/Caddyfile`, and `deploy/ec2-setup.sh` so a fresh Ubuntu 24.04 EC2 instance can run persistent Fuse + Postgres behind automatic HTTPS.
  - **Done when:** Deployment manifests match Next.js + Postgres + Caddy production configuration cleanly.
  - **Verification:** File inspection + `@fuse/console` production build succeeds cleanly.

- [x] **M7-T5: Zero-Friction Agent Onboarding (`npx fuse-agent` Auto-Installer, Browser Pairing & Remote `/api/mcp`)**
  - **What to do:** Add bare `npx fuse-agent` / `fuse-agent install` CLI auto-detector (Claude Desktop, Cursor, Windsurf, Claude Code) with browser pairing flow (`/api/pair/start`, `/api/pair/[code]`, `/api/pair/[code]/approve`), Remote Streamable HTTP JSON-RPC MCP endpoint (`/api/mcp`), and update `LandingPage.tsx` (`npx fuse-agent`) + `FuseConsole.tsx` (`?pair=` approval banner + 1-Command Install / Remote MCP URL / Code SDK Connect AI tabs).
  - **Done when:** `npx fuse-agent` / `install` writes valid `mcpServers` configs cleanly, `/api/mcp` serves MCP `tools/list` & `tools/call`, `/api/pair/*` pairs CLI with Console, and all tests/builds pass live on EC2.
  - **Verification:** `pnpm --filter fuse-agent build && pnpm test && pnpm --filter @fuse/console build` exit `0`, plus live `GET/POST https://app.fuse.rent/api/mcp` and `POST https://app.fuse.rent/api/pair/start` return `200`.

- [x] **M7-T6: Zero-Wallet Public Verifier & Incident Report (`/verify` + `GET /api/verify`)**
  - **What to do:** Create a no-login public verification endpoint (`GET /api/verify`) and UI (`apps/console/src/app/verify/page.tsx`, `VerifyPage.tsx`) allowing judges and third-party auditors to inspect live `<13230, 0>` on-chain breaker state, verify Ed25519 hash-chained audit logs against the on-chain root, run live CIS-8004 Counterparty Firewall checks, and export signed incident reports as JSON without installing a wallet.
  - **Done when:** `/verify` renders cleanly, loads live Testnet contract + registry + audit proof data, and links from `SiteNav`.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exit `0`, and live `GET https://app.fuse.rent/api/verify` returns `200`.

- [x] **M7-T7: Refresh root `README.md` with Fuse logo hero and plain-English guide (`README.md`)**
  - **What to do:** Rewrite root `README.md` to match the requested centered logo + clean badge header layout using `./apps/console/public/logo.png`, plain-English problem/workflow explanation, 30-second `npx fuse-agent` quickstart, and verified Concordium Testnet proof links.
  - **Done when:** Root `README.md` renders cleanly with verified local asset path (`./apps/console/public/logo.png`), accurate versions/counts (`node >=20`, `46` vitest tests, `fuse-agent@0.1.8`, `<13230, 0>`), and passes link/content check.
  - **Verification:** Inspect `README.md`, confirm `./apps/console/public/logo.png` exists and all test/proof claims match verified command outputs, and push to `origin/main`.

- [x] **M7-T8: Add `BroadcastChannel` cross-tab sync & temporary pairing tab close after approval (`apps/console`)**
  - **What to do:** Broadcast `PAIR_APPROVED` over `BroadcastChannel('fuse_console_sync')` (with `localStorage` fallback) whenever pairing is approved in `FuseConsole.tsx`, auto-refresh guards in any already-open Console tab, and attempt `window.close()` after 3s with a clear "You can close this tab" message on the `?pair=` tab.
  - **Done when:** Approving `?pair=...` updates any already-open Console tab automatically without reload, and the console builds with zero errors.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits `0`, deployed to EC2, and verified live on `https://app.fuse.rent/api/health`.

- [x] **M7-T9: Add 1-click API key generation/rotation endpoint & UI controls (`apps/console`)**
  - **What to do:** Add `POST /api/fuses/[id]/api-key` (authenticated by wallet session cookie matching `principalAccount` or sandbox principal) calling `runtime.store.rotateApiKey(fuseId)`, add a `Generate New Key` / `Create Key` button in **Connect AI → Your Guard Key**, and replace the misleading `"Create a guard first"` message in **Test Attacks** when a guard is selected without a cached key with a 1-click **Generate API Key** button (+ manual paste option).
  - **Done when:** Logged-in users can generate or rotate a `fuse_sk_...` key for any owned guard from **Connect AI** or **Test Attacks**, copy it, and run tests immediately without creating a brand-new guard.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits `0`, deployed to EC2, and unauthenticated `POST /api/fuses/<id>/api-key` returns `401`.

- [x] **M7-T10: Replace overlapping collapsed sidebar toggle with hover-swap over Fuse logo (`apps/console`)**
  - **What to do:** In `FuseConsole.tsx` collapsed sidebar header, show only the Fuse logo by default and swap smoothly to the expand-sidebar icon (`PanelLeftOpen`) on hover/focus instead of overlapping the logo corner.
  - **Done when:** Collapsed sidebar displays a clean centered logo that swaps to expand on hover with zero overlapping border/icon.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits `0`, deployed to EC2, and verified live.

- [x] **M7-T11: ~~Build interactive & PDF-printable Fuse-themed 7-slide pitch deck (`/deck`)~~ — withdrawn**
  - Removed at the owner's request: the deck was never meant to be public. `apps/console/src/app/deck`, `apps/console/src/components/DeckPage.tsx`, the deck print styles, and every link to it have been deleted from the repository and the deployment.

- [x] **M7-T12: Remove Sandbox Mode fallback in `FuseConsole` & hydrate wallet session on reload (`apps/console`)**
  - **What to do:** Hydrate `walletAccount` and `sessionMode: 'wallet'` immediately from `readSession()` on mount, silently reconnect `walletProvider` without popping a ZK proof or reverting to `Sandbox Mode` on reload, and replace the `"Sandbox Mode"` sidebar footer button with `"Connect Wallet"`.
  - **Done when:** Reloading `/console` after wallet login preserves the connected wallet address in the sidebar footer instead of reverting to `"Sandbox Mode"`, including wallets connected from inside the console (session is persisted via `writeSession`).
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits `0`, deployed to EC2, and verified live on `https://app.fuse.rent`.

---

## Milestone 8: Multi-Agent Guard Isolation & 1-Key CLI Sign-In

- [x] **M8-T1: Per-client API keys, explicit guard picker on pairing, and 1-key (`fuse_sk_...`) CLI sign-in (`packages/fuse`, `apps/console`)**
  - **What to do:**
    1. Add `keyHash?: string` on `LinkedClientRecord` plus `issueClientApiKey()` and `findFuseByApiKey()` on `FuseStateStore` / `MemoryFuseStore` so sharing a guard across multiple AI clients issues per-client keys without invalidating already-linked clients, and `authenticateApiKey()` accepts both primary `apiKeyHash` and per-client `keyHash`.
    2. Update `POST /api/pair/[code]/approve` to issue per-client keys via `issueClientApiKey` (preserving existing linked clients), and add `POST /api/fuses/resolve-key` to resolve `{ apiKey }` (`fuse_sk_...`) to `{ fuseId, status, linkedClients }`.
    3. Update `FuseConsole.tsx` pairing banner with an explicit guard selector (`Share existing guard` vs `+ New Guard for <client>`) and display linked client names clearly in the sidebar `Your Guards` list.
    4. Update `packages/fuse/src/cli/bin.ts` so `fuse-agent install` offers both **Browser pairing** and **Paste API key (`fuse_sk_...`)** (plus `--api-key fuse_sk_...`), strictly rejects 64-char hex Guard IDs with a clear hint, never silently copies another client's guard onto a newly selected client, and makes `status` list all linked clients when multiple clients are configured.
  - **Done when:** Unit & CLI tests pass for per-client keys, `/api/fuses/resolve-key`, prefix validation, and multi-client separation; `fuse-agent` & `@fuse/console` build cleanly.
  - **Verification:** `npx pnpm@latest --filter fuse-agent build && npx pnpm@latest --filter fuse-agent typecheck && npx pnpm@latest test && npx pnpm@latest --filter @fuse/console typecheck && npx pnpm@latest --filter @fuse/console build` exits `0`.

- [x] **M8-T2: Declutter root `README.md` into a concise, Concordium-first guide (`README.md`)**
  - **What to do:** Replace the repetitive 251-line README with a crisp, scannable, Concordium-first layout (~115 lines) preserving every verified Concordium Testnet proof link, accurate `48 passing` + `0.2.1` badges, and the new `0.2.1` CLI flows.
  - **Done when:** `README.md` leads clearly with Concordium, removes duplicate sections and dense table paragraphs, and matches verified test/npm/contract facts.
  - **Verification:** Inspect `README.md`, confirm referenced paths exist, commit, and push to `origin/main`.

- [x] **M8-T3: Optimize all `apps/console` pages for mobile & multi-viewport viewing (`apps/console`)**
  - **What to do:** Audit and fix mobile/tablet responsiveness across `globals.css`, `SiteNav`, `SiteFooter`, `LandingPage`, `LoginPage`, `FuseConsole`, `VerifyPage`, `DocsPage`, `Changelog`, and legal pages — eliminating horizontal overflow, fixing mobile bottom-nav clearance and toast widths, making tables/code blocks scroll cleanly inside their containers, and ensuring comfortable touch targets & fluid typography from `360px` to ultrawide.
  - **Done when:** All pages build cleanly with zero TypeScript errors, zero unintended horizontal overflow patterns, and mobile-safe layout/spacing across every route.
  - **Verification:** `npx --yes pnpm@latest --filter @fuse/console typecheck && npx --yes pnpm@latest --filter @fuse/console build` exits `0`, deployed to EC2, and verified live on `https://app.fuse.rent`.
