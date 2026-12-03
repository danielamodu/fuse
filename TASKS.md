# Fuse — Ordered Implementation Tasks

> **Rule:** Work strictly in milestone order unless a dependency explicitly unblocks parallel work. Never mark a task `[x]` until its **Done when** criteria and **Verification** command/check pass.

---

## Milestone 0: Workspace Cleanup & Environment Verification

- [x] **M0-T0: Clean premature `mandategate` scaffold, align workspace to `@fuse/*`, and initialize git repo**
  - **What to do:** Remove premature `apps/web` and `packages/{core,facilitator,middleware,agent-sdk,mcp-server,cli}` manifests/partial files from the earlier naming pass; initialize clean `packages/{core,facilitator,proxy,agent-sdk,mcp-server,cli}` and `apps/console` manifests with `@fuse/*` naming and run `pnpm install`; initialize git (`main` branch), connect `origin` (`https://github.com/danielamodu/fuse.git`), commit the planning docs + clean `@fuse/*` workspace scaffold, and push to `origin/main`.
  - **Done when:** All 7 workspace packages resolve cleanly with zero `@mandategate/*` references remaining in workspace/config files, and `origin/main` has the initial commit.
  - **Verification:** `rg "mandategate" packages apps package.json .env.example` returns 0 matches; `pnpm install --no-frozen-lockfile` exits 0; `git status` is clean and `git log -1` is pushed to `origin/main`.

- [x] **M0-T1: Probe live Concordium Testnet endpoints & verify SDK assumptions**
  - **What to do:** Write a small diagnostic check (or test script in M5) confirming live reachability of `https://agent-registry-mcp.concordium.com/mcp` (`contract_info`, `list_agents`), `grpc.testnet.concordium.com:20000`, and inspect `@concordium/web-sdk` V1 transaction & account info exports. Confirm whether test `USDR` PLT is active on testnet or if `CCD` should be primary with `USDR` supported.
  - **Done when:** Exact testnet asset support (`USDR` PLT status and `CCD` microCCD config) and live `list_agents` sample output are confirmed and recorded in `DECISIONS.md`.
  - **Verification:** Command querying `agent-registry-mcp.concordium.com/mcp` (`list_agents` on `testnet`) and gRPC `getConsensusInfo` exits 0 and prints live testnet block/registry data.

- [ ] **M0-T2: Verify Encode Club Checkpoint 2 submission eligibility & Concordium Testnet wallets**
  - **What to do:** Confirm Encode Club portal accepts new project creation for Checkpoint 2 despite Checkpoint 1 deadline having passed; create/fund 3 Concordium Testnet accounts (Human Operator, Agent Custody Sender, Sponsor Fee-Payer) via Concordium Wallet / faucet; register at least 1 test agent + 1 seller agent on Testnet CIS-8004 (`<12802,0>`) with a Seller Agent Card JSON hosted at a stable public HTTPS URL (e.g., public repo raw GitHub URL, later mirrored at `apps/console` `/api/well-known/agent-card/[id]`); and create at least 1 CIS-8 external key binding example on `<12801,0>`.
  - **Done when:** Testnet accounts have test CCD (and USDR if available), `.env` is populated locally (gitignored), `agent_by_token_address` + `check_badge` + `verify_agent_card` return `active: true`, `valid: true`, `match: true`, and `agent_by_external_reference` resolves the CIS-8 example.
  - **Verification:** MCP calls to `check_badge`, `verify_agent_card` on our registered seller token address, and `agent_by_external_reference` on our CIS-8 binding return valid/matched results on `testnet`.

---

## Milestone 1: `@fuse/core` — Policy, Velocity, Registry, ZK Anchor & Forensics

- [ ] **M1-T1: Implement `@fuse/core` types & canonical Ed25519 / Concordium crypto (`src/types.ts`, `src/crypto.ts`)**
  - **What to do:** Define Zod schemas (`FusePolicyV1` including `tripOnScopeViolation` defaulting to `false` and optional `vaultedCredentials`, `VaultedCredentialBinding`, `SignedFusePolicyV1`, `OperatorSignature` tagged union supporting `ed25519` and Concordium `concordium-account`, `FuseRuntimeState`, `FuseForensicEventV1`, `HumanZkCommitment`, `PendingApprovalRequest`) and deterministic `canonicalJson`, `sha256Hex`, Ed25519 keygen/seed-derivation/sign/verify, Concordium `AccountTransactionSignature` verification helper (`@concordium/web-sdk`), `generateFuseApiKey()` (`fuse_sk_...`) + `hashApiKey()`, AES-256-GCM `encryptSecret` / `decryptSecret` / `scrubSecretsFromText`, and base64url helpers.
  - **Done when:** `packages/core/src/types.ts` and `crypto.ts` compile under `tsc --noEmit` with zero `any` types.
  - **Verification:** `pnpm --filter @fuse/core typecheck` exits 0.

