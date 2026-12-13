import { z } from 'zod';

export const CONCORDIUM_TESTNET_CAIP2 = 'ccd:4221332d34e1694168c2a0c0b3fd0f27';
export const CONCORDIUM_MAINNET_CAIP2 = 'ccd:9dd9ca4d19e9393877d2c44b70f89acb';

export const CONCORDIUM_TESTNET_MCP_URL = 'https://agent-registry-mcp.concordium.com/mcp';
export const CONCORDIUM_TESTNET_GRPC_HOST = 'grpc.testnet.concordium.com';
export const CONCORDIUM_TESTNET_GRPC_PORT = 20000;
export const CONCORDIUM_TESTNET_EXPLORER_TX = 'https://ccdexplorer.io/testnet/transaction';
export const CONCORDIUM_BADGE_EXTENSION_URI =
  'https://docs.concordium.com/a2a-extensions/concordium-badge/v1';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export const VelocityWindowConfigSchema = z.object({
  windowSeconds: z.number().int().positive(),
  maxTxCount: z.number().int().positive(),
  maxAmount: z.string().regex(/^\d+$/, 'maxAmount must be integer atomic units'),
});
export type VelocityWindowConfig = z.infer<typeof VelocityWindowConfigSchema>;

export const ExternalReferenceSchema = z.object({
  chain: z.string().min(1),
  address: z.string().min(4),
});
export type ExternalReference = z.infer<typeof ExternalReferenceSchema>;

export const ZkStatementKindSchema = z.enum(['humanity', 'age_over_18', 'jurisdiction_allowed']);
export type ZkStatementKind = z.infer<typeof ZkStatementKindSchema>;

export const HumanZkCommitmentSchema = z.object({
  version: z.literal('1'),
  commitmentId: z.string().min(12),
  network: z.string().min(5),
  statements: z.array(ZkStatementKindSchema).min(1),
  statementHash: z.string().min(64),
  proofCommitment: z.string().min(64),
  verifierMode: z.enum([
    'concordium-verifier-service',
    'concordium-wallet-vp',
    'local-zk-test',
  ]),
  issuedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});
export type HumanZkCommitment = z.infer<typeof HumanZkCommitmentSchema>;

export const FusePolicyV1Schema = z.object({
  version: z.literal('1'),
  fuseId: z.string().min(16),
  principalAccount: z.string().min(10),
  principalPublicKey: z.string().min(32),
  principalZkCommitment: z.string().min(16),
  agentTokenAddress: z.string().min(5),
  agentAccount: z.string().min(10),
  externalKeyRef: ExternalReferenceSchema.optional(),
  network: z.string().min(5),
  asset: z.string().min(1),
  maxPerTxAmount: z.string().regex(/^\d+$/, 'Amount must be integer atomic units'),
  maxTotalBudget: z.string().regex(/^\d+$/, 'Amount must be integer atomic units'),
  stepUpThresholdAmount: z.string().regex(/^\d+$/).optional(),
  velocityWindow: VelocityWindowConfigSchema,
  allowedOrigins: z.array(z.string().min(1)).min(1),
  allowedPathPatterns: z.array(z.string().min(1)).min(1),
  allowedMethods: z.array(z.string().min(1)).min(1),
  allowedToolNames: z.array(z.string().min(1)).optional(),
  tripOnScopeViolation: z.boolean().default(false),
  requireVerifiedCounterparty: z.boolean().default(true),
  allowedPayTo: z.array(z.string().min(10)).optional(),
  alertWebhookUrl: z.string().url().optional(),
  issuedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  nonce: z.string().min(8),
});
export type FusePolicyV1 = z.infer<typeof FusePolicyV1Schema>;

export const OperatorSignatureSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ed25519'),
    publicKey: z.string().min(32),
    signature: z.string().min(32),
  }),
  z.object({
    type: z.literal('concordium-account'),
    accountAddress: z.string().min(10),
    signature: z.record(z.string(), z.record(z.string(), z.string())),
  }),
]);
export type OperatorSignature = z.infer<typeof OperatorSignatureSchema>;

export const OperatorActionSchema = z.enum([
  'create',
  'kill',
  'reset',
  'approve',
  'deny',
  'anchor',
]);
export type OperatorAction = z.infer<typeof OperatorActionSchema>;

