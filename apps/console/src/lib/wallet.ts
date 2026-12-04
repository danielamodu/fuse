'use client';

import {
  detectConcordiumProvider,
  type WalletApi,
} from '@concordium/browser-wallet-api-helpers';

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (value !== null && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(rec).sort()) {
      if (rec[k] !== undefined) {
        out[k] = sortValue(rec[k]);
      }
    }
    return out;
  }
  return value;
}

export function clientCanonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

export async function clientSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomClientNonce(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function connectConcordiumWallet(): Promise<{
  provider: WalletApi;
  accountAddress: string;
}> {
  const provider = await detectConcordiumProvider(2000);
  const accounts = await provider.requestAccounts();
  if (!accounts || accounts.length === 0) {
    throw new Error('No Concordium accounts authorized in wallet extension');
  }
  return {
    provider,
    accountAddress: accounts[0]!,
  };
}

export async function requestWalletHumanityProof(
  provider: WalletApi,
): Promise<Record<string, unknown> | undefined> {
  const challengeBytes = new Uint8Array(32);
  crypto.getRandomValues(challengeBytes);
  const challengeHex = Array.from(challengeBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  try {
    const vp = await provider.requestVerifiablePresentation(challengeHex, [
      {
        statement: [
          {
            type: 'AttributeInSet',
            attributeTag: 'idDocType',
            set: ['0', '1', '2', '3', '4', '5'],
          },
        ],
      } as unknown as Parameters<WalletApi['requestVerifiablePresentation']>[1][number],
    ]);
    return vp as unknown as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export async function signWithConcordiumWallet(
  provider: WalletApi,
  accountAddress: string,
  payload: unknown,
): Promise<{
  type: 'concordium-account';
  accountAddress: string;
  signature: Record<string, Record<string, string>>;
}> {
  const message = clientCanonicalJson(payload);
  const sig = await provider.signMessage(accountAddress, message);
  return {
    type: 'concordium-account',
    accountAddress,
    signature: sig as unknown as Record<string, Record<string, string>>,
  };
}

export function formatMicroUnits(amount: string, asset: string): string {
  try {
    const raw = BigInt(amount || '0');
    const whole = raw / 1_000_000n;
    const frac = (raw % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
    const formatted = frac ? `${whole.toString()}.${frac}` : whole.toString();
    return `${formatted} ${asset}`;
  } catch {
    return `${amount} ${asset}`;
  }
}

export function shortenHash(value?: string | null, head = 10, tail = 6): string {
  if (!value) return '—';
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}