- [ ] **M1-T2: Implement Fuse Policy evaluator, Credential Vault & atomic budget/velocity store (`src/policy.ts`, `src/vault.ts`, `src/state-store.ts`)**
  - **What to do:** Implement `issueFusePolicy`, `verifyFusePolicySignature`, `evaluatePreRequest` (`BLOCKED` default vs `TRIPPED` when `tripOnScopeViolation: true`), `evaluatePaymentQuote`, `CredentialVault` (AES-256-GCM encrypted upstream API key vault strictly bound to `targetOrigin` + `allowedMethods` with `resolveHeadersForRequest()` and `scrubResponse()`), and `FuseStateStore` (`MemoryFuseStore` + `JsonFileFuseStore` with Windows-safe `EPERM`/`EBUSY` rename retry) with mutex-serialized atomic `reserveBudgetAndVelocity()`, `markSettlementPending()`, `commitSettlement()`, `rollbackReservation()`, `tripFuse()`, `killFuse()`, `resetFuse()`, `authenticateAgentKey()`, and step-up approval state (`createPendingApproval`, `approvePendingApproval`, `denyPendingApproval`, `consumeApprovedApproval`). Persist rolling velocity history across restarts and enforce signed human operator authorization (`OperatorSignature` + replay-proof nonce/timestamp) on `kill`/`reset`/`approve`/`deny`. Configure `vitest.config.ts` so default `pnpm test` excludes `tests/live-testnet.test.ts` (run separately via `pnpm test:live`), and create initial unit, vault, & concurrency tests in `tests/core.test.ts`.
  - **Done when:** Concurrent calls cannot exceed `maxTotalBudget` or `velocityWindow` caps, vaulted secrets only inject on exact origin+method match, velocity history persists to JSON cleanly, any tripped/killed state fails closed immediately, and `pnpm test` runs offline tests without requiring `.env` secrets.
  - **Verification:** `pnpm vitest run tests/core.test.ts` passes all policy, vault, persistence, and concurrency race assertions.

- [ ] **M1-T3: Implement CIS-8004 & CIS-8 Counterparty Firewall (`src/registry.ts`)**
  - **What to do:** Probe exact input/output schemas on `https://agent-registry-mcp.concordium.com/mcp` for `agent_of`, `check_account_badges`, `get_agent_wallet`, `agent_by_token_address`, `verify_agent_card`, and `agent_by_external_reference`, then implement `ConcordiumRegistryClient` using those verified tools (`check_badge`, `agent_by_token_address`, `verify_agent_card`, `agent_by_external_reference`, `agent_of`, `check_account_badges`, `get_agent_wallet`, `list_agents`) with exponential-backoff retry and fail-closed error handling, plus `verifyCounterparty()` checking: active status, Verified by Concordium badge, Agent Card SHA-256 integrity (`match === true`), `expectedOrigin` alignment against Agent Card endpoints when present, CIS-8 external key binding when provided, and `payTo` address binding to `get_agent_wallet` or `owner`. Add short TTL cache with `bypassCache` option. Create `tests/registry.test.ts`.
  - **Done when:** Unregistered, revoked, card-tampered, origin-mismatched, or `payTo`-mismatched counterparties deterministically return `{ allowed: false, reasonCode }`.
  - **Verification:** `pnpm vitest run tests/registry.test.ts` passes all mocked negative counterparty cases and live registry lookup checks.