export const OperatorAuthEnvelopeSchema = z.object({
  action: OperatorActionSchema,
  fuseId: z.string().min(16),
  timestamp: z.string().datetime(),
  nonce: z.string().min(8),
  payloadHash: z.string().min(64),
  operatorSignature: OperatorSignatureSchema,
});
export type OperatorAuthEnvelope = z.infer<typeof OperatorAuthEnvelopeSchema>;

export const SignedFusePolicyV1Schema = z.object({
  payload: FusePolicyV1Schema,
  policyHash: z.string().length(64),
  operatorSignature: OperatorSignatureSchema,
});
export type SignedFusePolicyV1 = z.infer<typeof SignedFusePolicyV1Schema>;

export const FuseStatusSchema = z.enum(['ACTIVE', 'TRIPPED', 'KILLED', 'EXPIRED', 'EXHAUSTED']);
export type FuseStatus = z.infer<typeof FuseStatusSchema>;

export interface VelocityEntry {
  reservationId: string;
  amount: string;
  timestampMs: number;
}

export interface BudgetReservation {
  reservationId: string;
  fuseId: string;
  amount: string;
  status: 'RESERVED' | 'PENDING_SETTLEMENT' | 'COMMITTED' | 'ROLLED_BACK';
  txHash?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PendingApprovalRequest {
  approvalId: string;
  fuseId: string;
  targetUrl: string;
  method: string;
  payTo: string;
  asset: string;
  amount: string;
  counterpartyTokenAddress?: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'CONSUMED' | 'EXPIRED';
  createdAt: string;
  expiresAt: string;
  decidedAt?: string;
  decidedBy?: string;
}

export interface LinkedClientRecord {
  label: string;
  linkedAt: string;
  mode: 'cli' | 'remote-mcp';
  keyHash?: string;
}

export interface FuseRuntimeState {
  fuseId: string;
  signedPolicy: SignedFusePolicyV1;
  apiKeyHash: string;
  status: FuseStatus;
  spentAmount: string;
  reservedAmount: string;
  txCount: number;
  velocityEntries: VelocityEntry[];
  reservations: Record<string, BudgetReservation>;
  pendingApprovals: Record<string, PendingApprovalRequest>;
  usedOperatorNonces: string[];
  linkedClients?: LinkedClientRecord[];
  tripReason?: string;
  tripCode?: FuseErrorCode;
  trippedAt?: string;
  killedAt?: string;
  onChainTxHash?: string;
  onChainStatus?: 'Active' | 'Tripped' | 'Killed';
  latestAuditRoot: string;
  eventCount: number;
  createdAt: string;
  updatedAt: string;
}

export type FuseTaskStatus = 'PENDING' | 'EXECUTING' | 'SETTLED' | 'BLOCKED' | 'TRIPPED' | 'CANCELLED';

export interface FuseTaskRecord {
  taskId: string;
  fuseId: string;
  principalAccount: string;
  principalZkCommitment: string;
  agentTokenAddress: string;
  counterpartyPayTo?: string;
  amount?: string;
  asset?: string;
  status: FuseTaskStatus;
  createdAt: string;
  updatedAt: string;
  settledTxHash?: string;
  tripCode?: FuseErrorCode;
  reason?: string;
}

export type FuseErrorCode =
  | 'UNAUTHORIZED_AGENT_KEY'
  | 'UNAUTHORIZED_OPERATOR'
  | 'OPERATOR_REPLAY_DETECTED'
  | 'POLICY_INVALID_SIGNATURE'
  | 'FUSE_TRIPPED'
  | 'FUSE_KILLED'
  | 'FUSE_EXPIRED'
  | 'FUSE_EXHAUSTED'
  | 'ONCHAIN_BREAKER_INACTIVE'
  | 'SCOPE_ORIGIN_DENIED'
  | 'SCOPE_PATH_DENIED'
  | 'SCOPE_METHOD_DENIED'
  | 'SCOPE_TOOL_DENIED'
  | 'REDIRECT_CROSS_ORIGIN_BLOCKED'
  | 'COUNTERPARTY_UNVERIFIED'
  | 'COUNTERPARTY_REVOKED'
  | 'COUNTERPARTY_CARD_TAMPERED'
  | 'COUNTERPARTY_PAYTO_MISMATCH'
  | 'COUNTERPARTY_ORIGIN_MISMATCH'
  | 'COUNTERPARTY_REGISTRY_UNAVAILABLE'
  | 'ASSET_MISMATCH'
  | 'PER_TX_CAP_EXCEEDED'
  | 'TOTAL_BUDGET_EXCEEDED'
  | 'VELOCITY_TX_LIMIT_EXCEEDED'
  | 'VELOCITY_AMOUNT_LIMIT_EXCEEDED'
  | 'STEP_UP_APPROVAL_REQUIRED'
  | 'STEP_UP_APPROVAL_DENIED'
  | 'SETTLEMENT_FAILED';

export interface CounterpartyVerificationResult {
  allowed: boolean;
  reasonCode?: FuseErrorCode;
  reason: string;
  network: 'testnet' | 'mainnet';
  payTo: string;
  agentTokenAddress?: string;
  tokenId?: string;
  ownerAccount?: string;
  agentWallet?: string;
  agentUri?: string;
  cardHashHex?: string;
  cardHashMatch: boolean | null;
  badgeValid: boolean;
  active: boolean;
  allowlistBypass?: boolean;
  checkedAt: string;
}

export const FuseForensicEventKindSchema = z.enum([
  'FUSE_CREATED',
  'ALLOWED_FREE',
  'SETTLED',
  'BLOCKED',
  'TRIPPED',
  'KILLED',
  'RESET',
  'STEP_UP_REQUESTED',
  'STEP_UP_APPROVED',
  'STEP_UP_DENIED',
  'AUDIT_ANCHORED',
]);
export type FuseForensicEventKind = z.infer<typeof FuseForensicEventKindSchema>;

export const FuseForensicEventPayloadV1Schema = z.object({
  version: z.literal('1'),
  eventId: z.string().min(12),
  sequence: z.number().int().nonnegative(),
  prevEventHash: z.string().length(64),
  fuseId: z.string().min(16),
  taskId: z.string().min(1).optional(),
  kind: FuseForensicEventKindSchema,
  principalAccount: z.string().min(10),
  principalZkCommitment: z.string().min(16),
  agentTokenAddress: z.string().min(5),
  targetOrigin: z.string().optional(),
  method: z.string().optional(),
  path: z.string().optional(),
  toolName: z.string().optional(),
  requestDigest: z.string().length(64).optional(),
  responseDigest: z.string().length(64).optional(),
  counterpartyTokenAddress: z.string().optional(),
  counterpartyPayTo: z.string().optional(),
  counterpartyCardHash: z.string().optional(),
  amount: z.string().regex(/^\d+$/).optional(),
  asset: z.string().optional(),
  network: z.string().min(5),
  settlementMode: z.enum(['testnet', 'local-test']).optional(),
  paymentTxHash: z.string().optional(),
  ccdExplorerUrl: z.string().nullable().optional(),
  onChainBreakerTxHash: z.string().optional(),
  reasonCode: z.string().optional(),
  reason: z.string().optional(),
  timestamp: z.string().datetime(),
});
export type FuseForensicEventPayloadV1 = z.infer<typeof FuseForensicEventPayloadV1Schema>;

export const FuseForensicEventV1Schema = z.object({
  payload: FuseForensicEventPayloadV1Schema,
  eventHash: z.string().length(64),
  signature: z.string().min(32),
  issuerPublicKey: z.string().min(32),
  algorithm: z.literal('ed25519'),
});
export type FuseForensicEventV1 = z.infer<typeof FuseForensicEventV1Schema>;

export interface PreRequestContext {
  url: string;
  method: string;
  toolName?: string;
}

export interface PreRequestEvaluation {
  allowed: boolean;
  action: 'ALLOW' | 'BLOCK' | 'TRIP';
  reasonCode?: FuseErrorCode;
  reason?: string;
}

export interface PaymentQuoteContext {
  url: string;
  method: string;
  asset: string;
  amount: string;
  payTo: string;
  approvalId?: string;
}

export interface PaymentQuoteEvaluation {
  allowed: boolean;
  action: 'SETTLE' | 'BLOCK' | 'TRIP' | 'STEP_UP';
  reasonCode?: FuseErrorCode;
  reason?: string;
}
