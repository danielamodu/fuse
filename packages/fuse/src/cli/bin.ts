#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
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
  fuse-agent [install] [target] [--fuse <fuseId> --api-key <fuse_sk_...>]
  fuse-agent status [target] [--config <path>] [--name <serverName>]
  fuse-agent modify [target] [--fuse <fuseId>] [--api-key <fuse_sk_...>] [--proxy <url>] [--config <path>] [-- <mcp-cmd>...]
  fuse-agent uninstall [target] [--config <path>] [--name <serverName>]
  fuse <command> [options]

Targets:
  antigravity, claude, claude-code, opencode, zed, hermes, gemini, codex, vscode, cursor, windsurf, all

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

type ClientConfigFormat = 'mcpServers' | 'opencode' | 'zed' | 'vscode' | 'codex-toml';

interface DetectedClient {
  id: string;
  label: string;
  configPath: string;
  format: ClientConfigFormat;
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

function isCommandOnPath(cmdName: string): boolean {
  const pathVal = process.env.PATH || '';
  const dirs = pathVal.split(delimiter).filter(Boolean);
  const exts =
    process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat', '.ps1'] : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      if (existsSync(join(dir, `${cmdName}${ext}`))) {
        return true;
      }
    }
  }
  return false;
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

  const zedConfigPath =
    process.platform === 'win32'
      ? join(appData, 'Zed', 'settings.json')
      : join(xdg, 'zed', 'settings.json');

  const vscodeMcpPath =
    process.platform === 'win32'
      ? join(appData, 'Code', 'User', 'mcp.json')
      : process.platform === 'darwin'
        ? join(home, 'Library', 'Application Support', 'Code', 'User', 'mcp.json')
        : join(xdg, 'Code', 'User', 'mcp.json');

  const opencodeConfigPath = join(xdg, 'opencode', 'opencode.json');
  const cursorMcpPath = join(home, '.cursor', 'mcp.json');
  const windsurfMcpPath = join(home, '.codeium', 'windsurf', 'mcp_config.json');

  return [
    {
      id: 'antigravity',
      label: 'Antigravity',
      configPath: join(home, '.gemini', 'antigravity', 'mcp_config.json'),
      format: 'mcpServers',
      isInstalled: () =>
        isCommandOnPath('agy') || existsSync(join(home, '.gemini', 'antigravity')),
    },
    {
      id: 'claude',
      label: 'Claude Desktop',
      configPath: claudeDesktopPath,
      format: 'mcpServers',
      isInstalled: () =>
        existsSync(claudeDesktopPath) ||
        (process.platform === 'win32' && existsSync(join(localAppData, 'AnthropicClaude'))) ||
        (process.platform === 'darwin' && existsSync('/Applications/Claude.app')),
    },
    {
      id: 'claude-code',
      label: 'Claude Code',
      configPath: join(home, '.claude.json'),
      format: 'mcpServers',
      isInstalled: () => isCommandOnPath('claude'),
    },
    {
      id: 'opencode',
      label: 'OpenCode',
      configPath: opencodeConfigPath,
      format: 'opencode',
      isInstalled: () => isCommandOnPath('opencode') || existsSync(opencodeConfigPath),
    },
    {
      id: 'zed',
      label: 'Zed',
      configPath: zedConfigPath,
      format: 'zed',
      isInstalled: () =>
        isCommandOnPath('zed') ||
        (process.platform === 'darwin' && existsSync('/Applications/Zed.app')),
    },
    {
      id: 'hermes',
      label: 'Hermes',
      configPath: join(home, '.hermes', 'mcp.json'),
      format: 'mcpServers',
      isInstalled: () => isCommandOnPath('hermes') || existsSync(join(home, '.hermes')),
    },
    {
      id: 'gemini',
      label: 'Gemini CLI',
      configPath: join(home, '.gemini', 'settings.json'),
      format: 'mcpServers',
      isInstalled: () => isCommandOnPath('gemini'),
    },
    {
      id: 'codex',
      label: 'Codex CLI',
      configPath: join(home, '.codex', 'config.toml'),
      format: 'codex-toml',
      isInstalled: () => isCommandOnPath('codex'),
    },
    {
      id: 'vscode',
      label: 'VS Code',
      configPath: vscodeMcpPath,
      format: 'vscode',
      isInstalled: () => isCommandOnPath('code'),
    },
    {
      id: 'cursor',
      label: 'Cursor',
      configPath: cursorMcpPath,
      format: 'mcpServers',
      isInstalled: () =>
        isCommandOnPath('cursor') ||
        (process.platform === 'win32' && existsSync(join(localAppData, 'Programs', 'cursor'))) ||
        (process.platform === 'darwin' && existsSync('/Applications/Cursor.app')),
    },
    {
      id: 'windsurf',
      label: 'Windsurf',
      configPath: windsurfMcpPath,
      format: 'mcpServers',
      isInstalled: () =>
        isCommandOnPath('windsurf') ||
        (process.platform === 'win32' && existsSync(join(localAppData, 'Programs', 'Windsurf'))) ||
        (process.platform === 'darwin' && existsSync('/Applications/Windsurf.app')),
    },
  ];
}

