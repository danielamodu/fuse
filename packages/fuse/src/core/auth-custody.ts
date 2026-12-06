import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import {
  generateEd25519KeyPair,
  randomNonce,
  verifyOperatorSignature,
  type ConcordiumAccountResolver,
  type Ed25519KeyPair,
} from './crypto.js';
import type { OperatorSignature } from './types.js';

export interface LoginChallenge {
  nonce: string;
  accountAddress: string;
  message: string;
  issuedAt: string;
  expiresAt: string;
}

export interface VerifiedSession {
  accountAddress: string;
  mode: 'wallet' | 'sandbox';
  issuedAt: number;
  expiresAt: number;
}

export class SessionManager {
  private readonly secretKey: Buffer;
  private readonly challengeTtlMs: number;
  private readonly sessionTtlMs: number;
  private readonly pendingChallenges = new Map<string, LoginChallenge>();

  constructor(
    secretSeed?: string,
    options?: { challengeTtlMs?: number; sessionTtlMs?: number },
  ) {
    const seed = secretSeed?.trim() || 'fuse-default-dev-session-secret-change-in-prod';
    this.secretKey = createHash('sha256').update(seed).digest();
    this.challengeTtlMs = options?.challengeTtlMs ?? 5 * 60 * 1000;
    this.sessionTtlMs = options?.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000;
  }

  createChallenge(accountAddress: string, nowMs = Date.now()): LoginChallenge {
    const normalized = accountAddress.trim();
    if (normalized.length < 10) {
      throw new Error('Invalid Concordium account address');
    }
    const nonce = randomNonce(16);
    const issuedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + this.challengeTtlMs).toISOString();
    const challenge: LoginChallenge = {
      nonce,
      accountAddress: normalized,
      message: `Fuse Operator Sign-In\nAccount: ${normalized}\nNonce: ${nonce}\nIssued: ${issuedAt}`,
      issuedAt,
      expiresAt,
    };
    this.pendingChallenges.set(nonce, challenge);
    // Prune expired challenges lazily
    for (const [k, v] of this.pendingChallenges.entries()) {
      if (Date.parse(v.expiresAt) < nowMs) {
        this.pendingChallenges.delete(k);
      }
    }
    return challenge;
  }

  async verifyChallengeAndIssueToken(input: {
    nonce: string;
    accountAddress: string;
    signature: OperatorSignature;
    accountResolver?: ConcordiumAccountResolver;
    nowMs?: number;
  }): Promise<{ ok: boolean; token?: string; session?: VerifiedSession; reason?: string }> {
    const nowMs = input.nowMs ?? Date.now();
    const challenge = this.pendingChallenges.get(input.nonce);
    if (!challenge) {
      return { ok: false, reason: 'Challenge nonce missing or already used' };
    }
    if (challenge.accountAddress !== input.accountAddress.trim()) {
      return { ok: false, reason: 'Account address mismatch' };
    }
    if (nowMs > Date.parse(challenge.expiresAt)) {
      this.pendingChallenges.delete(input.nonce);
      return { ok: false, reason: 'Login challenge expired' };
    }

    const valid = await verifyOperatorSignature(challenge.message, input.signature, {
      expectedPrincipalAccount: challenge.accountAddress,
      expectedPrincipalPublicKey:
        input.signature.type === 'ed25519' ? input.signature.publicKey : '',
      accountResolver: input.accountResolver,
    });

    if (!valid) {
      return { ok: false, reason: 'Wallet signature verification failed' };
    }

    this.pendingChallenges.delete(input.nonce);
    const token = this.issueToken(challenge.accountAddress, 'wallet', nowMs);
    const session = this.verifyToken(token, nowMs) ?? undefined;
    return { ok: true, token, session };
  }

  issueToken(
    accountAddress: string,
    mode: 'wallet' | 'sandbox' = 'wallet',
    nowMs = Date.now(),
  ): string {
    const payload: VerifiedSession = {
      accountAddress,
      mode,
      issuedAt: nowMs,
      expiresAt: nowMs + this.sessionTtlMs,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.secretKey).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyToken(token: string | undefined | null, nowMs = Date.now()): VerifiedSession | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, providedSig] = token.split('.', 2);
    if (!encoded || !providedSig) return null;

    const expectedSig = createHmac('sha256', this.secretKey)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as VerifiedSession;
      if (!parsed.accountAddress || typeof parsed.expiresAt !== 'number') {
        return null;
      }
      if (nowMs > parsed.expiresAt) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }
}

export interface EncryptedCustodyRecord {
  fuseId: string;
  publicKeyHex: string;
  encryptedPrivateKey: string; // base64(iv + authTag + ciphertext)
  createdAt: string;
}

export class CustodyVault {
  private readonly masterKey: Buffer;
  private readonly keysByFuse = new Map<string, EncryptedCustodyRecord>();

  constructor(masterSecret?: string) {
    const seed = masterSecret?.trim() || 'fuse-default-dev-vault-key-change-in-prod';
    this.masterKey = createHash('sha256').update(seed).digest();
  }

  encryptSecret(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.masterKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([iv, authTag, encrypted]).toString('base64');
  }

  decryptSecret(payloadB64: string): string {
    const buf = Buffer.from(payloadB64, 'base64');
    if (buf.length < 29) {
      throw new Error('Malformed encrypted payload');
    }
    const iv = buf.subarray(0, 12);
    const authTag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', this.masterKey, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }

  provisionGuardCustody(fuseId: string): EncryptedCustodyRecord {
    const existing = this.keysByFuse.get(fuseId);
    if (existing) return existing;

    const kp = generateEd25519KeyPair();
    const record: EncryptedCustodyRecord = {
      fuseId,
      publicKeyHex: kp.publicKeyHex,
      encryptedPrivateKey: this.encryptSecret(kp.privateKeyHex),
      createdAt: new Date().toISOString(),
    };
    this.keysByFuse.set(fuseId, record);
    return record;
  }

  unsealGuardCustody(record: EncryptedCustodyRecord): Ed25519KeyPair {
    const privateKeyHex = this.decryptSecret(record.encryptedPrivateKey);
    return {
      publicKeyHex: record.publicKeyHex,
      privateKeyHex,
    };
  }

  getGuardCustody(fuseId: string): EncryptedCustodyRecord | undefined {
    return this.keysByFuse.get(fuseId);
  }
}
