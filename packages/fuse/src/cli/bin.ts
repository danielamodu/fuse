#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import type { Article12Bundle } from '../core/forensics.js';
import type { OperatorAuthEnvelope, SignedFusePolicyV1 } from '../core/types.js';

function parseArgs(argv: string[]) {
  const dashIdx = argv.indexOf('--');
  const mainArgs = dashIdx >= 0 ? argv.slice(0, dashIdx) : argv;
  const passthrough = dashIdx >= 0 ? argv.slice(dashIdx + 1) : [];

  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < mainArgs.length; i++) {
    const tok = mainArgs[i]!;
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq >= 0) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const next = mainArgs[i + 1];
        if (next && !next.startsWith('--')) {
          flags[tok.slice(2)] = next;
          i += 1;
        } else {
          flags[tok.slice(2)] = true;
        }
      }
    } else if (tok === '-h') {
      flags.help = true;
    } else {
      positionals.push(tok);
    }
  }

  return { positionals, flags, passthrough };
}

function printHelp(): void {
  console.log(`fuse — On-Chain Concordium Circuit Breaker & MCP Guard CLI

Usage:
  fuse-agent [install] [claude|cursor|windsurf|claude-code|all] [--fuse <fuseId> --api-key <fuse_sk_...>]
  fuse-agent status [target] [--config <path>] [--name <serverName>]
  fuse-agent modify [target] [--fuse <fuseId>] [--api-key <fuse_sk_...>] [--proxy <url>] [--config <path>] [-- <mcp-cmd>...]
  fuse-agent uninstall [target] [--config <path>] [--name <serverName>]
  fuse <command> [options]

Commands:
  install [target] [--fuse <fuseId>] [--api-key <fuse_sk_...>] [--proxy <url>] [--config <path>] [-- <mcp-cmd>...]
  status|list [target] [--config <path>] [--name <serverName>]
  modify|update [target] [--fuse <fuseId>] [--api-key <fuse_sk_...>] [--proxy <url>] [--config <path>] [-- <mcp-cmd>...]
  uninstall|remove [target] [--config <path>] [--name <serverName>]
  agent verify <payTo> [--token <cis8004>] [--origin <url>] [--network testnet|mainnet]
  contract status <fuseId> [--contract-index <n>] [--subindex <n>]
  policy create --agent-token <tok> --agent-account <acc> --origins <csv> [--max-total <n>] [--max-per-tx <n>] [--asset CCD|USDR] [--out <file>]
  kill <fuseId> --proxy <url> --privkey <hex> [--pubkey <hex>]
  reset <fuseId> --policy <file> --proxy <url> --privkey <hex>
  anchor <fuseId> --proxy <url> --privkey <hex>
  fetch <url> --fuse <fuseId> --api-key <fuse_sk_...> [--proxy <url>] [--method GET|POST]
  wrap --fuse <fuseId> --api-key <fuse_sk_...> [--proxy <url>] -- <mcp-cmd> [args...]
  audit export <fuseId> --api-key <fuse_sk_...> [--proxy <url>] [--out <file>]
  audit verify <bundle.json>
  mcp config [--fuse <fuseId>] [--api-key <fuse_sk_...>] [--proxy <url>] [-- <mcp-cmd>...]
`);
}

async function signEnvelope(
  action: OperatorAuthEnvelope['action'],
  fuseId: string,
  payload: unknown,
  privateKeyHex: string,
  publicKeyHex?: string,
): Promise<OperatorAuthEnvelope> {
  const {
    canonicalJson,
    deriveEd25519KeyPairFromSeed,
    randomNonce,
    sha256Hex,
    signCanonical,
  } = await import('../core/crypto.js');
  const timestamp = new Date().toISOString();
  const nonce = randomNonce(12);
  const payloadHash = sha256Hex(canonicalJson(payload));
  const body = { action, fuseId, timestamp, nonce, payloadHash };
  const derivedPub =
    publicKeyHex ?? deriveEd25519KeyPairFromSeed('fallback').publicKeyHex;
  return {
    action,
    fuseId,
    timestamp,
    nonce,
    payloadHash,
    operatorSignature: {
      type: 'ed25519',
      publicKey: derivedPub,
      signature: signCanonical(body, privateKeyHex),
    },
  };
}

