import {
  canonicalJson,
  computeFuseIdHex,
  randomNonce,
  sha256Hex,
  signCanonical,
  verifyOperatorSignature,
  type ConcordiumAccountResolver,
} from './crypto.js';
import {
  FusePolicyV1Schema,
  SignedFusePolicyV1Schema,
  type CounterpartyVerificationResult,
  type FusePolicyV1,
  type FuseRuntimeState,
  type OperatorSignature,
  type PaymentQuoteContext,
  type PaymentQuoteEvaluation,
  type PreRequestContext,
  type PreRequestEvaluation,
  type SignedFusePolicyV1,
  type VelocityEntry,
} from './types.js';

export interface IssueFusePolicyInput {
  fuseId?: string;
  principalAccount: string;
  principalPublicKey: string;
  principalPrivateKey?: string;
  principalZkCommitment: string;
  agentTokenAddress: string;
  agentAccount: string;
  externalKeyRef?: { chain: string; address: string };
  network: string;
  asset: string;
  maxPerTxAmount: string;
  maxTotalBudget: string;
  stepUpThresholdAmount?: string;
  velocityWindow: {
    windowSeconds: number;
    maxTxCount: number;
    maxAmount: string;
  };
  allowedOrigins: string[];
  allowedPathPatterns: string[];
  allowedMethods: string[];
  allowedToolNames?: string[];
  tripOnScopeViolation?: boolean;
  requireVerifiedCounterparty?: boolean;
  allowedPayTo?: string[];
  alertWebhookUrl?: string;
  ttlSeconds?: number;
  issuedAt?: string;
  expiresAt?: string;
  nonce?: string;
  customSignature?: OperatorSignature;
}

export function issueFusePolicy(input: IssueFusePolicyInput): SignedFusePolicyV1 {
  const issuedAt = input.issuedAt ?? new Date().toISOString();
  const expiresAt =
    input.expiresAt ??
    new Date(Date.parse(issuedAt) + (input.ttlSeconds ?? 3600) * 1000).toISOString();
  const nonce = input.nonce ?? randomNonce(16);
  const fuseId =
    input.fuseId ??
    computeFuseIdHex(
      canonicalJson({
        principalAccount: input.principalAccount,
        agentTokenAddress: input.agentTokenAddress,
        issuedAt,
        nonce,
      }),
    );

  const payload: FusePolicyV1 = FusePolicyV1Schema.parse({
    version: '1',
    fuseId,
    principalAccount: input.principalAccount,
    principalPublicKey: input.principalPublicKey,
    principalZkCommitment: input.principalZkCommitment,
    agentTokenAddress: input.agentTokenAddress,
    agentAccount: input.agentAccount,
    externalKeyRef: input.externalKeyRef,
    network: input.network,
    asset: input.asset,
    maxPerTxAmount: input.maxPerTxAmount,
    maxTotalBudget: input.maxTotalBudget,
    stepUpThresholdAmount: input.stepUpThresholdAmount,
    velocityWindow: input.velocityWindow,
    allowedOrigins: input.allowedOrigins,
    allowedPathPatterns: input.allowedPathPatterns,
    allowedMethods: input.allowedMethods.map((m) => m.toUpperCase()),
    allowedToolNames: input.allowedToolNames,
    tripOnScopeViolation: input.tripOnScopeViolation ?? false,
    requireVerifiedCounterparty: input.requireVerifiedCounterparty ?? true,
    allowedPayTo: input.allowedPayTo,
    alertWebhookUrl: input.alertWebhookUrl,
    issuedAt,
    expiresAt,
    nonce,
  });

  if (BigInt(payload.maxPerTxAmount) > BigInt(payload.maxTotalBudget)) {
    throw new Error('maxPerTxAmount cannot exceed maxTotalBudget');
  }
  if (
    payload.stepUpThresholdAmount !== undefined &&
    BigInt(payload.stepUpThresholdAmount) > BigInt(payload.maxPerTxAmount)
  ) {
    throw new Error('stepUpThresholdAmount cannot exceed maxPerTxAmount');
  }

  const policyHash = sha256Hex(canonicalJson(payload));

  let operatorSignature: OperatorSignature;
  if (input.customSignature) {
    operatorSignature = input.customSignature;
  } else if (input.principalPrivateKey) {
    operatorSignature = {
      type: 'ed25519',
      publicKey: payload.principalPublicKey,
      signature: signCanonical(payload, input.principalPrivateKey),
    };
  } else {
    throw new Error('Either principalPrivateKey or customSignature is required to issue policy');
  }

  return SignedFusePolicyV1Schema.parse({
    payload,
    policyHash,
    operatorSignature,
  });
}

