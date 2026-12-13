import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  generateEd25519KeyPair,
  sha256Hex,
} from '../packages/fuse/src/core/crypto.js';
import { ForensicLedger } from '../packages/fuse/src/core/forensics.js';
import { CONCORDIUM_TESTNET_CAIP2 } from '../packages/fuse/src/core/types.js';

const execFileAsync = promisify(execFile);
const CLI_BIN = resolve('packages/fuse/dist/cli.js');

describe('M3-T3: fuse CLI smoke tests', () => {
  it('rejects --fuse and distinguishes Guard IDs from fuse_sk_ API keys', async () => {
    try {
      await execFileAsync('node', [CLI_BIN, 'install', '--fuse', 'a'.repeat(64)]);
      throw new Error('expected the CLI to reject --fuse');
    } catch (err) {
      const failure = err as { code?: number; stderr?: string };
      expect(failure.code).toBe(1);
      expect(String(failure.stderr)).toContain('no longer need --fuse');
    }

    try {
      await execFileAsync('node', [CLI_BIN, 'install', '--api-key', 'a'.repeat(64)]);
      throw new Error('expected the CLI to reject a 64-char hex Guard ID passed to --api-key');
    } catch (err) {
      const failure = err as { code?: number; stderr?: string };
      expect(failure.code).toBe(1);
      expect(String(failure.stderr)).toContain('looks like a Guard ID');
      expect(String(failure.stderr)).toContain('fuse_sk_');
    }
  });

  it('prints help and generates MCP config (both native and wrapped)', async () => {
    const help = await execFileAsync('node', [CLI_BIN, '--help']);
    expect(help.stdout).toContain('On-Chain Concordium Circuit Breaker');

    const dir = await mkdtemp(join(tmpdir(), 'fuse-mcp-'));
    const cfgPath = join(dir, 'claude_desktop_config.json');
    await writeFile(
      cfgPath,
      JSON.stringify({
        mcpServers: {
          fuse: {
            command: 'npx',
            args: ['fuse-mcp'],
            env: {
              FUSE_PROXY_URL: 'https://app.fuse.rent/api',
              FUSE_ID: 'abc123',
              FUSE_API_KEY: 'fuse_sk_demo',
            },
          },
        },
      }),
      'utf8',
    );

    const mcpNative = await execFileAsync('node', [CLI_BIN, 'mcp', 'config', '--config', cfgPath]);
    const parsedNative = JSON.parse(mcpNative.stdout) as {
      mcpServers: { fuse?: { command: string; args: string[]; env?: Record<string, string> } };
    };
    expect(parsedNative.mcpServers.fuse?.args).toEqual(['fuse-mcp']);
    expect(parsedNative.mcpServers.fuse?.env).toEqual({
      FUSE_PROXY_URL: 'https://app.fuse.rent/api',
      FUSE_ID: 'abc123',
      FUSE_API_KEY: 'fuse_sk_demo',
    });

    const mcpWrap = await execFileAsync('node', [
      CLI_BIN,
      'mcp',
      'config',
      '--config',
      cfgPath,
      '--',
      'npx',
      '-y',
      '@modelcontextprotocol/server-github',
    ]);
    const parsedWrap = JSON.parse(mcpWrap.stdout) as {
      mcpServers: { 'fuse-wrapped'?: { args: string[] } };
    };
    expect(parsedWrap.mcpServers['fuse-wrapped']?.args).toContain('wrap');
    expect(parsedWrap.mcpServers['fuse-wrapped']?.args).toContain(
      '@modelcontextprotocol/server-github',
    );
  });

  it('creates signed policy JSON and verifies Article 12 audit bundle', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fuse-cli-'));
    try {
      const policyPath = join(dir, 'policy.json');
      await execFileAsync('node', [
        CLI_BIN,
        'policy',
        'create',
        '--origins',
        'https://seller.test',
        '--out',
        policyPath,
      ]);

      const keys = generateEd25519KeyPair();
      const ledger = new ForensicLedger(keys);
      const fuseId = sha256Hex('cli-audit-test');
      await ledger.append({
        fuseId,
        kind: 'FUSE_CREATED',
        principalAccount: '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB',
        principalZkCommitment: sha256Hex('zk'),
        agentTokenAddress: 'JyP9TtQC3HCNrTYR3sc2T',
        network: CONCORDIUM_TESTNET_CAIP2,
      });
      const bundle = await ledger.exportArticle12Bundle(fuseId);
      const bundlePath = join(dir, 'bundle.json');
      await writeFile(bundlePath, JSON.stringify(bundle, null, 2), 'utf8');

      const verifyRes = await execFileAsync('node', [
        CLI_BIN,
        'audit',
        'verify',
        bundlePath,
      ]);
      const parsedVerify = JSON.parse(verifyRes.stdout) as { valid: boolean; totalEvents: number };
      expect(parsedVerify.valid).toBe(true);
      expect(parsedVerify.totalEvents).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('installs linked mcpServers config cleanly without overwriting existing servers', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fuse-install-'));
    try {
      const cfgPath = join(dir, 'claude_desktop_config.json');
      await writeFile(
        cfgPath,
        JSON.stringify({
          mcpServers: {
            existing: { command: 'node', args: ['other.js'] },
            fuse: {
              command: 'npx',
              args: ['fuse-mcp'],
              env: {
                FUSE_PROXY_URL: 'https://app.fuse.rent/api',
                FUSE_ID: 'test-id',
                FUSE_API_KEY: 'fuse_sk_test',
              },
            },
          },
        }),
        'utf8',
      );
      await execFileAsync('node', [
        CLI_BIN,
        'install',
        '--config',
        cfgPath,
        '--proxy',
        'https://app.fuse.rent',
      ]);
      const updated = JSON.parse(await readFile(cfgPath, 'utf8')) as {
        mcpServers: Record<string, { command: string; args: string[]; env?: Record<string, string> }>;
      };
      expect(updated.mcpServers.existing).toEqual({ command: 'node', args: ['other.js'] });
      expect(updated.mcpServers.fuse?.env).toEqual({
        FUSE_PROXY_URL: 'https://app.fuse.rent/api',
        FUSE_ID: 'test-id',
        FUSE_API_KEY: 'fuse_sk_test',
      });

      const statusRes = await execFileAsync('node', [CLI_BIN, 'status', '--config', cfgPath]);
      expect(statusRes.stdout).toContain('LINKED');
      expect(statusRes.stdout).toContain('test-id');

      await execFileAsync('node', [CLI_BIN, 'modify', '--config', cfgPath]);
      const modified = JSON.parse(await readFile(cfgPath, 'utf8')) as {
        mcpServers: Record<string, { env?: Record<string, string> }>;
      };
      expect(modified.mcpServers.fuse?.env).toEqual({
        FUSE_PROXY_URL: 'https://app.fuse.rent/api',
        FUSE_ID: 'test-id',
        FUSE_API_KEY: 'fuse_sk_test',
      });
      expect(modified.mcpServers.existing).toBeDefined();

      await execFileAsync('node', [CLI_BIN, 'uninstall', '--config', cfgPath]);
      const afterUninstall = JSON.parse(await readFile(cfgPath, 'utf8')) as {
        mcpServers: Record<string, unknown>;
      };
      expect(afterUninstall.mcpServers.fuse).toBeUndefined();
      expect(afterUninstall.mcpServers.existing).toEqual({ command: 'node', args: ['other.js'] });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('installs, inspects, and uninstalls OpenCode (mcp) and Zed (context_servers) native formats', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fuse-formats-'));
    try {
      const openCodePath = join(dir, 'opencode.json');
      await writeFile(
        openCodePath,
        JSON.stringify({
          model: 'claude-sonnet',
          mcp: {
            fuse: {
              type: 'local',
              command: ['npx'],
              args: ['fuse-mcp'],
              environment: {
                FUSE_PROXY_URL: 'https://app.fuse.rent/api',
                FUSE_ID: 'oc-guard',
                FUSE_API_KEY: 'fuse_sk_oc',
              },
              enabled: true,
            },
          },
        }),
        'utf8',
      );
      await execFileAsync('node', [CLI_BIN, 'install', 'opencode', '--config', openCodePath]);
      const ocJson = JSON.parse(await readFile(openCodePath, 'utf8')) as {
        model: string;
        mcp: Record<string, { type: string; enabled: boolean; command: unknown; environment?: Record<string, string> }>;
      };
      expect(ocJson.model).toBe('claude-sonnet');
      expect(ocJson.mcp.fuse?.type).toBe('local');
      expect(ocJson.mcp.fuse?.enabled).toBe(true);
      expect(JSON.stringify(ocJson.mcp.fuse?.command)).toContain('fuse-mcp');
      expect(ocJson.mcp.fuse?.environment?.FUSE_ID).toBe('oc-guard');

      const ocStatus = await execFileAsync('node', [CLI_BIN, 'status', 'opencode', '--config', openCodePath]);
      expect(ocStatus.stdout).toContain('oc-guard');
      await execFileAsync('node', [CLI_BIN, 'uninstall', 'opencode', '--config', openCodePath]);
      const ocAfter = JSON.parse(await readFile(openCodePath, 'utf8')) as { mcp: Record<string, unknown> };
      expect(ocAfter.mcp.fuse).toBeUndefined();

      const zedPath = join(dir, 'settings.json');
      await writeFile(
        zedPath,
        JSON.stringify({
          theme: 'One Dark',
          context_servers: {
            fuse: {
              command: {
                path: 'npx',
                args: ['fuse-mcp'],
                env: {
                  FUSE_PROXY_URL: 'https://app.fuse.rent/api',
                  FUSE_ID: 'zed-guard',
                  FUSE_API_KEY: 'fuse_sk_zed',
                },
              },
            },
          },
        }),
        'utf8',
      );
      await execFileAsync('node', [CLI_BIN, 'install', 'zed', '--config', zedPath]);
      const zedJson = JSON.parse(await readFile(zedPath, 'utf8')) as {
        theme: string;
        context_servers: Record<string, { command: { path: string; args: string[]; env: Record<string, string> } }>;
      };
      expect(zedJson.theme).toBe('One Dark');
      expect(zedJson.context_servers.fuse?.command.path).toBe('npx');
      expect(zedJson.context_servers.fuse?.command.args).toEqual(['-y', '-p', 'fuse-agent', 'fuse-mcp']);
      expect(zedJson.context_servers.fuse?.command.env.FUSE_ID).toBe('zed-guard');

      const zedStatus = await execFileAsync('node', [CLI_BIN, 'status', 'zed', '--config', zedPath]);
      expect(zedStatus.stdout).toContain('zed-guard');
      await execFileAsync('node', [CLI_BIN, 'uninstall', 'zed', '--config', zedPath]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('prints Fuse banner and detected agents cleanly without TDZ errors', async () => {
    try {
      await execFileAsync('node', [
        CLI_BIN,
        'install',
        '--proxy',
        'http://127.0.0.1:1',
      ]);
    } catch (err) {
      const execErr = err as { stdout?: string; stderr?: string };
      expect(execErr.stdout ?? '').toContain('FUSE');
      expect(execErr.stdout ?? '').toContain('AI agents detected on this PC:');
      expect(execErr.stderr ?? '').not.toContain('Cannot read properties of undefined');
    }
  });
});