function detectClients(target?: string, customConfigPath?: string): DetectedClient[] {
  const candidates = getClientCandidates();
  if (customConfigPath) {
    const matched = target && target !== 'all' ? candidates.find((c) => c.id === target) : undefined;
    return [
      {
        id: matched?.id ?? 'custom',
        label: matched?.label ?? 'MCP Config',
        configPath: customConfigPath,
        format: matched?.format ?? 'mcpServers',
        isInstalled: () => true,
      },
    ];
  }
  if (target && target !== 'all') {
    const found = candidates.find((c) => c.id === target);
    if (!found) {
      const validIds = candidates.map((c) => c.id).join(', ');
      throw new Error(`Unknown target "${target}". Expected one of: ${validIds}, all`);
    }
    return [found];
  }
  const detected = candidates.filter((c) => c.isInstalled());
  return detected.length > 0 ? detected : [candidates[0]!];
}

const USE_COLOR = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const ansi = {
  cobalt: (s: string) => (USE_COLOR ? `\x1b[38;2;58;79;209m${s}\x1b[0m` : s),
  ice: (s: string) => (USE_COLOR ? `\x1b[38;2;201;214;254m${s}\x1b[0m` : s),
  sage: (s: string) => (USE_COLOR ? `\x1b[38;2;110;138;106m${s}\x1b[0m` : s),
  amber: (s: string) => (USE_COLOR ? `\x1b[38;2;224;162;58m${s}\x1b[0m` : s),
  dim: (s: string) => (USE_COLOR ? `\x1b[2m${s}\x1b[0m` : s),
  bold: (s: string) => (USE_COLOR ? `\x1b[1m${s}\x1b[0m` : s),
};

function printFuseBanner(): void {
  console.log('');
  console.log(ansi.cobalt('  ╭──────────────────────────────────────────────────────────╮'));
  console.log(
    `${ansi.cobalt('  │')}  ${ansi.bold('⚡ FUSE')}  ${ansi.dim('·')}  ${ansi.ice('On-Chain Circuit Breaker & Agent Guardrail')}   ${ansi.cobalt('│')}`,
  );
  console.log(
    `${ansi.cobalt('  │')}     ${ansi.dim('Agents get tools. You keep the kill switch & proof.')}  ${ansi.cobalt('│')}`,
  );
  console.log(ansi.cobalt('  ╰──────────────────────────────────────────────────────────╯'));
}

async function promptClientSelection(
  clients: DetectedClient[],
  actionLabel = 'link',
): Promise<DetectedClient[]> {
  console.log(`\n${ansi.bold('AI agents detected on this PC:')}`);
  clients.forEach((client, idx) => {
    console.log(`  ${ansi.cobalt(`[${idx + 1}]`)} ${client.label}`);
  });

  if (!process.stdin.isTTY || clients.length <= 1) {
    return clients;
  }

  console.log(`  ${ansi.cobalt('[a]')} All detected clients`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`\nChoose agent(s) to ${actionLabel} ${ansi.dim('[default 1]')}: `)).trim().toLowerCase();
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