export async function verifyFusePolicySignature(
  signedPolicy: SignedFusePolicyV1,
  accountResolver?: ConcordiumAccountResolver,
): Promise<boolean> {
  const parsed = SignedFusePolicyV1Schema.safeParse(signedPolicy);
  if (!parsed.success) {
    return false;
  }
  const expectedHash = sha256Hex(canonicalJson(parsed.data.payload));
  if (expectedHash !== parsed.data.policyHash) {
    return false;
  }
  return verifyOperatorSignature(parsed.data.payload, parsed.data.operatorSignature, {
    expectedPrincipalAccount: parsed.data.payload.principalAccount,
    expectedPrincipalPublicKey: parsed.data.payload.principalPublicKey,
    accountResolver,
  });
}

export function matchOrigin(urlString: string, allowedOrigins: string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  const origin = parsed.origin.toLowerCase();
  return allowedOrigins.some((allowed) => {
    const norm = allowed.trim().toLowerCase();
    if (norm === '*') return true;
    return norm === origin;
  });
}

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DOUBLE_STAR::')
    .replace(/\*/g, '[^/]*')
    .replace(/::DOUBLE_STAR::/g, '.*');
  return new RegExp(`^${escaped}$`);
}

export function matchPathPattern(pathname: string, patterns: string[]): boolean {
  return patterns.some((p) => {
    const trimmed = p.trim();
    if (trimmed === '*' || trimmed === '/**') return true;
    return globToRegExp(trimmed).test(pathname);
  });
}

export function matchMethod(method: string, allowedMethods: string[]): boolean {
  const upper = method.trim().toUpperCase();
  return allowedMethods.some((m) => m.trim().toUpperCase() === upper || m.trim() === '*');
}

export function computeActiveVelocityStats(
  entries: VelocityEntry[],
  windowSeconds: number,
  nowMs: number,
): { activeEntries: VelocityEntry[]; txCount: number; totalAmount: bigint } {
  const cutoff = nowMs - windowSeconds * 1000;
  const activeEntries = entries.filter((e) => e.timestampMs >= cutoff);
  let totalAmount = 0n;
  for (const entry of activeEntries) {
    totalAmount += BigInt(entry.amount);
  }
  return {
    activeEntries,
    txCount: activeEntries.length,
    totalAmount,
  };
}

export async function evaluatePreRequest(
  state: FuseRuntimeState,
  req: PreRequestContext,
  options?: { nowMs?: number; accountResolver?: ConcordiumAccountResolver },
): Promise<PreRequestEvaluation> {
  const nowMs = options?.nowMs ?? Date.now();
  const sigValid = await verifyFusePolicySignature(state.signedPolicy, options?.accountResolver);
  if (!sigValid) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'POLICY_INVALID_SIGNATURE',
      reason: 'FusePolicyV1 signature or policyHash verification failed',
    };
  }

  if (state.status === 'KILLED' || state.onChainStatus === 'Killed') {
    return {
      allowed: false,
      action: 'BLOCK',
      reasonCode: 'FUSE_KILLED',
      reason: 'Fuse was killed by human operator',
    };
  }

  if (state.status === 'TRIPPED' || state.onChainStatus === 'Tripped') {
    return {
      allowed: false,
      action: 'BLOCK',
      reasonCode: 'FUSE_TRIPPED',
      reason: state.tripReason ?? 'Fuse previously tripped and remains frozen until human reset',
    };
  }

  if (state.status === 'EXHAUSTED') {
    return {
      allowed: false,
      action: 'BLOCK',
      reasonCode: 'FUSE_EXHAUSTED',
      reason: 'Fuse total budget is exhausted',
    };
  }

  const policy = state.signedPolicy.payload;
  if (nowMs > Date.parse(policy.expiresAt)) {
    return {
      allowed: false,
      action: 'BLOCK',
      reasonCode: 'FUSE_EXPIRED',
      reason: `Fuse policy expired at ${policy.expiresAt}`,
    };
  }

  const violationAction = policy.tripOnScopeViolation ? 'TRIP' : 'BLOCK';

  if (req.toolName && policy.allowedToolNames && policy.allowedToolNames.length > 0) {
    const toolAllowed = policy.allowedToolNames.some(
      (t) => t === '*' || t === req.toolName,
    );
    if (!toolAllowed) {
      return {
        allowed: false,
        action: violationAction,
        reasonCode: 'SCOPE_TOOL_DENIED',
        reason: `Tool "${req.toolName}" is not in policy allowedToolNames`,
      };
    }
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url);
  } catch {
    return {
      allowed: false,
      action: violationAction,
      reasonCode: 'SCOPE_ORIGIN_DENIED',
      reason: `Invalid target URL: ${req.url}`,
    };
  }

  if (!matchOrigin(req.url, policy.allowedOrigins)) {
    return {
      allowed: false,
      action: violationAction,
      reasonCode: 'SCOPE_ORIGIN_DENIED',
      reason: `Origin ${parsedUrl.origin} is outside allowedOrigins`,
    };
  }

  if (!matchPathPattern(parsedUrl.pathname, policy.allowedPathPatterns)) {
    return {
      allowed: false,
      action: violationAction,
      reasonCode: 'SCOPE_PATH_DENIED',
      reason: `Path ${parsedUrl.pathname} is outside allowedPathPatterns`,
    };
  }

  if (!matchMethod(req.method, policy.allowedMethods)) {
    return {
      allowed: false,
      action: violationAction,
      reasonCode: 'SCOPE_METHOD_DENIED',
      reason: `Method ${req.method} is outside allowedMethods`,
    };
  }

  return { allowed: true, action: 'ALLOW' };
}

