import { randomBytes } from 'node:crypto';

export interface CliPairingRecord {
  pairCode: string;
  pairSecret: string;
  targets: string[];
  createdAtMs: number;
  expiresAtMs: number;
  status: 'PENDING' | 'APPROVED';
  fuseId?: string;
  apiKey?: string;
  proxyUrl?: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __fusePairings: Map<string, CliPairingRecord> | undefined;
}

const PAIRING_TTL_MS = 10 * 60_000;

function getStore(): Map<string, CliPairingRecord> {
  if (!globalThis.__fusePairings) {
    globalThis.__fusePairings = new Map();
  }
  const now = Date.now();
  for (const [code, rec] of globalThis.__fusePairings.entries()) {
    if (rec.expiresAtMs <= now) {
      globalThis.__fusePairings.delete(code);
    }
  }
  return globalThis.__fusePairings;
}

export function createPairing(targets: string[] = []): CliPairingRecord {
  const store = getStore();
  const pairCode = randomBytes(4).toString('hex').toUpperCase();
  const pairSecret = randomBytes(24).toString('hex');
  const now = Date.now();
  const record: CliPairingRecord = {
    pairCode,
    pairSecret,
    targets: targets.slice(0, 8),
    createdAtMs: now,
    expiresAtMs: now + PAIRING_TTL_MS,
    status: 'PENDING',
  };
  store.set(pairCode, record);
  return record;
}

export function getPairingStatus(
  pairCode: string,
  pairSecret: string,
): { found: boolean; expired?: boolean; record?: CliPairingRecord } {
  const store = getStore();
  const rec = store.get(pairCode.toUpperCase());
  if (!rec) return { found: false };
  if (rec.pairSecret !== pairSecret) return { found: false };
  if (rec.expiresAtMs <= Date.now()) {
    store.delete(rec.pairCode);
    return { found: false, expired: true };
  }
  return { found: true, record: rec };
}

export function getPairingPublicInfo(pairCode: string): {
  found: boolean;
  expired?: boolean;
  status?: 'PENDING' | 'APPROVED';
  targets?: string[];
  expiresAt?: string;
} {
  const store = getStore();
  const rec = store.get(pairCode.toUpperCase());
  if (!rec) return { found: false };
  if (rec.expiresAtMs <= Date.now()) {
    store.delete(rec.pairCode);
    return { found: false, expired: true };
  }
  return {
    found: true,
    status: rec.status,
    targets: rec.targets,
    expiresAt: new Date(rec.expiresAtMs).toISOString(),
  };
}

export function approvePairing(
  pairCode: string,
  data: { fuseId: string; apiKey: string; proxyUrl: string },
): boolean {
  const store = getStore();
  const rec = store.get(pairCode.toUpperCase());
  if (!rec || rec.expiresAtMs <= Date.now()) {
    return false;
  }
  rec.status = 'APPROVED';
  rec.fuseId = data.fuseId;
  rec.apiKey = data.apiKey;
  rec.proxyUrl = data.proxyUrl;
  return true;
}

export function consumeApprovedPairing(pairCode: string): void {
  getStore().delete(pairCode.toUpperCase());
}