function stripJsonComments(raw: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      out += '\n';
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i += 1;
    } else {
      out += ch;
    }
  }
  return out;
}

async function readMcpJsonRoot(configPath: string): Promise<Record<string, unknown>> {
  if (!existsSync(configPath)) return {};
  const raw = (await readFile(configPath, 'utf8')).trim();
  if (!raw) return {};
  const parsed = JSON.parse(stripJsonComments(raw)) as unknown;
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

function getContainerKey(format: Exclude<ClientConfigFormat, 'codex-toml'>): string {
  switch (format) {
    case 'opencode':
      return 'mcp';
    case 'zed':
      return 'context_servers';
    case 'vscode':
      return 'servers';
    default:
      return 'mcpServers';
  }
}

function parseWrapArgs(args: string[]): string[] | undefined {
  const wrapIdx = args.indexOf('wrap');
  const dashIdx = args.indexOf('--');
  return wrapIdx >= 0 && dashIdx > wrapIdx ? args.slice(dashIdx + 1) : undefined;
}

function parseTomlFuseBlock(
  raw: string,
  serverName: string,
): InstalledFuseEntry | null {
  const begin = `# BEGIN FUSE MCP (${serverName})`;
  const end = `# END FUSE MCP (${serverName})`;
  const startIdx = raw.indexOf(begin);
  const endIdx = raw.indexOf(end);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) return null;
  const block = raw.slice(startIdx, endIdx);
  const getVal = (k: string) =>
    block.match(new RegExp(`^${k}\\s*=\\s*"([^"]*)"`, 'm'))?.[1] ?? '';
  const fuseId = getVal('FUSE_ID');
  const apiKey = getVal('FUSE_API_KEY');
  const proxyUrl = getVal('FUSE_PROXY_URL');
  if (!fuseId || !apiKey) return null;
  const argsLine = block.match(/^args\s*=\s*(\[[^\n]+\])/m)?.[1];
  let wrapCommand: string[] | undefined;
  if (argsLine) {
    try {
      wrapCommand = parseWrapArgs((JSON.parse(argsLine) as unknown[]).map(String));
    } catch {
      // Ignore malformed args preview
    }
  }
  return { fuseId, apiKey, proxyUrl, wrapCommand };
}

function formatTomlFuseBlock(
  serverName: string,
  options: { fuseId: string; apiKey: string; proxyUrl: string; wrapCommand?: string[] },
): string {
  const args =
    options.wrapCommand && options.wrapCommand.length > 0
      ? ['-y', 'fuse-agent', 'wrap', '--', ...options.wrapCommand]
      : ['-y', '-p', 'fuse-agent', 'fuse-mcp'];
  return [
    `# BEGIN FUSE MCP (${serverName})`,
    `[mcp_servers.${serverName}]`,
    `command = "npx"`,
    `args = ${JSON.stringify(args)}`,
    ``,
    `[mcp_servers.${serverName}.env]`,
    `FUSE_PROXY_URL = ${JSON.stringify(options.proxyUrl)}`,
    `FUSE_ID = ${JSON.stringify(options.fuseId)}`,
    `FUSE_API_KEY = ${JSON.stringify(options.apiKey)}`,
    `# END FUSE MCP (${serverName})`,
  ].join('\n');
}