export function evaluatePaymentQuote(
  state: FuseRuntimeState,
  quote: PaymentQuoteContext,
  counterparty: CounterpartyVerificationResult,
  nowMs = Date.now(),
): PaymentQuoteEvaluation {
  const policy = state.signedPolicy.payload;

  if (state.status === 'KILLED') {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'FUSE_KILLED',
      reason: 'Fuse is killed',
    };
  }
  if (state.status === 'TRIPPED') {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'FUSE_TRIPPED',
      reason: 'Fuse is tripped',
    };
  }
  if (nowMs > Date.parse(policy.expiresAt)) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'FUSE_EXPIRED',
      reason: 'Fuse policy expired before settlement',
    };
  }

  if (quote.asset.toUpperCase() !== policy.asset.toUpperCase()) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'ASSET_MISMATCH',
      reason: `Payment quote asset ${quote.asset} does not match policy asset ${policy.asset}`,
    };
  }

  if (policy.requireVerifiedCounterparty && !counterparty.allowed) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: counterparty.reasonCode ?? 'COUNTERPARTY_UNVERIFIED',
      reason: counterparty.reason,
    };
  }

  const amount = BigInt(quote.amount);
  const maxPerTx = BigInt(policy.maxPerTxAmount);
  if (amount > maxPerTx) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'PER_TX_CAP_EXCEEDED',
      reason: `Quote amount ${amount} exceeds maxPerTxAmount ${maxPerTx}`,
    };
  }

  const spent = BigInt(state.spentAmount);
  const reserved = BigInt(state.reservedAmount);
  const maxTotal = BigInt(policy.maxTotalBudget);
  if (spent + reserved + amount > maxTotal) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'TOTAL_BUDGET_EXCEEDED',
      reason: `Total spend ${spent + reserved + amount} would exceed maxTotalBudget ${maxTotal}`,
    };
  }

  const velocity = computeActiveVelocityStats(
    state.velocityEntries,
    policy.velocityWindow.windowSeconds,
    nowMs,
  );
  if (velocity.txCount + 1 > policy.velocityWindow.maxTxCount) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'VELOCITY_TX_LIMIT_EXCEEDED',
      reason: `Velocity tx count ${velocity.txCount + 1} exceeds window max ${policy.velocityWindow.maxTxCount}`,
    };
  }
  const maxWinAmount = BigInt(policy.velocityWindow.maxAmount);
  if (velocity.totalAmount + amount > maxWinAmount) {
    return {
      allowed: false,
      action: 'TRIP',
      reasonCode: 'VELOCITY_AMOUNT_LIMIT_EXCEEDED',
      reason: `Velocity amount ${velocity.totalAmount + amount} exceeds window max ${maxWinAmount}`,
    };
  }

  if (
    policy.stepUpThresholdAmount !== undefined &&
    amount > BigInt(policy.stepUpThresholdAmount)
  ) {
    if (!quote.approvalId) {
      return {
        allowed: false,
        action: 'STEP_UP',
        reasonCode: 'STEP_UP_APPROVAL_REQUIRED',
        reason: `Amount ${amount} exceeds stepUpThresholdAmount ${policy.stepUpThresholdAmount}`,
      };
    }
    const approval = state.pendingApprovals[quote.approvalId];
    if (approval?.status === 'DENIED' || approval?.status === 'CONSUMED') {
      return {
        allowed: false,
        action: 'BLOCK',
        reasonCode: 'STEP_UP_APPROVAL_DENIED',
        reason: `Approval ${quote.approvalId} has status ${approval.status}`,
      };
    }
    if (!approval || approval.status !== 'APPROVED') {
      return {
        allowed: false,
        action: 'STEP_UP',
        reasonCode: 'STEP_UP_APPROVAL_REQUIRED',
        reason: `Approval ${quote.approvalId} is missing or not APPROVED`,
      };
    }
    if (nowMs > Date.parse(approval.expiresAt)) {
      return {
        allowed: false,
        action: 'STEP_UP',
        reasonCode: 'STEP_UP_APPROVAL_REQUIRED',
        reason: `Approval ${quote.approvalId} has expired`,
      };
    }
    if (
      approval.payTo !== quote.payTo ||
      approval.amount !== quote.amount ||
      approval.asset.toUpperCase() !== quote.asset.toUpperCase()
    ) {
      return {
        allowed: false,
        action: 'TRIP',
        reasonCode: 'STEP_UP_APPROVAL_DENIED',
        reason: 'Step-up approval parameters do not match settlement quote',
      };
    }
  }

  return { allowed: true, action: 'SETTLE' };
}