- [ ] **M1-T4: Implement Concordium ZK Policy Anchor & EU AI Act Art. 12/14 Forensics (`src/zk-anchor.ts`, `src/forensics.ts`, `src/index.ts`)**
  - **What to do:** Implement `HumanZkCommitment` creation/verification (integrating Concordium Browser Wallet / Verify & Access statement descriptors with optional `CONCORDIUM_VERIFIER_URL` verification, storing zero PII) and `ForensicLedger` with hash-chained Ed25519-signed events, `verifyChain()`, and `exportArticle12Bundle()`. Export everything cleanly from `src/index.ts` and add ZK zero-PII & forensic tamper tests to `tests/core.test.ts`.
  - **Done when:** `@fuse/core` builds cleanly (`tsup`) and `verifyChain()` catches any single-byte mutation in an exported bundle.
  - **Verification:** `pnpm --filter @fuse/core build && pnpm --filter @fuse/core typecheck && pnpm vitest run tests/core.test.ts` exits 0.

---

## Milestone 2: `@fuse/facilitator` & `@fuse/proxy` — Settlement & Circuit Breaker

- [ ] **M2-T1: Implement `@fuse/facilitator` Concordium x402 V2 Server (`packages/facilitator`)**
  - **What to do:** Wrap `@x402/concordium/exact/facilitator` and `toConcordiumFacilitatorSigner` in a Hono app exposing `GET /health`, `GET /supported`, `POST /verify`, and `POST /settle`, with a serialized sponsor nonce mutex queue and configurable IP rate-limiting + seller `payTo` allowlist for public demo abuse protection. Support both `testnet` mode (real `grpc.testnet.concordium.com:20000` submission + finalization wait + `https://ccdexplorer.io/testnet/transaction/<txHash>`) and `local-test` mode (explicitly labeled `mode: "local-test"` for CI tests). Create `tests/facilitator.test.ts`.
  - **Done when:** `GET /supported` returns Concordium Testnet `exact` scheme metadata and `POST /verify` + `POST /settle` work end-to-end in `local-test` mode (and `testnet` mode when sponsor env vars are set).
  - **Verification:** `pnpm --filter @fuse/facilitator build && pnpm --filter @fuse/facilitator typecheck && pnpm vitest run tests/facilitator.test.ts` exits 0.

- [ ] **M2-T2: Implement `@fuse/proxy` Custody-Isolated Signing, Credential Vault & Circuit-Breaker Engine (`packages/proxy`)**
  - **What to do:** Implement `FuseProxyEngine` and Hono HTTP server:
    - Agent plane (requiring `Authorization: Bearer fuse_sk_...`): `POST /proxy/fetch`, `GET /fuses/:id/status`, `GET /fuses/:id/audit`, `GET /fuses/:id/approvals/:approvalId`.
    - Operator plane (requiring `OperatorSignature` + replay-proof nonce/timestamp): `GET /fuses`, `GET /fuses/:id`, `POST /fuses`, `POST /fuses/:id/kill`, `POST /fuses/:id/reset`, `POST /fuses/:id/approve/:approvalId`, `POST /fuses/:id/deny/:approvalId`.
    - Enforce `CredentialVault` header injection only on exact `targetOrigin` + `allowedMethods` match (stripping secrets before any redirect check) + response secret scrubbing, `redirect: "manual"` on outbound `fetch` to block/re-validate `3xx` cross-origin redirects, `@x402/concordium/exact/client` (`ExactConcordiumScheme`) with an **account-level nonce/signing queue**, write-ahead settlement tracking, pre-flight scope (`BLOCKED` default, `TRIPPED` if `tripOnScopeViolation`), CIS-8004/CIS-8 counterparty firewall, `202 Accepted` step-up queue (`X-Fuse-Approval-Id` retry consume + `deny` logging `STEP_UP_DENIED`), atomic budget/velocity reservation, rollback on pre-broadcast error, and Article 12 forensic logging. Create `tests/proxy-smoke.test.ts`.
  - **Done when:** Agent callers never see Concordium private keys or vaulted upstream API keys and cannot call `/proxy/fetch` without a valid `fuse_sk_...` key; any counterparty mismatch, over-cap, or velocity spike trips the fuse (`TRIPPED`), freezes subsequent calls, and records a signed forensic event.
  - **Verification:** `pnpm --filter @fuse/proxy build && pnpm --filter @fuse/proxy typecheck && pnpm vitest run tests/proxy-smoke.test.ts` exits 0.

---

## Milestone 3: Agent Plugins — `@fuse/agent-sdk`, `@fuse/mcp-server`, `@fuse/cli`

