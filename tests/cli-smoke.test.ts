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
  it('prints help and generates MCP config (both native and wrapped)', async () => {
    const help = await execFileAsync('node', [CLI_BIN, '--help']);
    expect(help.stdout).toContain('On-Chain Concordium Circuit Breaker');

    const mcpNative = await execFileAsync('node', [
      CLI_BIN,
      'mcp',
      'config',
      '--fuse',
      'abc123',
      '--api-key',
      'fuse_sk_demo',
    ]);
    const parsedNative = JSON.parse(mcpNative.stdout) as {
      mcpServers: { fuse?: { command: string; args: string[] } };
    };
    expect(parsedNative.mcpServers.fuse?.args).toEqual(['fuse-mcp']);

    const mcpWrap = await execFileAsync('node', [
      CLI_BIN,
      'mcp',
      'config',
      '--fuse',
      'abc123',
      '--api-key',
      'fuse_sk_demo',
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
        JSON.stringify({ mcpServers: { existing: { command: 'node', args: ['other.js'] } } }),
        'utf8',
      );
      await execFileAsync('node', [
        CLI_BIN,
        'install',
        '--config',
        cfgPath,
        '--fuse',
        'test-id',
        '--api-key',
        'fuse_sk_test',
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

      await execFileAsync('node', [
        CLI_BIN,
        'modify',
        '--config',
        cfgPath,
        '--fuse',
        'test-id-2',
        '--api-key',
        'fuse_sk_updated',
      ]);
      const modified = JSON.parse(await readFile(cfgPath, 'utf8')) as {
        mcpServers: Record<string, { env?: Record<string, string> }>;
      };
      expect(modified.mcpServers.fuse?.env).toEqual({
        FUSE_PROXY_URL: 'https://app.fuse.rent/api',
        FUSE_ID: 'test-id-2',
        FUSE_API_KEY: 'fuse_sk_updated',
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
});
