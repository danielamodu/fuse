export type OperatorSessionMode = 'sandbox' | 'wallet';

export interface SandboxInfoResponse {
  mode: {
    contract: 'testnet' | 'local-test';
    facilitator: 'testnet' | 'local-test';
    signer: 'testnet' | 'local-test';
  };
  contractAddress: {
    index: string;
    subindex: string;
    explorerUrl: string | null;
  } | null;
  seller: {
    tokenAddress: string;
    payTo: string;
  };
  agentDefault: {
    tokenAddress: string;
    account: string;
  };
  sandboxOperator: {
    principalAccount: string;
    publicKeyHex: string;
  };
}

export interface FuseSummaryDto {
  fuseId: string;
  status: 'ACTIVE' | 'TRIPPED' | 'KILLED' | 'EXPIRED' | 'EXHAUSTED';
  onChainStatus?: 'Active' | 'Tripped' | 'Killed';
  agentTokenAddress: string;
  principalAccount: string;
  spentAmount: string;
  maxTotalBudget: string;
  asset: string;
  txCount: number;
  latestAuditRoot?: string;
  onChainTxHash?: string;
  updatedAt: string;
  linkedClients?: Array<{ label: string; linkedAt: string; mode: 'cli' | 'remote-mcp' }>;
}

export interface PendingApprovalDto {
  approvalId: string;
  fuseId: string;
  targetUrl: string;
  method: string;
  amount: string;
  asset: string;
  payTo: string;
  counterpartyAgentTokenAddress?: string;
  requestHash: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'CONSUMED';
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
}

export interface FuseDetailDto {
  state: {
    fuseId: string;
    status: 'ACTIVE' | 'TRIPPED' | 'KILLED' | 'EXPIRED' | 'EXHAUSTED';
    onChainStatus?: 'Active' | 'Tripped' | 'Killed';
    spentAmount: string;
    reservedAmount: string;
    txCount: number;
    velocityEntries?: Array<{ timestampMs: number; amount: string }>;
    tripCode?: string;
    tripReason?: string;
    trippedAt?: string;
    killedAt?: string;
    onChainTxHash?: string;
    latestAuditRoot?: string;
    pendingApprovals: Record<string, PendingApprovalDto>;
    linkedClients?: Array<{ label: string; linkedAt: string; mode: 'cli' | 'remote-mcp' }>;
    updatedAt: string;
    signedPolicy: {
      policyHash: string;
      payload: {
        version: '1';
        fuseId: string;
        principalAccount: string;
        principalPublicKey: string;
        principalZkCommitment: string;
        agentTokenAddress: string;
        agentAccount: string;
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
        tripOnScopeViolation: boolean;
        requireVerifiedCounterparty: boolean;
        alertWebhookUrl?: string;
        issuedAt: string;
        expiresAt: string;
        nonce: string;
      };
    };
  };
  events: ForensicEventDto[];
  chainVerification: {
    valid: boolean;
    totalEvents: number;
    latestRoot: string;
    brokenIndex?: number;
    reason?: string;
  };
}

export interface ForensicEventDto {
  eventHash: string;
  signature: string;
  signerPublicKey: string;
  payload: {
    version: '1';
    eventId: string;
    sequence: number;
    prevEventHash: string;
    timestamp: string;
    fuseId: string;
    kind: string;
    principalAccount: string;
    principalZkCommitment: string;
    agentTokenAddress: string;
    targetOrigin?: string;
    method?: string;
    path?: string;
    amount?: string;
    asset?: string;
    payTo?: string;
    txHash?: string;
    explorerUrl?: string;
    onChainTxHash?: string;
    reasonCode?: string;
    reason?: string;
    counterparty?: {
      allowed: boolean;
      agentTokenAddress?: string;
      badgeValid?: boolean;
      cardHashMatch?: boolean | null;
      reason: string;
    };
  };
}

export interface RegistryAgentDto {
  token_address?: string;
  token_id?: string | number;
  owner_account?: string;
  agent_uri?: string | null;
  metadata_hash_hex?: string | null;
  agent_wallet?: string | null;
  status?: string;
  registered_at?: string;
}

export interface AttackRunnerEntry {
  id: string;
  label: string;
  timestamp: string;
  httpStatus: number;
  fuseOutcome: string;
  reasonCode?: string;
  reason?: string;
  txHash?: string;
  explorerUrl?: string | null;
  approvalId?: string;
  bodyPreview: string;
}