- [ ] **M3-T1: Implement `@fuse/agent-sdk` (`packages/agent-sdk`)**
  - **What to do:** Build `createFuseFetch({ proxyUrl, fuseId, apiKey })`, `FuseClient` (status, counterparty check, audit verification, approval status polling + `X-Fuse-Approval-Id` retry), and ready-to-use plugin adapters for **Vercel AI SDK**, **LangChain**, and **OpenAI Agents / function-calling** schemas. Create `tests/agent-sdk.test.ts`.
  - **Done when:** An agent script using `createFuseFetch` or a plugin adapter authenticates via `fuse_sk_...`, calls free/API-key-injected URLs (`200`), settles a verified x402 endpoint (`200` + receipt), handles `202` step-up overrides, and receives structured trip/block errors without holding any private key or upstream secret.
  - **Verification:** `pnpm --filter @fuse/agent-sdk build && pnpm --filter @fuse/agent-sdk typecheck && pnpm vitest run tests/agent-sdk.test.ts` exits 0.

- [ ] **M3-T2: Implement `@fuse/mcp-server` (`packages/mcp-server`)**
  - **What to do:** Implement stdio MCP server (`@modelcontextprotocol/sdk`) exposing all 6 tools (`fuse_fetch`, `fuse_status`, `fuse_verify_counterparty`, `fuse_list_events`, `fuse_verify_audit_chain`, `fuse_request_override`), plus `claude_desktop_config.json` / Cursor config helper. Add initial stdio smoke test in `tests/mcp-smoke.test.ts`.
  - **Done when:** Compiled `dist/bin.js` starts over stdio, responds to `tools/list` with all 6 tools, and executes `fuse_fetch` against a live Fuse Proxy.
  - **Verification:** `pnpm --filter @fuse/mcp-server build && pnpm --filter @fuse/mcp-server typecheck && pnpm vitest run tests/mcp-smoke.test.ts` exits 0.

- [ ] **M3-T3: Implement `@fuse/cli` (`packages/cli`)**
  - **What to do:** Build `fuse` CLI commands: `agent verify`, `policy create`, `policy inspect`, `kill`, `reset`, `fetch`, `audit export`, `audit verify`, `mcp config`. Add CLI command smoke test in `tests/cli-smoke.test.ts`.
  - **Done when:** Every CLI subcommand runs via `node packages/cli/dist/bin.js` and passes smoke checks against a local-test proxy/registry.
  - **Verification:** `pnpm --filter @fuse/cli build && pnpm --filter @fuse/cli typecheck && node packages/cli/dist/bin.js mcp config && pnpm vitest run tests/cli-smoke.test.ts` exits 0.

---

## Milestone 4: `apps/console` — Operator Console & Real Protected Target + Injection Testbed

