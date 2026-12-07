import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  timingSafeEqual,
  verify,
  type KeyObject,
} from 'node:crypto';
import {
  verifyMessageSignature,
  type AccountAddress,
  type AccountInfo,
  type AccountTransactionSignature,
} from '@concordium/web-sdk';
import type { OperatorSignature } from './types.js';

export interface Ed25519KeyPair {
  publicKeyHex: string;
  privateKeyHex: string;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const v = record[key];
      if (v !== undefined) {
        sorted[key] = sortValue(v);
      }
    }
    return sorted;
  }
  return value;
}

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function computeFuseIdHex(seedInput: string | Uint8Array): string {
  return sha256Hex(seedInput);
}

export function generateEd25519KeyPair(): Ed25519KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });
  return {
    publicKeyHex: Buffer.from(pubDer).toString('hex'),
    privateKeyHex: Buffer.from(privDer).toString('hex'),
  };
}

export function deriveEd25519KeyPairFromSeed(seed: string): Ed25519KeyPair {
  const seedBytes = createHash('sha256').update(seed).digest();
  const pkcs8Prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
  const privDer = Buffer.concat([pkcs8Prefix, seedBytes]);
  const privateKey = createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' });
  const publicKey = createPublicKey(privateKey);
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  return {
    publicKeyHex: Buffer.from(pubDer).toString('hex'),
    privateKeyHex: Buffer.from(privDer).toString('hex'),
  };
}

function loadPrivateKey(privateKeyHex: string): KeyObject {
  const buf = Buffer.from(privateKeyHex, 'hex');
  if (buf.length === 32) {
    const pkcs8Prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
    return createPrivateKey({
      key: Buffer.concat([pkcs8Prefix, buf]),
      format: 'der',
      type: 'pkcs8',
    });
  }
  return createPrivateKey({ key: buf, format: 'der', type: 'pkcs8' });
}

function loadPublicKey(publicKeyHex: string): KeyObject {
  const buf = Buffer.from(publicKeyHex, 'hex');
  if (buf.length === 32) {
    const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
    return createPublicKey({
      key: Buffer.concat([spkiPrefix, buf]),
      format: 'der',
      type: 'spki',
    });
  }
  return createPublicKey({ key: buf, format: 'der', type: 'spki' });
}

export function signCanonical(payload: unknown, privateKeyHex: string): string {
  const message = Buffer.from(canonicalJson(payload), 'utf8');
  const key = loadPrivateKey(privateKeyHex);
  return sign(null, message, key).toString('hex');
}

export function verifyCanonical(
  payload: unknown,
  signatureHex: string,
  publicKeyHex: string,
): boolean {
  try {
    const message = Buffer.from(canonicalJson(payload), 'utf8');
    const key = loadPublicKey(publicKeyHex);
    return verify(null, message, key, Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}

export interface ConcordiumAccountResolver {
  getAccountInfo(
    accountAddress: string,
  ): Promise<Pick<AccountInfo, 'accountThreshold' | 'accountCredentials' | 'accountAddress'>>;
}

export interface VerifyOperatorOptions {
  expectedPrincipalAccount: string;
  expectedPrincipalPublicKey: string;
  accountResolver?: ConcordiumAccountResolver;
}

const ACCOUNT_INFO_TTL_MS = 60_000;
const accountInfoCache = new Map<
  string,
  { info: Awaited<ReturnType<ConcordiumAccountResolver['getAccountInfo']>>; expiresAt: number }
>();

async function resolveAccountInfoCached(
  resolver: ConcordiumAccountResolver,
  accountAddress: string,
) {
  const now = Date.now();
  const hit = accountInfoCache.get(accountAddress);
  if (hit && hit.expiresAt > now) {
    return hit.info;
  }
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const info = await resolver.getAccountInfo(accountAddress);
      accountInfoCache.set(accountAddress, { info, expiresAt: Date.now() + ACCOUNT_INFO_TTL_MS });
      return info;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/**
 * Verifies an OperatorSignature (either Ed25519 keypair or Concordium Wallet message signature).
 */
export async function verifyOperatorSignature(
  payload: unknown,
  operatorSignature: OperatorSignature,
  options: VerifyOperatorOptions,
): Promise<boolean> {
  if (operatorSignature.type === 'ed25519') {
    if (!timingSafeEqualHex(operatorSignature.publicKey, options.expectedPrincipalPublicKey)) {
      return false;
    }
    return verifyCanonical(payload, operatorSignature.signature, operatorSignature.publicKey);
  }

  if (operatorSignature.accountAddress !== options.expectedPrincipalAccount) {
    return false;
  }
  if (!options.accountResolver) {
    return false;
  }

  try {
    const accountInfo = await resolveAccountInfoCached(
      options.accountResolver,
      operatorSignature.accountAddress,
    );
    const message = canonicalJson(payload);
    return await verifyMessageSignature(
      message,
      operatorSignature.signature as unknown as AccountTransactionSignature,
      accountInfo as Pick<
        AccountInfo,
        'accountThreshold' | 'accountCredentials' | 'accountAddress'
      > & { accountAddress: AccountAddress.Type },
    );
  } catch {
    return false;
  }
}

export function generateFuseApiKey(): string {
  return `fuse_sk_${randomBytes(24).toString('hex')}`;
}

export function hashApiKey(apiKey: string): string {
  return sha256Hex(apiKey.trim());
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length !== normB.length || normA.length === 0) {
    return false;
  }
  try {
    return timingSafeEqual(Buffer.from(normA, 'hex'), Buffer.from(normB, 'hex'));
  } catch {
    return false;
  }
}

export function encodeBase64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function decodeBase64UrlJson<T = unknown>(token: string): T {
  const raw = Buffer.from(token, 'base64url').toString('utf8');
  return JSON.parse(raw) as T;
}

export function randomNonce(bytes = 16): string {
  return randomBytes(bytes).toString('hex');
}