async function readInstalledFuseConfig(
  configPath: string,
  serverName: string,
  format: ClientConfigFormat = 'mcpServers',
): Promise<InstalledFuseEntry | null> {
  if (!existsSync(configPath)) return null;
  if (format === 'codex-toml') {
    return parseTomlFuseBlock(await readFile(configPath, 'utf8'), serverName);
  }

  let root: Record<string, unknown>;
  try {
    root = await readMcpJsonRoot(configPath);
  } catch {
    return null;
  }
  const containerKey = getContainerKey(format);
  const servers =
    root[containerKey] && typeof root[containerKey] === 'object' && !Array.isArray(root[containerKey])
      ? (root[containerKey] as Record<string, unknown>)
      : null;
  const entry = servers?.[serverName];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;

  const rec = entry as Record<string, unknown>;
  let envObj: Record<string, unknown> = {};
  let args: string[] = [];

  if (format === 'opencode') {
    envObj =
      rec.environment && typeof rec.environment === 'object' && !Array.isArray(rec.environment)
        ? (rec.environment as Record<string, unknown>)
        : {};
    args = Array.isArray(rec.command) ? rec.command.map(String) : [];
  } else if (format === 'zed') {
    const cmdObj =
      rec.command && typeof rec.command === 'object' && !Array.isArray(rec.command)
        ? (rec.command as Record<string, unknown>)
        : {};
    envObj =
      cmdObj.env && typeof cmdObj.env === 'object' && !Array.isArray(cmdObj.env)
        ? (cmdObj.env as Record<string, unknown>)
        : {};
    args = Array.isArray(cmdObj.args) ? cmdObj.args.map(String) : [];
  } else {
    envObj =
      rec.env && typeof rec.env === 'object' && !Array.isArray(rec.env)
        ? (rec.env as Record<string, unknown>)
        : {};
    args = Array.isArray(rec.args) ? rec.args.map(String) : [];
  }

  const fuseId = typeof envObj.FUSE_ID === 'string' ? envObj.FUSE_ID : '';
  const apiKey = typeof envObj.FUSE_API_KEY === 'string' ? envObj.FUSE_API_KEY : '';
  const proxyUrl = typeof envObj.FUSE_PROXY_URL === 'string' ? envObj.FUSE_PROXY_URL : '';
  if (!fuseId || !apiKey) return null;

  return { fuseId, apiKey, proxyUrl, wrapCommand: parseWrapArgs(args) };
}

function buildMcpEntry(
  options: {
    fuseId: string;
    apiKey: string;
    proxyUrl: string;
    wrapCommand?: string[];
  },
  format: Exclude<ClientConfigFormat, 'codex-toml'> = 'mcpServers',
): Record<string, unknown> {
  const env = {
    FUSE_PROXY_URL: options.proxyUrl,
    FUSE_ID: options.fuseId,
    FUSE_API_KEY: options.apiKey,
  };
  const args =
    options.wrapCommand && options.wrapCommand.length > 0
      ? ['-y', 'fuse-agent', 'wrap', '--', ...options.wrapCommand]
      : ['-y', '-p', 'fuse-agent', 'fuse-mcp'];

  switch (format) {
    case 'opencode':
      return {
        type: 'local',
        command: ['npx', ...args],
        environment: env,
        enabled: true,
      };
    case 'zed':
      return {
        command: {
          path: 'npx',
          args,
          env,
        },
      };
    case 'vscode':
      return {
        type: 'stdio',
        command: 'npx',
        args,
        env,
      };
    default:
      return {
        command: 'npx',
        args,
        env,
      };
  }
}

