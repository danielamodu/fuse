#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import {
  ConcordiumFuseContractClient,
  LocalFuseContractSimulator,
} from '../contract/fuse-contract.js';
import {
  canonicalJson,
  deriveEd25519KeyPairFromSeed,
  generateEd25519KeyPair,
  randomNonce,
  sha256Hex,
  signCanonical,
} from '../core/crypto.js';
import { verifyForensicChain, type Article12Bundle } from '../core/forensics.js';
import { issueFusePolicy } from '../core/policy.js';
import { ConcordiumRegistryClient } from '../core/registry.js';
import {
  CONCORDIUM_TESTNET_CAIP2,
  type OperatorAuthEnvelope,
  type SignedFusePolicyV1,
} from '../core/types.js';
import { buildMcpClientConfig } from '../mcp/server.js';
import { startFuseMcpWrapper } from '../mcp/wrapper.js';
import { FuseClient } from '../sdk/index.js';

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
  fuse <command> [options]

Commands:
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

function signEnvelope(
  action: OperatorAuthEnvelope['action'],
  fuseId: string,
  payload: unknown,
  privateKeyHex: string,
  publicKeyHex?: string,
): OperatorAuthEnvelope {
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

  if (!cmd || flags.help || cmd === 'help') {
    printHelp();
    return;
  }

  if (cmd === 'agent' && sub === 'verify') {
    const payTo = positionals[2];
    if (!payTo) throw new Error('Usage: fuse agent verify <payTo>');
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
      const envelope = signEnvelope(cmd, fuseId, { fuseId, action: cmd }, priv, pub);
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
    const envelope = signEnvelope(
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
    const bundle = JSON.parse(await readFile(file, 'utf8')) as Article12Bundle;
    const res = verifyForensicChain(bundle.events, bundle.issuerPublicKey);
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exitCode = 1;
    return;
  }

  if (cmd === 'mcp' && sub === 'config') {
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
