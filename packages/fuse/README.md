# fuse-agent

**Cryptographic circuit breakers, spend-policy proxy, CIS-8004 counterparty firewall, and sponsored `@x402/concordium` custody settlement for autonomous AI agents.**

- **Website:** [fuse.rent](https://fuse.rent)
- **Operator Console:** [app.fuse.rent](https://app.fuse.rent)
- **Documentation:** [docs.fuse.rent](https://docs.fuse.rent)
- **Concordium Testnet Contract:** `<13230, 0>` ([ccdexplorer.io](https://ccdexplorer.io/testnet/contract/13230/0))

---

## Install

```bash
npm install fuse-agent
```

## Wrap Any MCP Server (Claude, Cursor, Playwright)

Fuse interposes stdio MCP traffic without changing your prompts or upstream tools. If the human flips the Kill Switch on Concordium `<13230, 0>`, wrapped tools stop executing immediately.

```bash
npx fuse-agent install   # opens browser pairing with your Concordium Wallet
npx fuse-agent wrap -- npx -y @modelcontextprotocol/server-filesystem .
```

The guard credentials are issued through the browser pairing flow (`npx fuse-agent install`) and written into your AI client's MCP config automatically.

`npx fuse-agent install` writes this for you — the guard ID and key come from the browser pairing flow, so there is nothing to paste:

```json
{
  "mcpServers": {
    "guarded-tools": {
      "command": "npx",
      "args": [
        "fuse-agent",
        "wrap",
        "--",
        "npx",
        "-y",
        "@modelcontextprotocol/server-filesystem",
        "."
      ],
      "env": {
        "FUSE_PROXY_URL": "https://app.fuse.rent",
        "FUSE_ID": "<written by pairing>",
        "FUSE_API_KEY": "<written by pairing>"
      }
    }
  }
}
```

## TypeScript SDK

```ts
import { FuseClient, createFuseFetch } from 'fuse-agent';

const fuse = new FuseClient({
  proxyUrl: 'https://app.fuse.rent',
  fuseId: process.env.FUSE_ID!,
  apiKey: process.env.FUSE_API_KEY!,
});

// Option 1: Task-scoped atomic execution with lifecycle tracking
const res = await fuse.executeTask({
  taskId: 'task_intel_001',
  url: 'https://app.fuse.rent/api/x402/agent-intel/12802,0:1',
  method: 'GET',
});

// Option 2: Drop-in replacement for global fetch()
const guardedFetch = createFuseFetch(fuse);
```

## Built-In Security Guarantees

1. **Zero Wallet Key Exposure:** Your AI holds only a revocable `fuse_sk_...` API key — never wallet mnemonics or signing keys.
2. **Spend & Speed Caps:** BigInt microCCD per-tx caps, total cumulative budget ceilings, human step-up thresholds (`HTTP 202`), and sliding velocity limits.
3. **CIS-8004 & CIS-8 Counterparty Firewall:** Validates seller tokens on Concordium `<12802, 0>`, binds `payTo == agent_wallet`, verifies `agentUri` SHA-256 card hashes, and blocks 3xx open redirects.
4. **On-Chain Kill Switch + Audit Trail:** `kill_fuse()` on `<13230, 0>` cancels all pending/executing tasks and locks tools globally; all events are SHA-256 hash-chained & Ed25519 signed (EU AI Act Art. 12 & 14).