async function removeMcpServerConfig(
  configPath: string,
  serverName: string,
  format: ClientConfigFormat = 'mcpServers',
): Promise<boolean> {
  if (!existsSync(configPath)) return false;
  if (format === 'codex-toml') {
    const raw = await readFile(configPath, 'utf8');
    const escaped = serverName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\n?# BEGIN FUSE MCP \\(${escaped}\\)[\\s\\S]*?# END FUSE MCP \\(${escaped}\\)\\n?`, 'g');
    if (!re.test(raw)) return false;
    const next = raw.replace(re, '\n').trimEnd() + '\n';
    await writeFile(configPath, next, 'utf8');
    return true;
  }

  const root = await readMcpJsonRoot(configPath);
  const containerKey = getContainerKey(format);
  const servers =
    root[containerKey] && typeof root[containerKey] === 'object' && !Array.isArray(root[containerKey])
      ? ({ ...(root[containerKey] as Record<string, unknown>) })
      : null;
  if (!servers || !(serverName in servers)) return false;
  delete servers[serverName];
  root[containerKey] = servers;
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

async function upsertClientConfig(
  client: DetectedClient,
  serverName: string,
  creds: { fuseId: string; apiKey: string; proxyUrl: string; wrapCommand?: string[] },
): Promise<void> {
  await mkdir(dirname(client.configPath), { recursive: true });
  if (client.format === 'codex-toml') {
    const raw = existsSync(client.configPath) ? await readFile(client.configPath, 'utf8') : '';
    const escaped = serverName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`# BEGIN FUSE MCP \\(${escaped}\\)[\\s\\S]*?# END FUSE MCP \\(${escaped}\\)`, 'g');
    const block = formatTomlFuseBlock(serverName, creds);
    const updated = re.test(raw)
      ? raw.replace(re, block)
      : `${raw.trimEnd()}${raw.trim() ? '\n\n' : ''}${block}\n`;
    await writeFile(client.configPath, updated, 'utf8');
    return;
  }

  const root = await readMcpJsonRoot(client.configPath);
  const containerKey = getContainerKey(client.format);
  const existingServers =
    root[containerKey] && typeof root[containerKey] === 'object' && !Array.isArray(root[containerKey])
      ? (root[containerKey] as Record<string, unknown>)
      : {};
  root[containerKey] = {
    ...existingServers,
    [serverName]: buildMcpEntry(creds, client.format),
  };
  await writeFile(client.configPath, `${JSON.stringify(root, null, 2)}\n`, 'utf8');
}

async function runStatus(options: {
  target?: string;
  customConfigPath?: string;
  serverName: string;
}): Promise<void> {
  const clients = detectClients(options.target, options.customConfigPath);
  console.log('');
  for (const client of clients) {
    const installed = await readInstalledFuseConfig(
      client.configPath,
      options.serverName,
      client.format,
    );
    if (!installed) {
      console.log(`- ${client.label}: not linked`);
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
    const existing = await readInstalledFuseConfig(
      client.configPath,
      options.serverName,
      client.format,
    );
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

    await upsertClientConfig(client, options.serverName, {
      fuseId,
      apiKey,
      proxyUrl,
      wrapCommand,
    });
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
    if (await readInstalledFuseConfig(client.configPath, options.serverName, client.format)) {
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
    const removed = await removeMcpServerConfig(client.configPath, options.serverName, client.format);
    if (removed) {
      console.log(`✓ Uninstalled Fuse from ${client.label}: ${client.configPath}`);
    }
  }
  console.log('\nRestart your AI client to complete removal.\n');
}

async function promptManualCredentials(defaultOrigin: string): Promise<{
  fuseId: string;
  apiKey: string;
  origin: string;
}> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log(`\n${ansi.bold('Paste from Fuse Console → Connect AI:')}`);
    const first = (
      await rl.question(`  ${ansi.cobalt('Remote MCP URL')} or ${ansi.cobalt('Guard ID')}: `)
    ).trim();
    if (!first) {
      throw new Error('Guard ID or Remote MCP URL is required.');
    }

    if (first.startsWith('http://') || first.startsWith('https://')) {
      const parsed = new URL(first);
      const urlFuseId = parsed.searchParams.get('fuseId')?.trim() ?? '';
      const urlApiKey = parsed.searchParams.get('apiKey')?.trim() ?? '';
      if (!urlFuseId || !urlApiKey) {
        throw new Error('Remote MCP URL must contain ?fuseId=...&apiKey=fuse_sk_...');
      }
      return {
        fuseId: urlFuseId,
        apiKey: urlApiKey,
        origin: parsed.origin,
      };
    }

    const apiKey = (
      await rl.question(`  ${ansi.cobalt('API Key')} ${ansi.dim('(fuse_sk_...)')}: `)
    ).trim();
    if (!apiKey) {
      throw new Error('API key (fuse_sk_...) is required.');
    }
    return { fuseId: first, apiKey, origin: defaultOrigin };
  } finally {
    rl.close();
  }
}

