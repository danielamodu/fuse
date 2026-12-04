import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  canonicalJson,
  randomNonce,
  sha256Hex,
  signCanonical,
  verifyCanonical,
  type Ed25519KeyPair,
} from './crypto.js';
import { AsyncMutex } from './state-store.js';
import {
  FuseForensicEventPayloadV1Schema,
  FuseForensicEventV1Schema,
  GENESIS_AUDIT_HASH,
  type FuseForensicEventPayloadV1,
  type FuseForensicEventV1,
} from './types.js';

export type AppendForensicEventInput = Omit<
  FuseForensicEventPayloadV1,
  'version' | 'eventId' | 'sequence' | 'prevEventHash' | 'timestamp'
> & {
  timestamp?: string;
};

export interface ChainVerificationResult {
  valid: boolean;
  totalEvents: number;
  latestRoot: string;
  brokenIndex?: number;
  reason?: string;
}

export interface Article12Bundle {
  standard: 'EU_AI_ACT_ARTICLE_12_AND_14';
  generatedAt: string;
  fuseId: string;
  issuerPublicKey: string;
  onChainContract?: {
    network: string;
    contractIndex: string;
    contractSubindex: string;
    latestAuditRoot?: string;
  };
  chainVerification: ChainVerificationResult;
  events: FuseForensicEventV1[];
}

export class ForensicLedger {
  private readonly issuerKeys: Ed25519KeyPair;
  private readonly filePath?: string;
  private readonly mutex = new AsyncMutex();
  private eventsByFuse = new Map<string, FuseForensicEventV1[]>();
  private loaded = false;

  constructor(issuerKeys: Ed25519KeyPair, options?: { filePath?: string }) {
    this.issuerKeys = issuerKeys;
    this.filePath = options?.filePath;
  }

  get publicKeyHex(): string {
    return this.issuerKeys.publicKeyHex;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded || !this.filePath) {
      this.loaded = true;
      return;
    }
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, FuseForensicEventV1[]>;
      if (parsed && typeof parsed === 'object') {
        this.eventsByFuse = new Map(Object.entries(parsed));
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    if (!this.filePath) return;
    await mkdir(dirname(this.filePath), { recursive: true });
    const obj = Object.fromEntries(this.eventsByFuse.entries());
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(obj, null, 2), 'utf8');
    for (let i = 0; i < 5; i++) {
      try {
        await rename(tmp, this.filePath);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'EBUSY') throw err;
        await new Promise((r) => setTimeout(r, 20 * (i + 1)));
      }
    }
  }

  async append(input: AppendForensicEventInput): Promise<FuseForensicEventV1> {
    return this.mutex.runExclusive(async () => {
      await this.ensureLoaded();
      const existing = this.eventsByFuse.get(input.fuseId) ?? [];
      const sequence = existing.length;
      const prevEventHash =
        sequence === 0 ? GENESIS_AUDIT_HASH : existing[sequence - 1]!.eventHash;

      const payload: FuseForensicEventPayloadV1 = FuseForensicEventPayloadV1Schema.parse({
        ...input,
        version: '1',
        eventId: `evt_${randomNonce(12)}`,
        sequence,
        prevEventHash,
        timestamp: input.timestamp ?? new Date().toISOString(),
      });

      const eventHash = sha256Hex(canonicalJson(payload));
      const signature = signCanonical({ payload, eventHash }, this.issuerKeys.privateKeyHex);

      const record: FuseForensicEventV1 = FuseForensicEventV1Schema.parse({
        payload,
        eventHash,
        signature,
        issuerPublicKey: this.issuerKeys.publicKeyHex,
        algorithm: 'ed25519',
      });

      existing.push(record);
      this.eventsByFuse.set(input.fuseId, existing);
      await this.persist();
      return JSON.parse(JSON.stringify(record)) as FuseForensicEventV1;
    });
  }

  async listEvents(fuseId: string): Promise<FuseForensicEventV1[]> {
    return this.mutex.runExclusive(async () => {
      await this.ensureLoaded();
      const events = this.eventsByFuse.get(fuseId) ?? [];
      return JSON.parse(JSON.stringify(events)) as FuseForensicEventV1[];
    });
  }

  async getLatestRoot(fuseId: string): Promise<string> {
    return this.mutex.runExclusive(async () => {
      await this.ensureLoaded();
      const events = this.eventsByFuse.get(fuseId) ?? [];
      return events.length === 0 ? GENESIS_AUDIT_HASH : events[events.length - 1]!.eventHash;
    });
  }

  async exportArticle12Bundle(
    fuseId: string,
    onChainContract?: Article12Bundle['onChainContract'],
  ): Promise<Article12Bundle> {
    const events = await this.listEvents(fuseId);
    const verification = verifyForensicChain(events, this.issuerKeys.publicKeyHex);
    return {
      standard: 'EU_AI_ACT_ARTICLE_12_AND_14',
      generatedAt: new Date().toISOString(),
      fuseId,
      issuerPublicKey: this.issuerKeys.publicKeyHex,
      onChainContract,
      chainVerification: verification,
      events,
    };
  }
}

export function verifyForensicChain(
  events: FuseForensicEventV1[],
  expectedIssuerPublicKey?: string,
): ChainVerificationResult {
  if (events.length === 0) {
    return { valid: true, totalEvents: 0, latestRoot: GENESIS_AUDIT_HASH };
  }

  let expectedPrevHash = GENESIS_AUDIT_HASH;
  for (let i = 0; i < events.length; i++) {
    const item = events[i]!;
    const parsed = FuseForensicEventV1Schema.safeParse(item);
    if (!parsed.success) {
      return {
        valid: false,
        totalEvents: events.length,
        latestRoot: events[events.length - 1]!.eventHash,
        brokenIndex: i,
        reason: `Event ${i} failed schema validation`,
      };
    }

    if (item.payload.sequence !== i) {
      return {
        valid: false,
        totalEvents: events.length,
        latestRoot: events[events.length - 1]!.eventHash,
        brokenIndex: i,
        reason: `Sequence mismatch at index ${i}: got ${item.payload.sequence}`,
      };
    }

    if (item.payload.prevEventHash !== expectedPrevHash) {
      return {
        valid: false,
        totalEvents: events.length,
        latestRoot: events[events.length - 1]!.eventHash,
        brokenIndex: i,
        reason: `Broken prevEventHash link at index ${i}`,
      };
    }

    const recomputedHash = sha256Hex(canonicalJson(item.payload));
    if (recomputedHash !== item.eventHash) {
      return {
        valid: false,
        totalEvents: events.length,
        latestRoot: events[events.length - 1]!.eventHash,
        brokenIndex: i,
        reason: `Payload digest mismatch at index ${i}`,
      };
    }

    if (expectedIssuerPublicKey && item.issuerPublicKey !== expectedIssuerPublicKey) {
      return {
        valid: false,
        totalEvents: events.length,
        latestRoot: events[events.length - 1]!.eventHash,
        brokenIndex: i,
        reason: `Unexpected issuerPublicKey at index ${i}`,
      };
    }

    const sigOk = verifyCanonical(
      { payload: item.payload, eventHash: item.eventHash },
      item.signature,
      item.issuerPublicKey,
    );
    if (!sigOk) {
      return {
        valid: false,
        totalEvents: events.length,
        latestRoot: events[events.length - 1]!.eventHash,
        brokenIndex: i,
        reason: `Invalid Ed25519 signature at index ${i}`,
      };
    }

    expectedPrevHash = item.eventHash;
  }

  return {
    valid: true,
    totalEvents: events.length,
    latestRoot: expectedPrevHash,
  };
}
