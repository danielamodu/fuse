import { canonicalJson, randomNonce, sha256Hex } from './crypto.js';
import {
  CONCORDIUM_TESTNET_CAIP2,
  HumanZkCommitmentSchema,
  type HumanZkCommitment,
  type ZkStatementKind,
} from './types.js';

export interface ZkStatementDescriptor {
  kind: ZkStatementKind;
  statement: Record<string, unknown>;
}

export function buildHumanityStatement(): ZkStatementDescriptor {
  return {
    kind: 'humanity',
    statement: {
      type: 'AttributeInSet',
      attributeTag: 'idDocType',
      set: ['0', '1', '2', '3', '4', '5'],
    },
  };
}

export function buildAgeOver18Statement(referenceDate = new Date()): ZkStatementDescriptor {
  const cutoff = new Date(referenceDate);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 18);
  const y = cutoff.getUTCFullYear();
  const m = String(cutoff.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cutoff.getUTCDate()).padStart(2, '0');
  return {
    kind: 'age_over_18',
    statement: {
      type: 'AttributeInRange',
      attributeTag: 'dob',
      lower: '18000101',
      upper: `${y}${m}${d}`,
    },
  };
}

export function buildJurisdictionAllowedStatement(
  allowedCountries: string[],
): ZkStatementDescriptor {
  return {
    kind: 'jurisdiction_allowed',
    statement: {
      type: 'AttributeInSet',
      attributeTag: 'countryOfResidence',
      set: allowedCountries,
    },
  };
}

export interface CreateZkCommitmentInput {
  network?: string;
  statements: ZkStatementKind[];
  verifiablePresentation?: Record<string, unknown>;
  verifierUrl?: string;
  ttlSeconds?: number;
  fetchImpl?: typeof fetch;
}

const PII_KEYS = new Set([
  'firstName',
  'lastName',
  'fullName',
  'name',
  'dob',
  'dateOfBirth',
  'idDocNo',
  'nationalIdNo',
  'passportNumber',
  'ssn',
  'email',
  'address',
  'street',
]);

export function assertContainsZeroPii(obj: unknown): void {
  const seen = new Set<unknown>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (PII_KEYS.has(k)) {
        throw new Error(`PII field "${k}" is strictly forbidden in Zero-PII ZK commitments`);
      }
      walk(v);
    }
  };
  walk(obj);
}

export class ZkAnchorManager {
  private readonly verifierUrl?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options?: { verifierUrl?: string; fetchImpl?: typeof fetch }) {
    this.verifierUrl = options?.verifierUrl;
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  async createHumanZkCommitment(input: CreateZkCommitmentInput): Promise<HumanZkCommitment> {
    const network = input.network ?? CONCORDIUM_TESTNET_CAIP2;
    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(
      Date.parse(issuedAt) + (input.ttlSeconds ?? 24 * 3600) * 1000,
    ).toISOString();

    const descriptors = input.statements.map((kind) => {
      if (kind === 'age_over_18') return buildAgeOver18Statement();
      if (kind === 'jurisdiction_allowed') return buildJurisdictionAllowedStatement(['US', 'GB', 'DE', 'FR', 'NG', 'SG']);
      return buildHumanityStatement();
    });
    const statementHash = sha256Hex(canonicalJson(descriptors));

    let verifierMode: HumanZkCommitment['verifierMode'] = 'local-zk-test';
    let proofSource: unknown = { nonce: randomNonce(16), statements: input.statements };

    const activeVerifierUrl = input.verifierUrl ?? this.verifierUrl;
    if (input.verifiablePresentation && activeVerifierUrl) {
      const f = input.fetchImpl ?? this.fetchImpl;
      const res = await f(activeVerifierUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presentation: input.verifiablePresentation,
          statementHash,
          network,
        }),
      });
      if (!res.ok) {
        throw new Error(`Concordium Verifier Service returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as { verified?: boolean };
      if (!data.verified) {
        throw new Error('Concordium Verifier Service rejected ZK presentation');
      }
      verifierMode = 'concordium-verifier-service';
      proofSource = input.verifiablePresentation;
    } else if (input.verifiablePresentation) {
      const vp = input.verifiablePresentation;
      const hasProofFields =
        typeof vp.proof === 'object' ||
        typeof vp.verifiableCredential === 'object' ||
        typeof vp.presentationContext === 'string' ||
        typeof vp.type === 'string' ||
        Array.isArray(vp.type);
      if (!hasProofFields) {
        throw new Error('Malformed Concordium VerifiablePresentation payload');
      }
      verifierMode = 'concordium-wallet-vp';
      proofSource = vp;
    }

    const proofCommitment = sha256Hex(canonicalJson(proofSource));
    const commitmentId = `zk_${sha256Hex(`${statementHash}:${proofCommitment}:${issuedAt}`).slice(0, 24)}`;

    const commitment = HumanZkCommitmentSchema.parse({
      version: '1',
      commitmentId,
      network,
      statements: input.statements,
      statementHash,
      proofCommitment,
      verifierMode,
      issuedAt,
      expiresAt,
    });

    assertContainsZeroPii(commitment);
    return commitment;
  }

  verifyCommitment(commitment: HumanZkCommitment, nowMs = Date.now()): {
    valid: boolean;
    reason?: string;
  } {
    const parsed = HumanZkCommitmentSchema.safeParse(commitment);
    if (!parsed.success) {
      return { valid: false, reason: 'Invalid HumanZkCommitment schema' };
    }
    try {
      assertContainsZeroPii(parsed.data);
    } catch (err) {
      return {
        valid: false,
        reason: err instanceof Error ? err.message : 'PII leak detected',
      };
    }
    if (nowMs > Date.parse(parsed.data.expiresAt)) {
      return { valid: false, reason: 'HumanZkCommitment expired' };
    }
    return { valid: true };
  }
}