async function promptInstallMethod(): Promise<'browser' | 'paste'> {
  if (!process.stdin.isTTY) return 'browser';
  console.log(`\n${ansi.bold('How would you like to connect?')}`);
  console.log(`  ${ansi.cobalt('[1]')} Browser connect ${ansi.dim('(Concordium Wallet — recommended)')}`);
  console.log(`  ${ansi.cobalt('[2]')} Paste Guard ID & API key ${ansi.dim('(or Remote MCP URL)')}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const pick = (await rl.question(`\nChoose ${ansi.dim('[1/2, default 1]')}: `)).trim();
    return pick === '2' ? 'paste' : 'browser';
  } finally {
    rl.close();
  }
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
  if (!options.customConfigPath) {
    printFuseBanner();
  }
  let clients = detectClients(options.target, options.customConfigPath);
  if (!options.target && !options.customConfigPath) {
    clients = await promptClientSelection(clients);
  }
  let origin = normalizeOrigin(options.proxyInput);

  let fuseId = options.fuseId?.trim() || '';
  let apiKey = options.apiKey?.trim() || '';
  let proxyUrl = normalizeProxyUrl(options.proxyInput);

  if (!fuseId || !apiKey) {
    const method = await promptInstallMethod();

    if (method === 'paste') {
      const manual = await promptManualCredentials(origin);
      fuseId = manual.fuseId;
      apiKey = manual.apiKey;
      origin = manual.origin;
      proxyUrl = normalizeProxyUrl(origin);
    } else {
      console.log(`\n${ansi.bold('Target:')} ${clients.map((c) => c.label).join(', ')}`);
      console.log(`${ansi.dim(`Opening Concordium Wallet pairing at ${origin} ...`)}`);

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

      console.log(`\n  Pair Code: ${ansi.cobalt(ansi.bold(started.pairCode))}`);
      console.log(`  Approve:   ${ansi.ice(started.approveUrl)}\n`);
      openBrowserUrl(started.approveUrl);

      const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
      let tick = 0;
      const spinner = process.stdout.isTTY
        ? setInterval(() => {
            const frame = ansi.cobalt(frames[tick++ % frames.length]!);
            process.stdout.write(`\r  ${frame} Waiting for approval in Fuse Console ${ansi.dim(`(${started.pairCode})`)}...`);
          }, 120)
        : null;

      try {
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
      } finally {
        if (spinner) {
          clearInterval(spinner);
          process.stdout.write('\r\x1b[K');
        }
      }

      if (!fuseId || !apiKey) {
        throw new Error('Timed out waiting for Fuse Console approval.');
      }
    }
  }

  for (const client of clients) {
    await upsertClientConfig(client, options.serverName, {
      fuseId,
      apiKey,
      proxyUrl,
      wrapCommand: options.wrapCommand,
    });
  }

  console.log('');
  console.log(ansi.sage('  ╭──────────────────────────────────────────────────────────╮'));
  console.log(`${ansi.sage('  │')}  ${ansi.bold('⚡ FUSE BREAKER ARMED')}                                    ${ansi.sage('│')}`);
  console.log(ansi.sage('  ╰──────────────────────────────────────────────────────────╯'));
  for (const client of clients) {
    console.log(`  ${ansi.sage('✓')} Linked ${ansi.bold(client.label)} ${ansi.dim(`(${client.configPath})`)}`);
  }
  console.log(`\n  ${ansi.bold('Guard ID:')}  ${ansi.ice(fuseId)}`);
  console.log(`  ${ansi.bold('Remote MCP:')}`);
  console.log(`    ${ansi.dim(`${origin}/api/mcp?fuseId=${encodeURIComponent(fuseId)}&apiKey=${encodeURIComponent(apiKey)}`)}`);
  console.log(`\n  ${ansi.amber('→')} Restart your AI client to activate Fuse. ${ansi.dim('Run `npx fuse-agent status` anytime.')}\n`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
