export type ChangelogCategory = 'Product' | 'Security' | 'Infra' | 'Contract';

export interface ChangelogLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface ChangelogEntry {
  slug: string;
  date: string;
  category: ChangelogCategory;
  surface: string;
  title: string;
  summary: string;
  bullets: string[];
  code?: { label: string; body: string };
  image?: { src: string; alt: string };
  links?: ChangelogLink[];
}

export const CHANGELOG_CATEGORIES: ChangelogCategory[] = [
  'Product',
  'Security',
  'Infra',
  'Contract',
];

export const CHANGELOG: ChangelogEntry[] = [
  {
    slug: 'multi-agent-keys-and-one-key-signin',
    date: '2026-12-13',
    category: 'Product',
    surface: 'CLI 0.2.1 · Console',
    title: 'Per-client guard keys, pairing picker, and 1-key sign-in',
    summary:
      'Linking a second AI tool (like OpenCode alongside Antigravity) now issues its own key instead of breaking existing clients, lets you pick which guard to share or create a dedicated one, and restores 1-key `fuse_sk_...` sign-in without Guard ID confusion.',
    bullets: [
      'Each linked AI client gets its own `keyHash` on the guard — approving OpenCode on a shared guard never invalidates Antigravity.',
      'The pairing banner now includes an explicit guard selector (`Link <Client> Here` vs `+ New Guard for <Client>`), and the sidebar labels guards by linked client name first.',
      'Headless and API-key users can run `npx fuse-agent install --api-key fuse_sk_...` (or pick Paste API key interactively); `/api/fuses/resolve-key` resolves the guard automatically and flags 64-char hex Guard IDs immediately.',
      '`fuse-agent install` never silently copies an already-linked client’s guard onto a newly selected client.',
    ],
    code: {
      label: 'Browser pairing or 1-key headless link',
      body: 'npx fuse-agent install\n# or\nnpx fuse-agent install opencode --api-key fuse_sk_...',
    },
    links: [
      { label: 'Open Console', href: '/console' },
      { label: 'fuse-agent on npm', href: 'https://www.npmjs.com/package/fuse-agent', external: true },
    ],
  },
  {
    slug: 'pairing-only-signin',
    date: '2026-12-09',
    category: 'Security',
    surface: 'CLI 0.2.0',
    title: 'One sign-in path: approve it in the browser',
    summary:
      'The CLI no longer accepts pasted guard keys. Sign-in is a single browser pairing approved from your Concordium Wallet, and every command reuses the guard the pairing already linked.',
    bullets: [
      '`npx fuse-agent install` is the only way in. No `--fuse`, no `--api-key`, no env-based manual login.',
      'Already paired? `install` finds the linked guard and skips the browser round-trip.',
      '`wrap`, `fetch`, `audit`, and `mcp config` read the guard from the linked client config instead of asking for credentials.',
      'Fewer places for a key to leak: nothing to copy, paste, or accidentally commit.',
    ],
    code: {
      label: 'The whole flow',
      body: 'npx fuse-agent install',
    },
    links: [
      { label: 'Pair a guard', href: '/console' },
      { label: 'Read the CLI docs', href: 'https://docs.fuse.rent', external: true },
    ],
  },
  {
    slug: 'wallet-session-reload',
    date: '2026-12-07',
    category: 'Product',
    surface: 'Console',
    title: 'Wallet sessions survive a reload',
    summary:
      'Connecting a Concordium Wallet used to be a per-tab decision. Refresh the console and you were back at sign-in, or quietly dropped into Sandbox Mode. The console now restores the wallet address, mode, and provider on mount.',
    bullets: [
      'The saved session is hydrated before the sidebar paints, so the wallet badge stays put through a hard reload.',
      'The provider reconnects silently in the background. No ZK proof prompt appears until you actually sign something.',
      'The Sandbox fallback is gone. If the wallet is missing, the button reads Connect Wallet and surfaces the real error.',
      'Connecting from inside the console now persists the session too, not just the login page.',
    ],
    links: [
      { label: 'Open the console', href: '/console' },
      { label: 'How guard keys work', href: '/#how-it-works' },
    ],
  },
  {
    slug: 'account-bound-api-keys',
    date: '2026-12-07',
    category: 'Security',
    surface: 'Console API',
    title: 'Account-bound API keys, rotated in one click',
    summary:
      "Guard keys are issued and rotated server-side and bound to the account that owns the guard. No more copying a key out of a cached response and hoping it still works.",
    bullets: [
      "POST /api/fuses/:id/api-key checks the wallet session against the guard's principal account before issuing anything.",
      'Generate or rotate from Connect AI, or from Test Attacks when a guard has no cached key yet.',
      'Unauthenticated requests get a 401. The key is shown once and never written to logs.',
    ],
    code: {
      label: 'Rotate a guard key',
      body: 'curl -X POST https://app.fuse.rent/api/fuses/<id>/api-key \\\n  -H "Cookie: fuse_session=<session>"',
    },
    links: [{ label: 'Connect an AI client', href: '/console' }],
  },
  {
    slug: 'one-command-pairing',
    date: '2026-12-07',
    category: 'Product',
    surface: 'CLI 0.1.8',
    title: 'One command links the AI you already use',
    summary:
      'npx fuse-agent detects the MCP clients on your machine, opens a browser pairing flow, and writes the config. Antigravity, Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Zed, VS Code, Codex, and Gemini.',
    bullets: [
      'Detects real PATH binaries instead of guessing at config folders.',
      'Pair in the browser only — no keys to copy, paste, or leak.',
      'New status, modify, and uninstall commands for day-two maintenance.',
      'Open console tabs sync the moment pairing completes.',
    ],
    code: { label: 'Install in one line', body: 'npx fuse-agent' },
    links: [{ label: 'Read the CLI docs', href: 'https://docs.fuse.rent', external: true }],
  },
  {
    slug: 'public-verifier',
    date: '2026-12-07',
    category: 'Product',
    surface: 'Verify',
    title: 'A verifier judges can use without a wallet',
    summary:
      '/verify reads live contract state, checks the Ed25519 hash-chained audit log, and runs the CIS-8004 seller firewall with no account, no extension, and no signature.',
    bullets: [
      'Live <13230, 0> state: Active, Tripped, Killed, and the anchored audit root.',
      'Seller lookup by Agent Card hash and payTo address against the Concordium registry.',
      'Built as evidence for EU AI Act Art. 12 and 14, not as a marketing badge.',
    ],
    links: [{ label: 'Open /verify', href: '/verify' }],
  },
  {
    slug: 'postgres-alerts-auth',
    date: '2026-12-06',
    category: 'Infra',
    surface: 'Console · EC2',
    title: 'Postgres, alerts, and wallet-signed login',
    summary:
      'The console moved from JSON files to Postgres, gained real-time webhook, Slack, Discord, and Telegram alerts, and replaced shared secrets with a cryptographic wallet challenge.',
    bullets: [
      'PostgresFuseStore hydrates guards and tasks on boot; storage mode is explicit in /api/health.',
      'Per-guard AES-256-GCM custody vault for settlement keys.',
      'Wallet challenge and verify issue an HttpOnly session cookie. No passwords anywhere.',
      'Single-host EC2 deployment: Next.js, Postgres, and Caddy HTTPS.',
    ],
    links: [
      {
        label: 'Architecture notes',
        href: 'https://github.com/danielamodu/fuse/blob/main/ARCHITECTURE.md',
        external: true,
      },
    ],
  },
  {
    slug: 'task-enforcement',
    date: '2026-12-04',
    category: 'Security',
    surface: 'Core',
    title: 'Task-level enforcement, not just per-call limits',
    summary:
      'A guard could cap a single payment and still leak money through a thousand approved calls. Tasks now carry their own budget, lifecycle, and kill semantics.',
    bullets: [
      'fuse_task issuance through the SDK and MCP, persisted alongside guards.',
      '/proxy/task enforces budget, seller checks, and velocity per task.',
      'Killing a guard cancels its in-flight tasks; terminal states are closed and cannot be replayed.',
      '38 task-level tests across issuance, execution, lifecycle, kill-cancel, and budget.',
    ],
    links: [
      {
        label: 'Read the spec',
        href: 'https://github.com/danielamodu/fuse/blob/main/SPEC.md',
        external: true,
      },
    ],
  },
  {
    slug: 'breaker-contract',
    date: '2026-12-04',
    category: 'Contract',
    surface: 'Testnet',
    title: 'The breaker is live at <13230, 0>',
    summary:
      'Fuse owns a zero-fund circuit breaker on Concordium. It cannot be drained because it never holds user money, only state and audit roots.',
    bullets: [
      'Active to Tripped to Killed transitions are recorded on-chain.',
      'SHA-256 audit roots anchor each forensic bundle.',
      'Real testnet transactions: a firewall auto-trip and an emergency kill.',
    ],
    links: [
      {
        label: 'Contract <13230, 0>',
        href: 'https://ccdexplorer.io/testnet/contract/13230/0',
        external: true,
      },
      {
        label: 'trip_fuse tx',
        href: 'https://ccdexplorer.io/testnet/transaction/36854af53842e5ef9a46c9e449ed106eef86af04c0169521bdfa4386cba4e576',
        external: true,
      },
      {
        label: 'kill_fuse tx',
        href: 'https://ccdexplorer.io/testnet/transaction/ce84dcce1875a4c50b4b41124ce478fdf3983d9a7965bd3af0cc1a7b5518eedf',
        external: true,
      },
    ],
  },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatChangelogDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}