- [ ] **M4-T1: Implement real live x402 Protected API, Agent Card Endpoint & Adversarial Injection Trap in `apps/console`**
  - **What to do:** Configure `serverExternalPackages` in `apps/console/next.config.*` for `@concordium/web-sdk` and `@x402/concordium`, and build real Next.js API routes:
    - `GET /api/well-known/agent-card/[id]` (serves our Seller Agent Card JSON with deterministic SHA-256 matching our CIS-8004 registration)
    - `GET /api/x402/agent-intel/[tokenAddress]` (legitimate CIS-8004 registered seller guarded by `@x402/concordium/exact/server` returning live Concordium Testnet agent & card integrity intel for micro-payment)
    - `POST /api/x402/injection-trap` (real HTTP `402` endpoint simulating an indirect prompt-injection attack returning an unverified attacker `payTo` address / tampered Agent Card URI to prove Fuse's Counterparty Firewall trips on live HTTP traffic)
    - Stateless BFF Control Plane API routes (`/api/fuses/*`, `/api/registry/*`, `/api/zk/verify`, `/api/facilitator/*`) forwarding to persistent `FUSE_PROXY_URL` / `FUSE_FACILITATOR_URL` (or running unified in-process on a persistent Node host).
  - **Done when:** `curl -i` to `/api/x402/agent-intel/...` and `/api/x402/injection-trap` returns valid x402 v2 `402` responses with `PAYMENT-REQUIRED` headers, and `/api/well-known/agent-card/...` serves matching JSON.
  - **Verification:** `pnpm --filter @fuse/console typecheck && pnpm --filter @fuse/console build` exits 0; `curl -i` smoke checks against running Next.js server confirm `402` + `PAYMENT-REQUIRED` and `200` Agent Card JSON.

- [ ] **M4-T2: Build Operator Control Plane UI (`apps/console`)**
  - **What to do:** Build crisp, technical Operator Console UI (dark telemetry aesthetic, zero generic template bloat):
    - Concordium Browser Wallet connect + Verify & Access ZK commitment binding **plus** a clearly labeled **Sandbox Operator Session** fallback so judges without the wallet extension can test every control flow
    - Live CIS-8004 Testnet Agent Inspector
    - Fuse Policy Creator + 1-Click MCP Config (`claude_desktop_config.json` / Cursor)
    - Live Budget & Velocity Telemetry + **1-Click Emergency Kill Switch** + Step-Up Approval/Deny Queue + Fuse Reset
    - Interactive Live Agent Runner (executes real Fuse Proxy calls against legitimate x402 Seller, Injection Trap, Velocity Burst, and Over-Budget scenarios)
    - EU AI Act Article 12/14 Forensic Ledger viewer + tamper verifier + JSON export + clickable `ccdexplorer.io` tx links
  - **Done when:** `next build` succeeds cleanly and all interactive flows work in the browser against real backend routes under both Concordium Wallet and Sandbox Operator Session modes.
  - **Verification:** `pnpm --filter @fuse/console build` exits 0; browser walkthrough of all console panels (using Sandbox Session + live API routes) shows zero console/500 errors.

---

## Milestone 5: Exhaustive Test Suite & Live Concordium Testnet Proofs

- [ ] **M5-T1: Audit & complete unit + forensic test suite (`tests/core.test.ts`, `tests/registry.test.ts`)**
  - **What to do:** Audit and expand `tests/core.test.ts` and `tests/registry.test.ts` to ensure complete coverage of canonical JSON, Ed25519 + Concordium `AccountTransactionSignature` verification, origin/path/method globbing (`BLOCKED` vs `tripOnScopeViolation`), rolling velocity window eviction, atomic concurrent reservations, ZK commitment zero-PII guarantees, registry retry/fail-closed behavior, `expectedOrigin` checks, and Article 12 hash-chain tamper detection.
  - **Done when:** All tests in `tests/core.test.ts` and `tests/registry.test.ts` pass with zero skipped assertions.
  - **Verification:** `pnpm vitest run tests/core.test.ts tests/registry.test.ts` passes 100%.

- [ ] **M5-T2: Write & run 15-scenario adversarial suite (`tests/adversarial.test.ts`)**
  - **What to do:** Test the full `@fuse/proxy` + `@fuse/facilitator` + `@fuse/agent-sdk` pipeline against adversarial scenarios:
    1. Indirect prompt-injection -> unverified `payTo` wallet (`TRIPPED`, frozen)
    2. Spoofed `CIS-8004` token or revoked counterparty (`TRIPPED`)
    3. Tampered `Agent Card` SHA-256 hash mismatch (`TRIPPED`)
    4. Out-of-scope domain/path/method (`BLOCKED` by default; `TRIPPED` when `tripOnScopeViolation: true`)
    5. Per-tx cap exceeded (`TRIPPED`)
    6. Total budget exceeded (`TRIPPED`)
    7. Velocity burst limit exceeded (`TRIPPED`)
    8. 10 parallel concurrent requests against 1-tx remaining budget (**strictly 1 settles, 9 rejected**, zero race condition)
    9. Step-up human approval pause (`202`), signed approve + `X-Fuse-Approval-Id` retry settlement, AND signed deny (`STEP_UP_DENIED`)
    10. 1-click Emergency Kill Switch mid-session (`403 FUSE_TRIPPED_OR_KILLED`)
    11. Agent tries calling `/reset`, `/approve`, or `/deny` without human `OperatorSignature` -> rejected (`401/403`)
    12. Custody proof: agent SDK/MCP receives zero private keys & `/proxy/fetch` without valid `fuse_sk_...` key is rejected (`401`)
    13. Single-byte mutation in Article 12 audit log caught by verifier
    14. Cross-origin `302` redirect from an allowed origin to an unverified origin blocked via `redirect: "manual"`
    15. Vaulted upstream API key exfiltration & forbidden-method test: agent calls allowed origin with `GET` (key injected cleanly, echoed secret scrubbed from response), attempts `DELETE` (rejected), attempts redirect/wrong-origin secret exfiltration (never injected, blocked)
  - **Done when:** All 15 adversarial scenarios pass deterministically.
  - **Verification:** `pnpm vitest run tests/adversarial.test.ts` passes 100%.

- [ ] **M5-T3: Write & run spawned stdio MCP E2E test (`tests/mcp-e2e.test.ts`)**
  - **What to do:** Spawn compiled `packages/mcp-server/dist/bin.js` over stdio, connect real MCP Client (`@modelcontextprotocol/sdk/client`), test `tools/list` (all 6 tools), `fuse_verify_counterparty`, `fuse_fetch` against free + legitimate x402 settlement, `fuse_request_override` on a `202` step-up flow, `fuse_fetch` against injection trap (trips fuse), `fuse_status`, `fuse_list_events`, and `fuse_verify_audit_chain`.
  - **Done when:** Full MCP stdio session exercises all 6 tools end-to-end against real HTTP servers.
  - **Verification:** `pnpm vitest run tests/mcp-e2e.test.ts` passes 100%.

- [ ] **M5-T4: Run live Concordium Testnet integration & capture real `ccdexplorer.io` proofs (`tests/live-testnet.test.ts`)**
  - **What to do:** Execute live tests (`pnpm test:live`) against `agent-registry-mcp.concordium.com/mcp` (including CIS-8004 `verify_agent_card` + CIS-8 `agent_by_external_reference`), `grpc.testnet.concordium.com:20000`, and settle at least one real sponsored x402 transaction on Concordium Testnet via our Fuse Proxy + Facilitator. Record exact tx hash(es) and `https://ccdexplorer.io/testnet/transaction/<txHash>` URL(s).
  - **Done when:** Live transaction is finalized on Concordium Testnet, CIS-8 external binding resolves, and tx is verifiable on `ccdexplorer.io`.
  - **Verification:** `pnpm test:live` passes; opening the logged `ccdexplorer.io` URL shows a finalized sponsored transaction.

---

## Milestone 6: Deployment & Hackathon Submission Package (Before Dec 9, 23:59 UTC)

- [ ] **M6-T1: Deploy live Console, Facilitator & Protected Endpoints publicly**
  - **What to do:** Deploy `apps/console` and persistent `@fuse/proxy` + `@fuse/facilitator` (either unified persistent Node host or Vercel BFF + Render/Railway/Fly persistent backend) to public HTTPS URLs with `agentToken` auth, facilitator rate-limiting/seller allowlist, and capped demo budgets enabled. Verify MCP server works against the public URL.
  - **Done when:** Public HTTPS URL serves the Console, `/api/x402/agent-intel/...` returns live `402`, and a live settlement + trip both work against production URLs without exposing sponsor funds to abuse.
  - **Verification:** Live `curl` + CLI `fuse fetch` against the deployed HTTPS URL succeeds and returns a finalized testnet tx hash; unauthenticated `/proxy/fetch` returns `401`.

- [ ] **M6-T2: Write `README.md`, Architecture Diagram, Concordium Components List, Mainnet Path & Pitch Slides**
  - **What to do:** Write crisp root `README.md` (10s problem, architecture diagram, quickstart, MCP setup, explicit Checkpoint 2 Concordium Components List, proof artifacts, GTM / Path to Mainnet for 75M CCD Grants) and concise pitch slides.
  - **Done when:** Every claim in `README.md` matches verified repo tests and live URLs.
  - **Verification:** Fresh clone with zero `.env` secrets passes `pnpm build && pnpm test` (offline/local-test suite), and every link in `README.md` resolves.

- [ ] **M6-T3: Record <=3-minute Demo Video & Submit Checkpoint 2 on Encode Club**
  - **What to do:** Record a tight <=3-min video showing: (1) 10s problem, (2) agent attempting prompt-injected payment -> Fuse Counterparty Firewall trips & freezes, (3) legitimate verified CIS-8004 call -> gasless x402 sponsored settlement -> live CCDExplorer tx, (4) 1-click Kill Switch + EU AI Act Art. 12 export. Submit all 8 Checkpoint 2 fields on Encode Club before **Wed Dec 9, 2026 @ 23:59 UTC**.
  - **Done when:** Encode Club submission confirmation is visible in the portal with public GitHub repo, video, live URL, slides, and CCDExplorer link.
  - **Verification:** Check Encode portal submission receipt & verify all submitted URLs in an incognito browser window.