async function main() {
  const { positionals, flags, passthrough } = parseArgs(process.argv.slice(2));
  const cmd = positionals[0];
  const sub = positionals[1];

  if (flags.help || cmd === 'help') {
    printHelp();
    return;
  }

  if (!cmd || cmd === 'install') {
    await runAutoInstall({
      target: cmd === 'install' ? sub : undefined,
      fuseId: typeof flags.fuse === 'string' ? flags.fuse : process.env.FUSE_ID,
      apiKey: typeof flags['api-key'] === 'string' ? flags['api-key'] : process.env.FUSE_API_KEY,
      proxyInput: String(flags.proxy ?? process.env.FUSE_PROXY_URL ?? 'https://app.fuse.rent'),
      customConfigPath: typeof flags.config === 'string' ? flags.config : undefined,
      serverName: typeof flags.name === 'string' ? flags.name : 'fuse',
      wrapCommand: passthrough,
    });
    return;
  }

  if (cmd === 'status' || cmd === 'list') {
    await runStatus({
      target: sub,
      customConfigPath: typeof flags.config === 'string' ? flags.config : undefined,
      serverName: typeof flags.name === 'string' ? flags.name : 'fuse',
    });
    return;
  }

  if (cmd === 'modify' || cmd === 'update') {
    await runModify({
      target: sub,
      fuseId: typeof flags.fuse === 'string' ? flags.fuse : undefined,
      apiKey: typeof flags['api-key'] === 'string' ? flags['api-key'] : undefined,
      proxyInput: typeof flags.proxy === 'string' ? flags.proxy : undefined,
      customConfigPath: typeof flags.config === 'string' ? flags.config : undefined,
      serverName: typeof flags.name === 'string' ? flags.name : 'fuse',
      wrapCommand: passthrough,
    });
    return;
  }

  if (cmd === 'uninstall' || cmd === 'remove') {
    await runUninstall({
      target: sub,
      customConfigPath: typeof flags.config === 'string' ? flags.config : undefined,
      serverName: typeof flags.name === 'string' ? flags.name : 'fuse',
    });
    return;
  }

  if (cmd === 'agent' && sub === 'verify') {
    const payTo = positionals[2];
    if (!payTo) throw new Error('Usage: fuse agent verify <payTo>');
    const { ConcordiumRegistryClient } = await import('../core/registry.js');
    const registry = new ConcordiumRegistryClient();
    const verdict = await registry.verifyCounterparty({
      payTo,
      agentTokenAddress:
        typeof flags.token === 'string' ? flags.token : undefined,
      expectedOrigin:
        typeof flags.origin === 'string' ? flags.origin : undefined,
      network: flags.network === 'mainnet' ? 'mainnet' : 'testnet',
      bypassCache: true,
    });
    console.log(JSON.stringify(verdict, null, 2));
    if (!verdict.allowed) process.exitCode = 1;
    return;
  }

  if (cmd === 'contract' && sub === 'status') {
    const fuseId = positionals[2];
    if (!fuseId) throw new Error('Usage: fuse contract status <fuseId>');
    const indexStr =
      typeof flags['contract-index'] === 'string'
        ? flags['contract-index']
        : process.env.CONCORDIUM_FUSE_CONTRACT_INDEX;
    const subStr =
      typeof flags.subindex === 'string'
        ? flags.subindex
        : process.env.CONCORDIUM_FUSE_CONTRACT_SUBINDEX ?? '0';

    const { ConcordiumFuseContractClient, LocalFuseContractSimulator } = await import(
      '../contract/fuse-contract.js'
    );
    if (!indexStr) {
      const sim = new LocalFuseContractSimulator();
      console.log(
        JSON.stringify(
          {
            mode: 'local-test',
            note: 'Pass --contract-index <n> or set CONCORDIUM_FUSE_CONTRACT_INDEX for live testnet',
            fuseId,
            active: await sim.isActive(fuseId),
          },
          null,
          2,
        ),
      );
      return;
    }

    const contract = new ConcordiumFuseContractClient({
      contractIndex: Number(indexStr),
      contractSubindex: Number(subStr),
    });
    const state = await contract.getFuseState(fuseId);
    console.log(JSON.stringify({ mode: 'testnet', fuseId, state }, null, 2));
    return;
  }

  if (cmd === 'policy' && sub === 'create') {
    const [
      { deriveEd25519KeyPairFromSeed, generateEd25519KeyPair, sha256Hex },
      { issueFusePolicy },
      { CONCORDIUM_TESTNET_CAIP2 },
    ] = await Promise.all([
      import('../core/crypto.js'),
      import('../core/policy.js'),
      import('../core/types.js'),
    ]);
    const keys =
      typeof flags.seed === 'string'
        ? deriveEd25519KeyPairFromSeed(flags.seed)
        : generateEd25519KeyPair();

    const origins =
      typeof flags.origins === 'string'
        ? flags.origins.split(',').map((s) => s.trim())
        : ['http://localhost:3000'];
    const signed = issueFusePolicy({
      principalAccount:
        typeof flags.principal === 'string'
          ? flags.principal
          : '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
      principalPublicKey: keys.publicKeyHex,
      principalPrivateKey: keys.privateKeyHex,
      principalZkCommitment: sha256Hex(`cli-zk-${Date.now()}`),
      agentTokenAddress:
        typeof flags['agent-token'] === 'string'
          ? flags['agent-token']
          : 'JyP9TtQC3HCNrTYR3sc2T',
      agentAccount:
        typeof flags['agent-account'] === 'string'
          ? flags['agent-account']
          : '3whdieGHx43KKRwQYbC5pAUdmWZ61B7yreNRU9i36MtdCvajR8',
      network: CONCORDIUM_TESTNET_CAIP2,
      asset: typeof flags.asset === 'string' ? flags.asset : 'CCD',
      maxPerTxAmount:
        typeof flags['max-per-tx'] === 'string' ? flags['max-per-tx'] : '100000',
      maxTotalBudget:
        typeof flags['max-total'] === 'string' ? flags['max-total'] : '500000',
      velocityWindow: {
        windowSeconds: Number(flags['window-sec'] ?? 60),
        maxTxCount: Number(flags['max-tx'] ?? 10),
        maxAmount:
          typeof flags['max-win-amount'] === 'string'
            ? flags['max-win-amount']
            : '500000',
      },
      allowedOrigins: origins,
      allowedPathPatterns: ['/**'],
      allowedMethods: ['GET', 'POST'],
    });

    const outPayload = { signedPolicy: signed, operatorKeys: keys };
    if (typeof flags.out === 'string') {
      await writeFile(flags.out, JSON.stringify(outPayload, null, 2), 'utf8');
      console.log(`Wrote signed FusePolicyV1 to ${flags.out} (fuseId: ${signed.payload.fuseId})`);
    } else {
      console.log(JSON.stringify(outPayload, null, 2));
    }
    return;
  }

  if (cmd === 'kill' || cmd === 'anchor' || cmd === 'reset') {
    const fuseId = positionals[1];
    const proxyUrl = String(flags.proxy ?? process.env.FUSE_PROXY_URL ?? 'http://localhost:3000/api').replace(/\/+$/, '');
    const priv = String(flags.privkey ?? '');
    const pub = typeof flags.pubkey === 'string' ? flags.pubkey : undefined;
    if (!fuseId || !priv) {
      throw new Error(`Usage: fuse ${cmd} <fuseId> --privkey <hex> [--pubkey <hex>] [--proxy <url>]`);
    }

    if (cmd === 'kill' || cmd === 'anchor') {
      const envelope = await signEnvelope(cmd, fuseId, { fuseId, action: cmd }, priv, pub);
      const res = await fetch(`${proxyUrl}/fuses/${fuseId}/${cmd}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ envelope }),
      });
      console.log(await res.text());
      if (!res.ok) process.exitCode = 1;
      return;
    }

    const policyFile = String(flags.policy ?? '');
    if (!policyFile) throw new Error('Usage: fuse reset <fuseId> --policy <file> --privkey <hex>');
    const parsed = JSON.parse(await readFile(policyFile, 'utf8')) as {
      signedPolicy?: SignedFusePolicyV1;
    };
    const newSignedPolicy = parsed.signedPolicy ?? (parsed as unknown as SignedFusePolicyV1);
    const envelope = await signEnvelope(
      'reset',
      fuseId,
      { fuseId, policyHash: newSignedPolicy.policyHash },
      priv,
      pub,
    );
    const res = await fetch(`${proxyUrl}/fuses/${fuseId}/reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ newSignedPolicy, envelope }),
    });
    console.log(await res.text());
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'fetch') {
    const url = positionals[1];
    const fuseId = String(flags.fuse ?? process.env.FUSE_ID ?? '');
    const apiKey = String(flags['api-key'] ?? process.env.FUSE_API_KEY ?? '');
    const proxyUrl = String(flags.proxy ?? process.env.FUSE_PROXY_URL ?? 'http://localhost:3000/api');
    if (!url || !fuseId || !apiKey) {
      throw new Error('Usage: fuse fetch <url> --fuse <fuseId> --api-key <fuse_sk_...>');
    }
    const { FuseClient } = await import('../sdk/index.js');
    const client = new FuseClient({ proxyUrl, fuseId, apiKey });
    const res = await client.proxiedFetch(url, {
      method: typeof flags.method === 'string' ? flags.method : 'GET',
      body: typeof flags.body === 'string' ? flags.body : undefined,
      approvalId: typeof flags['approval-id'] === 'string' ? flags['approval-id'] : undefined,
    });
    console.log(
      JSON.stringify(
        {
          status: res.status,
          outcome: res.headers.get('x-fuse-outcome'),
          reasonCode: res.headers.get('x-fuse-reason-code'),
          txHash: res.headers.get('x-fuse-tx-hash'),
          explorerUrl: res.headers.get('x-fuse-explorer-url'),
          body: await res.text(),
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === 'wrap') {
    const fuseId = String(flags.fuse ?? process.env.FUSE_ID ?? '');
    const apiKey = String(flags['api-key'] ?? process.env.FUSE_API_KEY ?? '');
    const proxyUrl = String(flags.proxy ?? process.env.FUSE_PROXY_URL ?? 'http://localhost:3000/api');
    const [childCmd, ...childArgs] = passthrough;
    if (!childCmd || !fuseId || !apiKey) {
      throw new Error('Usage: fuse wrap --fuse <fuseId> --api-key <fuse_sk_...> -- <cmd> [args...]');
    }
    const { startFuseMcpWrapper } = await import('../mcp/wrapper.js');
    await startFuseMcpWrapper({
      proxyUrl,
      fuseId,
      apiKey,
      command: childCmd,
      args: childArgs,
    });
    return;
  }

  if (cmd === 'audit' && sub === 'export') {
    const fuseId = positionals[2] ?? String(flags.fuse ?? process.env.FUSE_ID ?? '');
    const apiKey = String(flags['api-key'] ?? process.env.FUSE_API_KEY ?? '');
    const proxyUrl = String(flags.proxy ?? process.env.FUSE_PROXY_URL ?? 'http://localhost:3000/api');
    if (!fuseId || !apiKey) {
      throw new Error('Usage: fuse audit export <fuseId> --api-key <fuse_sk_...>');
    }
    const { FuseClient } = await import('../sdk/index.js');
    const client = new FuseClient({ proxyUrl, fuseId, apiKey });
    const bundle = await client.getAuditBundle();
    const out = JSON.stringify(bundle, null, 2);
    if (typeof flags.out === 'string') {
      await writeFile(flags.out, out, 'utf8');
      console.log(`Exported Article 12 bundle to ${flags.out}`);
    } else {
      console.log(out);
    }
    return;
  }

  if (cmd === 'audit' && sub === 'verify') {
    const file = positionals[2];
    if (!file) throw new Error('Usage: fuse audit verify <bundle.json>');
    const { verifyForensicChain } = await import('../core/forensics.js');
    const bundle = JSON.parse(await readFile(file, 'utf8')) as Article12Bundle;
    const res = verifyForensicChain(bundle.events, bundle.issuerPublicKey);
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exitCode = 1;
    return;
  }

  if (cmd === 'mcp' && sub === 'config') {
    const { buildMcpClientConfig } = await import('../mcp/server.js');
    const cfg = buildMcpClientConfig({
      proxyUrl: String(flags.proxy ?? process.env.FUSE_PROXY_URL ?? 'http://localhost:3000/api'),
      fuseId: String(flags.fuse ?? process.env.FUSE_ID ?? '<FUSE_ID>'),
      apiKey: String(flags['api-key'] ?? process.env.FUSE_API_KEY ?? '<FUSE_API_KEY>'),
      wrapCommand: passthrough.length > 0 ? passthrough : undefined,
    });
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

interface DetectedClient {
  id: string;
  label: string;
  configPath: string;
  isInstalled: () => boolean;
}

function normalizeOrigin(rawUrl: string): string {
  const clean = rawUrl.trim().replace(/\/+$/, '');
  return clean.endsWith('/api') ? clean.slice(0, -4) : clean;
}

function normalizeProxyUrl(rawUrl: string): string {
  const clean = rawUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/api')) return clean;
  if (/^https?:\/\/(localhost|127\.0\.0\.1):(?!3000\b)/.test(clean)) {
    return clean;
  }
  try {
    const parsed = new URL(clean);
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${parsed.origin}/api`;
    }
  } catch {
    // Keep verbatim if non-standard string
  }
  return clean;
}

function getClientCandidates(): DetectedClient[] {
  const home = homedir();
  const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const xdg = process.env.XDG_CONFIG_HOME || join(home, '.config');

  const claudeDesktopPath =
    process.platform === 'win32'
      ? join(appData, 'Claude', 'claude_desktop_config.json')
      : process.platform === 'darwin'
        ? join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
        : join(xdg, 'Claude', 'claude_desktop_config.json');

  const cursorMcpPath = join(home, '.cursor', 'mcp.json');
  const windsurfMcpPath = join(home, '.codeium', 'windsurf', 'mcp_config.json');
  const claudeCodePath = join(home, '.claude.json');

  return [
    {
      id: 'claude',
      label: 'Claude Desktop',
      configPath: claudeDesktopPath,
      isInstalled: () =>
        existsSync(claudeDesktopPath) ||
        existsSync(dirname(claudeDesktopPath)) ||
        (process.platform === 'win32' && existsSync(join(localAppData, 'AnthropicClaude'))),
    },
    {
      id: 'cursor',
      label: 'Cursor',
      configPath: cursorMcpPath,
      isInstalled: () =>
        existsSync(cursorMcpPath) || existsSync(join(home, '.cursor', 'extensions')),
    },
    {
      id: 'windsurf',
      label: 'Windsurf',
      configPath: windsurfMcpPath,
      isInstalled: () => existsSync(windsurfMcpPath),
    },
    {
      id: 'claude-code',
      label: 'Claude Code',
      configPath: claudeCodePath,
      isInstalled: () => existsSync(claudeCodePath) || existsSync(join(home, '.claude')),
    },
  ];
}

function detectClients(target?: string, customConfigPath?: string): DetectedClient[] {
  if (customConfigPath) {
    return [
      { id: 'custom', label: 'MCP Config', configPath: customConfigPath, isInstalled: () => true },
    ];
  }
  const candidates = getClientCandidates();
  if (target && target !== 'all') {
    const found = candidates.find((c) => c.id === target);
    if (!found) {
      throw new Error(`Unknown target "${target}". Expected one of: claude, cursor, windsurf, claude-code, all`);
    }
    return [found];
  }
  const detected = candidates.filter((c) => c.isInstalled());
  return detected.length > 0 ? detected : [candidates[0]!];
}

async function promptClientSelection(
  clients: DetectedClient[],
  actionLabel = 'link',
): Promise<DetectedClient[]> {
  console.log('\nAI agents detected on this PC:');
  clients.forEach((client, idx) => {
    console.log(`  [${idx + 1}] ${client.label} (${client.configPath})`);
  });

  if (!process.stdin.isTTY || clients.length <= 1) {
    return clients;
  }

  console.log('  [a] All detected clients');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`\nChoose agent(s) to ${actionLabel} [default 1]: `)).trim().toLowerCase();
    if (!answer) return [clients[0]!];
    if (answer === 'a' || answer === 'all') return clients;

    const picked = new Set<DetectedClient>();
    for (const part of answer.split(/[\s,]+/)) {
      const idx = Number(part) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < clients.length) {
        picked.add(clients[idx]!);
      }
    }
    if (picked.size > 0) return Array.from(picked);
    console.log(`Using default: ${clients[0]!.label}`);
    return [clients[0]!];
  } finally {
    rl.close();
  }
}

interface InstalledFuseEntry {
  fuseId: string;
  apiKey: string;
  proxyUrl: string;
  wrapCommand?: string[];
}

async function readMcpJsonRoot(configPath: string): Promise<Record<string, unknown>> {
  if (!existsSync(configPath)) return {};
  const raw = (await readFile(configPath, 'utf8')).trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw) as unknown;
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

async function readInstalledFuseConfig(
  configPath: string,
  serverName: string,
): Promise<InstalledFuseEntry | null> {
  const root = await readMcpJsonRoot(configPath);
  const servers =
    root.mcpServers && typeof root.mcpServers === 'object' && !Array.isArray(root.mcpServers)
      ? (root.mcpServers as Record<string, unknown>)
      : null;
  const entry = servers?.[serverName];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const rec = entry as { args?: unknown; env?: unknown };
  const env =
    rec.env && typeof rec.env === 'object' && !Array.isArray(rec.env)
      ? (rec.env as Record<string, unknown>)
      : {};
  const fuseId = typeof env.FUSE_ID === 'string' ? env.FUSE_ID : '';
  const apiKey = typeof env.FUSE_API_KEY === 'string' ? env.FUSE_API_KEY : '';
  const proxyUrl = typeof env.FUSE_PROXY_URL === 'string' ? env.FUSE_PROXY_URL : '';
  if (!fuseId || !apiKey) return null;

  const args = Array.isArray(rec.args) ? rec.args.map(String) : [];
  const wrapIdx = args.indexOf('wrap');
  const dashIdx = args.indexOf('--');
  const wrapCommand =
    wrapIdx >= 0 && dashIdx > wrapIdx ? args.slice(dashIdx + 1) : undefined;
  return { fuseId, apiKey, proxyUrl, wrapCommand };
}

function buildMcpEntry(options: {
  fuseId: string;
  apiKey: string;
  proxyUrl: string;
  wrapCommand?: string[];
}): Record<string, unknown> {
  const env = {
    FUSE_PROXY_URL: options.proxyUrl,
    FUSE_ID: options.fuseId,
    FUSE_API_KEY: options.apiKey,
  };
  if (options.wrapCommand && options.wrapCommand.length > 0) {
    return {
      command: 'npx',
      args: ['-y', 'fuse-agent', 'wrap', '--', ...options.wrapCommand],
      env,
    };
  }
  return {
    command: 'npx',
    args: ['-y', '-p', 'fuse-agent', 'fuse-mcp'],
    env,
  };
}

async function removeMcpServerConfig(
  configPath: string,
  serverName: string,
): Promise<boolean> {
  if (!existsSync(configPath)) return false;
  const root = await readMcpJsonRoot(configPath);
  const servers =
    root.mcpServers && typeof root.mcpServers === 'object' && !Array.isArray(root.mcpServers)
      ? ({ ...(root.mcpServers as Record<string, unknown>) })
      : null;
  if (!servers || !(serverName in servers)) return false;
  delete servers[serverName];
  root.mcpServers = servers;
  await writeFile(configPath, `${JSON.stringify(root, null, 2)}\n`, 'utf8');
  return true;
}

function openBrowserUrl(url: string): void {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // User can open the printed URL manually in headless shells
  }
}

async function upsertMcpServerConfig(
  configPath: string,
  serverName: string,
  entry: Record<string, unknown>,
): Promise<void> {
  const root = await readMcpJsonRoot(configPath);
  const existingServers =
    root.mcpServers && typeof root.mcpServers === 'object' && !Array.isArray(root.mcpServers)
      ? (root.mcpServers as Record<string, unknown>)
      : {};
  root.mcpServers = {
    ...existingServers,
    [serverName]: entry,
  };
  await mkdir(dirname(configPath), { recursive: true });
  await writeFile(configPath, `${JSON.stringify(root, null, 2)}\n`, 'utf8');
}

async function runStatus(options: {
  target?: string;
  customConfigPath?: string;
  serverName: string;
}): Promise<void> {
  const clients = detectClients(options.target, options.customConfigPath);
  console.log('');
  for (const client of clients) {
    const installed = await readInstalledFuseConfig(client.configPath, options.serverName);
    if (!installed) {
      console.log(`- ${client.label}: NOT LINKED (${client.configPath})`);
      continue;
    }
    let liveSummary = 'offline / unreachable';
    if (installed.proxyUrl) {
      try {
        const res = await fetch(
          `${installed.proxyUrl.replace(/\/+$/, '')}/fuses/${encodeURIComponent(installed.fuseId)}/status`,
          {
            headers: { authorization: `Bearer ${installed.apiKey}` },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (res.ok) {
          const snap = (await res.json()) as {
            status: string;
            onChainStatus?: string | null;
            spentAmount: string;
            maxTotalBudget: string;
            asset: string;
          };
          liveSummary = `${snap.status} (onChain: ${snap.onChainStatus ?? 'local'}, spent: ${snap.spentAmount}/${snap.maxTotalBudget} ${snap.asset})`;
        }
      } catch {
        // Offline or expired guard; keep config info visible
      }
    }
    const mode = installed.wrapCommand?.length ? `wrap (${installed.wrapCommand.join(' ')})` : 'native fuse-mcp';
    console.log(`✓ ${client.label}: LINKED (${mode})`);
    console.log(`  Config:   ${client.configPath}`);
    console.log(`  Guard ID: ${installed.fuseId}`);
    console.log(`  Proxy:    ${installed.proxyUrl}`);
    console.log(`  Breaker:  ${liveSummary}`);
  }
  console.log('');
}

async function runModify(options: {
  target?: string;
  fuseId?: string;
  apiKey?: string;
  proxyInput?: string;
  customConfigPath?: string;
  serverName: string;
  wrapCommand: string[];
}): Promise<void> {
  const candidates = detectClients(options.target, options.customConfigPath);
  const linked: Array<{ client: DetectedClient; existing: InstalledFuseEntry }> = [];
  for (const client of candidates) {
    const existing = await readInstalledFuseConfig(client.configPath, options.serverName);
    if (existing) linked.push({ client, existing });
  }

  let selectedClients =
    linked.length > 0 ? linked.map((l) => l.client) : candidates;
  if (!options.target && !options.customConfigPath) {
    selectedClients = await promptClientSelection(selectedClients, 'modify');
  }

  const primaryExisting =
    linked.find((l) => l.client.id === selectedClients[0]?.id)?.existing;

  const hasExplicitOverrides = Boolean(
    options.fuseId || options.apiKey || options.proxyInput || options.wrapCommand.length > 0,
  );
  if (!hasExplicitOverrides || (!options.fuseId && !options.apiKey && !primaryExisting)) {
    await runAutoInstall({
      target: options.target ?? selectedClients[0]?.id,
      fuseId: options.fuseId,
      apiKey: options.apiKey,
      proxyInput:
        options.proxyInput ?? primaryExisting?.proxyUrl ?? 'https://app.fuse.rent',
      customConfigPath: options.customConfigPath,
      serverName: options.serverName,
      wrapCommand: options.wrapCommand,
    });
    return;
  }

  for (const client of selectedClients) {
    const existing = linked.find((l) => l.client.id === client.id)?.existing ?? primaryExisting;
    const fuseId = (options.fuseId ?? existing?.fuseId ?? '').trim();
    const apiKey = (options.apiKey ?? existing?.apiKey ?? '').trim();
    const proxyUrl = normalizeProxyUrl(
      options.proxyInput ?? existing?.proxyUrl ?? 'https://app.fuse.rent',
    );
    const wrapCommand =
      options.wrapCommand.length > 0 ? options.wrapCommand : existing?.wrapCommand;

    if (!fuseId || !apiKey) {
      throw new Error(`No existing Fuse config for ${client.label}; pass --fuse and --api-key or run \`fuse-agent install\`.`);
    }

    const entry = buildMcpEntry({ fuseId, apiKey, proxyUrl, wrapCommand });
    await upsertMcpServerConfig(client.configPath, options.serverName, entry);
    console.log(`✓ Updated ${client.label}: ${client.configPath} (Guard ${fuseId})`);
  }
  console.log('\nRestart your AI client to apply changes.\n');
}

async function runUninstall(options: {
  target?: string;
  customConfigPath?: string;
  serverName: string;
}): Promise<void> {
  const candidates = detectClients(options.target, options.customConfigPath);
  const linked: DetectedClient[] = [];
  for (const client of candidates) {
    if (await readInstalledFuseConfig(client.configPath, options.serverName)) {
      linked.push(client);
    }
  }
  if (linked.length === 0) {
    console.log('No linked Fuse MCP entries found to remove.');
    return;
  }

  const targets =
    !options.target && !options.customConfigPath
      ? await promptClientSelection(linked, 'uninstall')
      : linked;

  for (const client of targets) {
    const removed = await removeMcpServerConfig(client.configPath, options.serverName);
    if (removed) {
      console.log(`✓ Uninstalled Fuse from ${client.label}: ${client.configPath}`);
    }
  }
  console.log('\nRestart your AI client to complete removal.\n');
}

async function runAutoInstall(options: {
  target?: string;
  fuseId?: string;
  apiKey?: string;
  proxyInput: string;
  customConfigPath?: string;
  serverName: string;
  wrapCommand: string[];
}): Promise<void> {
  let clients = detectClients(options.target, options.customConfigPath);
  if (!options.target && !options.customConfigPath) {
    clients = await promptClientSelection(clients);
  }
  const origin = normalizeOrigin(options.proxyInput);

  let fuseId = options.fuseId?.trim() || '';
  let apiKey = options.apiKey?.trim() || '';
  let proxyUrl = normalizeProxyUrl(options.proxyInput);

  if (!fuseId || !apiKey) {
    console.log(`\nSelected: ${clients.map((c) => c.label).join(', ')}`);
    console.log(`Starting browser pairing with ${origin} ...`);

    const startRes = await fetch(`${origin}/api/pair/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targets: clients.map((c) => c.label) }),
    });
    if (!startRes.ok) {
      throw new Error(`Failed to start pairing (${startRes.status}): ${await startRes.text()}`);
    }
    const started = (await startRes.json()) as {
      pairCode: string;
      pairSecret: string;
      approveUrl: string;
    };

    console.log(`\nOpen this URL to approve with your Concordium Wallet:\n  ${started.approveUrl}\n`);
    openBrowserUrl(started.approveUrl);
    console.log('Waiting for wallet approval in Fuse Console (up to 5 minutes)...');

    const deadline = Date.now() + 5 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      const pollRes = await fetch(
        `${origin}/api/pair/${encodeURIComponent(started.pairCode)}?secret=${encodeURIComponent(started.pairSecret)}`,
      );
      if (pollRes.status === 410 || pollRes.status === 404) {
        throw new Error('Pairing session expired. Re-run `npx fuse-agent` to try again.');
      }
      if (!pollRes.ok) continue;
      const polled = (await pollRes.json()) as {
        status: string;
        fuseId?: string;
        apiKey?: string;
        proxyUrl?: string;
      };
      if (polled.status === 'APPROVED' && polled.fuseId && polled.apiKey) {
        fuseId = polled.fuseId;
        apiKey = polled.apiKey;
        if (polled.proxyUrl) proxyUrl = normalizeProxyUrl(polled.proxyUrl);
        break;
      }
    }
    if (!fuseId || !apiKey) {
      throw new Error('Timed out waiting for Fuse Console approval.');
    }
  }

  const entry = buildMcpEntry({
    fuseId,
    apiKey,
    proxyUrl,
    wrapCommand: options.wrapCommand,
  });

  for (const client of clients) {
    await upsertMcpServerConfig(client.configPath, options.serverName, entry);
    console.log(`✓ Linked ${client.label}: ${client.configPath}`);
  }

  console.log(`\nRemote MCP URL (optional zero-CLI import):`);
  console.log(`  ${origin}/api/mcp?fuseId=${encodeURIComponent(fuseId)}&apiKey=${encodeURIComponent(apiKey)}`);
  console.log('\nRestart your AI client (Claude / Cursor) to activate Fuse.\n');
}
