import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  canonicalJson,
  generateFuseApiKey,
  hashApiKey,
  randomNonce,
  sha256Hex,
  timingSafeEqualHex,
  verifyOperatorSignature,
  type ConcordiumAccountResolver,
} from './crypto.js';
import { computeActiveVelocityStats } from './policy.js';
import {
  GENESIS_AUDIT_HASH,
  OperatorAuthEnvelopeSchema,
  type BudgetReservation,
  type FuseErrorCode,
  type FuseRuntimeState,
  type FuseTaskRecord,
  type OperatorAuthEnvelope,
  type PendingApprovalRequest,
  type SignedFusePolicyV1,
} from './types.js';

const MAX_OPERATOR_SKEW_MS = 5 * 60 * 1000;

export class AsyncMutex {
  private queue: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.queue;
    this.queue = next;
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

export interface ReserveResult {
  ok: boolean;
  reservation?: BudgetReservation;
  reasonCode?: FuseErrorCode;
  reason?: string;
}

export interface CreateFuseResult {
  state: FuseRuntimeState;
  apiKey: string;
}

export interface FuseStateStore {
  createFuse(
    signedPolicy: SignedFusePolicyV1,
    options?: { apiKey?: string; onChainTxHash?: string },
  ): Promise<CreateFuseResult>;
  getFuse(fuseId: string): Promise<FuseRuntimeState | undefined>;
  listFuses(): Promise<FuseRuntimeState[]>;
  authenticateApiKey(fuseId: string, bearerApiKey: string): Promise<boolean>;
  findFuseByApiKey(bearerApiKey: string): Promise<FuseRuntimeState | undefined>;
  rotateApiKey(fuseId: string): Promise<string>;
  issueClientApiKey(
    fuseId: string,
    targets: string[],
    mode?: 'cli' | 'remote-mcp',
  ): Promise<{ apiKey: string; state: FuseRuntimeState }>;
  recordLinkedClients(
    fuseId: string,
    targets: string[],
    mode?: 'cli' | 'remote-mcp',
  ): Promise<FuseRuntimeState>;
  reserveBudgetAndVelocity(
    fuseId: string,
    amount: string,
    nowMs?: number,
  ): Promise<ReserveResult>;
  markSettlementPending(fuseId: string, reservationId: string): Promise<void>;
  commitSettlement(
    fuseId: string,
    reservationId: string,
    txHash: string,
    auditRoot?: string,
  ): Promise<FuseRuntimeState>;
  rollbackReservation(fuseId: string, reservationId: string): Promise<FuseRuntimeState>;
  tripFuse(
    fuseId: string,
    reasonCode: FuseErrorCode,
    reason: string,
    options?: { auditRoot?: string; onChainTxHash?: string },
  ): Promise<FuseRuntimeState>;
  killFuse(
    fuseId: string,
    options?: { auditRoot?: string; onChainTxHash?: string },
  ): Promise<FuseRuntimeState>;
  resetFuse(
    fuseId: string,
    newSignedPolicy: SignedFusePolicyV1,
    options?: { auditRoot?: string; onChainTxHash?: string },
  ): Promise<FuseRuntimeState>;
  updateOnChainAnchor(
    fuseId: string,
    auditRoot: string,
    eventCount: number,
    onChainTxHash?: string,
    onChainStatus?: 'Active' | 'Tripped' | 'Killed',
  ): Promise<FuseRuntimeState>;
  createPendingApproval(
    fuseId: string,
    input: Omit<PendingApprovalRequest, 'approvalId' | 'fuseId' | 'status' | 'createdAt'>,
    ttlSeconds?: number,
  ): Promise<PendingApprovalRequest>;
  getPendingApproval(
    fuseId: string,
    approvalId: string,
  ): Promise<PendingApprovalRequest | undefined>;
  approvePendingApproval(
    fuseId: string,
    approvalId: string,
    decidedBy: string,
  ): Promise<PendingApprovalRequest>;
  denyPendingApproval(
    fuseId: string,
    approvalId: string,
    decidedBy: string,
  ): Promise<PendingApprovalRequest>;
  consumeApprovedApproval(fuseId: string, approvalId: string, nowMs?: number): Promise<boolean>;
  verifyAndRecordOperatorEnvelope(
    fuseId: string,
    envelope: OperatorAuthEnvelope,
    expectedAction: OperatorAuthEnvelope['action'],
    expectedPayload: unknown,
    accountResolver?: ConcordiumAccountResolver,
  ): Promise<{ ok: boolean; reasonCode?: FuseErrorCode; reason?: string }>;

  createTask(
    input: Omit<FuseTaskRecord, 'taskId' | 'status' | 'createdAt' | 'updatedAt'> & { taskId: string },
  ): Promise<FuseTaskRecord>;
  getTask(taskId: string): Promise<FuseTaskRecord | undefined>;
  updateTask(taskId: string, patch: Partial<Omit<FuseTaskRecord, 'taskId'>>): Promise<FuseTaskRecord | undefined>;
  listTasks(fuseId?: string): Promise<FuseTaskRecord[]>;
}

interface PersistedDb {
  fuses: Record<string, FuseRuntimeState>;
  tasks: Record<string, FuseTaskRecord>;
}

export class MemoryFuseStore implements FuseStateStore {
  protected db: PersistedDb = { fuses: {}, tasks: {} };
  protected readonly tasks = new Map<string, FuseTaskRecord>();
  protected readonly mutex = new AsyncMutex();

  protected async persist(): Promise<void> {
    // In-memory store needs no disk flush
  }

  protected clone<T>(val: T): T {
    return JSON.parse(JSON.stringify(val)) as T;
  }

  async createFuse(
    signedPolicy: SignedFusePolicyV1,
    options?: { apiKey?: string; onChainTxHash?: string },
  ): Promise<CreateFuseResult> {
    return this.mutex.runExclusive(async () => {
      const fuseId = signedPolicy.payload.fuseId;
      if (this.db.fuses[fuseId]) {
        throw new Error(`Fuse ${fuseId} already exists`);
      }
      const apiKey = options?.apiKey ?? generateFuseApiKey();
      const now = new Date().toISOString();
      const state: FuseRuntimeState = {
        fuseId,
        signedPolicy: this.clone(signedPolicy),
        apiKeyHash: hashApiKey(apiKey),
        status: 'ACTIVE',
        spentAmount: '0',
        reservedAmount: '0',
        txCount: 0,
        velocityEntries: [],
        reservations: {},
        pendingApprovals: {},
        usedOperatorNonces: [],
        onChainTxHash: options?.onChainTxHash,
        onChainStatus: options?.onChainTxHash ? 'Active' : undefined,
        latestAuditRoot: GENESIS_AUDIT_HASH,
        eventCount: 1,
        createdAt: now,
        updatedAt: now,
      };
      this.db.fuses[fuseId] = state;
      await this.persist();
      return { state: this.clone(state), apiKey };
    });
  }

  async getFuse(fuseId: string): Promise<FuseRuntimeState | undefined> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      return rec ? this.clone(rec) : undefined;
    });
  }

  async listFuses(): Promise<FuseRuntimeState[]> {
    return this.mutex.runExclusive(async () => {
      return Object.values(this.db.fuses).map((r) => this.clone(r));
    });
  }

  async authenticateApiKey(fuseId: string, bearerApiKey: string): Promise<boolean> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) return false;
      const candidateHash = hashApiKey(bearerApiKey);
      if (timingSafeEqualHex(candidateHash, rec.apiKeyHash)) return true;
      for (const client of rec.linkedClients ?? []) {
        if (client.keyHash && timingSafeEqualHex(candidateHash, client.keyHash)) {
          return true;
        }
      }
      return false;
    });
  }

  async findFuseByApiKey(bearerApiKey: string): Promise<FuseRuntimeState | undefined> {
    return this.mutex.runExclusive(async () => {
      const candidateHash = hashApiKey(bearerApiKey);
      for (const rec of Object.values(this.db.fuses)) {
        if (timingSafeEqualHex(candidateHash, rec.apiKeyHash)) {
          return this.clone(rec);
        }
        for (const client of rec.linkedClients ?? []) {
          if (client.keyHash && timingSafeEqualHex(candidateHash, client.keyHash)) {
            return this.clone(rec);
          }
        }
      }
      return undefined;
    });
  }

  async createTask(
    input: Omit<FuseTaskRecord, 'taskId' | 'status' | 'createdAt' | 'updatedAt'> & { taskId: string },
  ): Promise<FuseTaskRecord> {
    return this.mutex.runExclusive(async () => {
      const task: FuseTaskRecord = {
        taskId: input.taskId,
        fuseId: input.fuseId,
        principalAccount: input.principalAccount,
        principalZkCommitment: input.principalZkCommitment,
        agentTokenAddress: input.agentTokenAddress,
        counterpartyPayTo: input.counterpartyPayTo,
        amount: input.amount,
        asset: input.asset,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.tasks.set(task.taskId, task);
      await this.persist();
      return this.clone(task);
    });
  }

  async getTask(taskId: string): Promise<FuseTaskRecord | undefined> {
    return this.mutex.runExclusive(async () => {
      const rec = this.tasks.get(taskId);
      return rec ? this.clone(rec) : undefined;
    });
  }

  async updateTask(taskId: string, patch: Partial<Omit<FuseTaskRecord, 'taskId'>>): Promise<FuseTaskRecord | undefined> {
    return this.mutex.runExclusive(async () => {
      const rec = this.tasks.get(taskId);
      if (!rec) return undefined;
      const updated: FuseTaskRecord = { ...rec, ...patch, taskId: rec.taskId };
      this.tasks.set(taskId, updated);
      await this.persist();
      return this.clone(updated);
    });
  }

  async listTasks(fuseId?: string): Promise<FuseTaskRecord[]> {
    return this.mutex.runExclusive(async () => {
      const all = Array.from(this.tasks.values());
      const filtered = fuseId ? all.filter((t) => t.fuseId === fuseId) : all;
      return filtered.map((t) => this.clone(t));
    });
  }

  async reserveBudgetAndVelocity(
    fuseId: string,
    amountStr: string,
    nowMs = Date.now(),
  ): Promise<ReserveResult> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) {
        return { ok: false, reasonCode: 'FUSE_TRIPPED', reason: 'Fuse not found' };
      }
      if (rec.status === 'KILLED') {
        return { ok: false, reasonCode: 'FUSE_KILLED', reason: 'Fuse is killed' };
      }
      if (rec.status === 'TRIPPED') {
        return {
          ok: false,
          reasonCode: 'FUSE_TRIPPED',
          reason: rec.tripReason ?? 'Fuse is tripped',
        };
      }
      if (rec.status === 'EXHAUSTED') {
        return { ok: false, reasonCode: 'FUSE_EXHAUSTED', reason: 'Fuse budget exhausted' };
      }

      const policy = rec.signedPolicy.payload;
      if (nowMs > Date.parse(policy.expiresAt)) {
        rec.status = 'EXPIRED';
        rec.updatedAt = new Date(nowMs).toISOString();
        await this.persist();
        return { ok: false, reasonCode: 'FUSE_EXPIRED', reason: 'Fuse expired' };
      }

      const amount = BigInt(amountStr);
      if (amount > BigInt(policy.maxPerTxAmount)) {
        return {
          ok: false,
          reasonCode: 'PER_TX_CAP_EXCEEDED',
          reason: `Amount ${amount} exceeds per-tx cap ${policy.maxPerTxAmount}`,
        };
      }

      const spent = BigInt(rec.spentAmount);
      const reserved = BigInt(rec.reservedAmount);
      const maxTotal = BigInt(policy.maxTotalBudget);
      if (spent + reserved + amount > maxTotal) {
        return {
          ok: false,
          reasonCode: 'TOTAL_BUDGET_EXCEEDED',
          reason: `Total spend ${spent + reserved + amount} exceeds maxTotalBudget ${maxTotal}`,
        };
      }

      const velocity = computeActiveVelocityStats(
        rec.velocityEntries,
        policy.velocityWindow.windowSeconds,
        nowMs,
      );
      if (velocity.txCount + 1 > policy.velocityWindow.maxTxCount) {
        return {
          ok: false,
          reasonCode: 'VELOCITY_TX_LIMIT_EXCEEDED',
          reason: `Velocity tx count ${velocity.txCount + 1} exceeds window max ${policy.velocityWindow.maxTxCount}`,
        };
      }
      if (velocity.totalAmount + amount > BigInt(policy.velocityWindow.maxAmount)) {
        return {
          ok: false,
          reasonCode: 'VELOCITY_AMOUNT_LIMIT_EXCEEDED',
          reason: `Velocity amount ${velocity.totalAmount + amount} exceeds window max ${policy.velocityWindow.maxAmount}`,
        };
      }

      const reservationId = `res_${randomNonce(12)}`;
      const nowIso = new Date(nowMs).toISOString();
      const reservation: BudgetReservation = {
        reservationId,
        fuseId,
        amount: amountStr,
        status: 'RESERVED',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      rec.reservedAmount = (reserved + amount).toString();
      rec.velocityEntries = [
        ...velocity.activeEntries,
        { reservationId, amount: amountStr, timestampMs: nowMs },
      ];
      rec.reservations[reservationId] = reservation;
      rec.updatedAt = nowIso;
      await this.persist();

      return { ok: true, reservation: this.clone(reservation) };
    });
  }

  async markSettlementPending(fuseId: string, reservationId: string): Promise<void> {
    await this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const res = rec.reservations[reservationId];
      if (!res) throw new Error(`Reservation ${reservationId} not found`);
      res.status = 'PENDING_SETTLEMENT';
      res.updatedAt = new Date().toISOString();
      rec.updatedAt = res.updatedAt;
      await this.persist();
    });
  }

  async commitSettlement(
    fuseId: string,
    reservationId: string,
    txHash: string,
    auditRoot?: string,
  ): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const res = rec.reservations[reservationId];
      if (!res) throw new Error(`Reservation ${reservationId} not found`);
      if (res.status === 'COMMITTED') {
        return this.clone(rec);
      }

      const amount = BigInt(res.amount);
      const reserved = BigInt(rec.reservedAmount);
      const nextReserved = reserved >= amount ? reserved - amount : 0n;
      const nextSpent = BigInt(rec.spentAmount) + amount;

      res.status = 'COMMITTED';
      res.txHash = txHash;
      res.updatedAt = new Date().toISOString();

      rec.reservedAmount = nextReserved.toString();
      rec.spentAmount = nextSpent.toString();
      rec.txCount += 1;
      rec.eventCount += 1;
      if (auditRoot) rec.latestAuditRoot = auditRoot;
      if (
        rec.status === 'ACTIVE' &&
        nextSpent >= BigInt(rec.signedPolicy.payload.maxTotalBudget)
      ) {
        rec.status = 'EXHAUSTED';
      }
      rec.updatedAt = res.updatedAt;

      await this.persist();
      return this.clone(rec);
    });
  }

  async rollbackReservation(fuseId: string, reservationId: string): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const res = rec.reservations[reservationId];
      if (!res || res.status === 'ROLLED_BACK' || res.status === 'COMMITTED') {
        return this.clone(rec);
      }

      const amount = BigInt(res.amount);
      const reserved = BigInt(rec.reservedAmount);
      rec.reservedAmount = (reserved >= amount ? reserved - amount : 0n).toString();
      rec.velocityEntries = rec.velocityEntries.filter(
        (e) => e.reservationId !== reservationId,
      );
      res.status = 'ROLLED_BACK';
      res.updatedAt = new Date().toISOString();
      rec.updatedAt = res.updatedAt;

      await this.persist();
      return this.clone(rec);
    });
  }

  async tripFuse(
    fuseId: string,
    reasonCode: FuseErrorCode,
    reason: string,
    options?: { auditRoot?: string; onChainTxHash?: string },
  ): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const now = new Date().toISOString();
      if (rec.status !== 'KILLED') {
        rec.status = 'TRIPPED';
        rec.onChainStatus = options?.onChainTxHash ? 'Tripped' : rec.onChainStatus;
      }
      rec.tripCode = reasonCode;
      rec.tripReason = reason;
      rec.trippedAt = rec.trippedAt ?? now;
      rec.eventCount += 1;
      if (options?.auditRoot) rec.latestAuditRoot = options.auditRoot;
      if (options?.onChainTxHash) rec.onChainTxHash = options.onChainTxHash;
      rec.updatedAt = now;
      await this.persist();
      return this.clone(rec);
    });
  }

  async killFuse(
    fuseId: string,
    options?: { auditRoot?: string; onChainTxHash?: string },
  ): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const now = new Date().toISOString();
      rec.status = 'KILLED';
      rec.onChainStatus = options?.onChainTxHash ? 'Killed' : rec.onChainStatus;
      rec.tripCode = 'FUSE_KILLED';
      rec.tripReason = 'Killed by human operator';
      rec.killedAt = now;
      rec.eventCount += 1;
      if (options?.auditRoot) rec.latestAuditRoot = options.auditRoot;
      if (options?.onChainTxHash) rec.onChainTxHash = options.onChainTxHash;
      rec.updatedAt = now;
      await this.persist();
      return this.clone(rec);
    });
  }

  async resetFuse(
    fuseId: string,
    newSignedPolicy: SignedFusePolicyV1,
    options?: { auditRoot?: string; onChainTxHash?: string },
  ): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      if (newSignedPolicy.payload.fuseId !== fuseId) {
        throw new Error('Reset policy fuseId mismatch');
      }
      const now = new Date().toISOString();
      rec.signedPolicy = this.clone(newSignedPolicy);
      rec.status = 'ACTIVE';
      rec.onChainStatus = options?.onChainTxHash ? 'Active' : rec.onChainStatus;
      rec.tripCode = undefined;
      rec.tripReason = undefined;
      rec.trippedAt = undefined;
      rec.killedAt = undefined;
      rec.eventCount += 1;
      if (options?.auditRoot) rec.latestAuditRoot = options.auditRoot;
      if (options?.onChainTxHash) rec.onChainTxHash = options.onChainTxHash;
      rec.updatedAt = now;
      await this.persist();
      return this.clone(rec);
    });
  }

  async rotateApiKey(fuseId: string): Promise<string> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const nextKey = generateFuseApiKey();
      rec.apiKeyHash = hashApiKey(nextKey);
      rec.updatedAt = new Date().toISOString();
      await this.persist();
      return nextKey;
    });
  }

  async issueClientApiKey(
    fuseId: string,
    targets: string[],
    mode: 'cli' | 'remote-mcp' = 'cli',
  ): Promise<{ apiKey: string; state: FuseRuntimeState }> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const nextKey = generateFuseApiKey();
      const nextHash = hashApiKey(nextKey);
      const now = new Date().toISOString();
      const map = new Map((rec.linkedClients ?? []).map((c) => [c.label, c]));
      const cleanTargets = targets.map((t) => t.trim()).filter(Boolean);
      const labels = cleanTargets.length > 0 ? cleanTargets : ['Local AI Client'];
      for (const label of labels) {
        map.set(label, { label, linkedAt: now, mode, keyHash: nextHash });
      }
      rec.linkedClients = Array.from(map.values());
      rec.updatedAt = now;
      await this.persist();
      return { apiKey: nextKey, state: this.clone(rec) };
    });
  }

  async recordLinkedClients(
    fuseId: string,
    targets: string[],
    mode: 'cli' | 'remote-mcp' = 'cli',
  ): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const now = new Date().toISOString();
      const map = new Map((rec.linkedClients ?? []).map((c) => [c.label, c]));
      for (const raw of targets) {
        const label = raw.trim();
        if (!label) continue;
        const prev = map.get(label);
        map.set(label, { label, linkedAt: now, mode, ...(prev?.keyHash ? { keyHash: prev.keyHash } : {}) });
      }
      rec.linkedClients = Array.from(map.values());
      rec.updatedAt = now;
      await this.persist();
      return this.clone(rec);
    });
  }

  async updateOnChainAnchor(
    fuseId: string,
    auditRoot: string,
    eventCount: number,
    onChainTxHash?: string,
    onChainStatus?: 'Active' | 'Tripped' | 'Killed',
  ): Promise<FuseRuntimeState> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      rec.latestAuditRoot = auditRoot;
      rec.eventCount = Math.max(rec.eventCount, eventCount);
      if (onChainTxHash) rec.onChainTxHash = onChainTxHash;
      if (onChainStatus) {
        rec.onChainStatus = onChainStatus;
        if (onChainStatus === 'Killed') rec.status = 'KILLED';
        else if (onChainStatus === 'Tripped' && rec.status === 'ACTIVE') rec.status = 'TRIPPED';
      }
      rec.updatedAt = new Date().toISOString();
      await this.persist();
      return this.clone(rec);
    });
  }

  async createPendingApproval(
    fuseId: string,
    input: Omit<PendingApprovalRequest, 'approvalId' | 'fuseId' | 'status' | 'createdAt'>,
    ttlSeconds = 300,
  ): Promise<PendingApprovalRequest> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const nowMs = Date.now();
      const approvalId = `apr_${randomNonce(12)}`;
      const req: PendingApprovalRequest = {
        ...input,
        approvalId,
        fuseId,
        status: 'PENDING',
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: input.expiresAt || new Date(nowMs + ttlSeconds * 1000).toISOString(),
      };
      rec.pendingApprovals[approvalId] = req;
      rec.updatedAt = req.createdAt;
      await this.persist();
      return this.clone(req);
    });
  }

  async getPendingApproval(
    fuseId: string,
    approvalId: string,
  ): Promise<PendingApprovalRequest | undefined> {
    return this.mutex.runExclusive(async () => {
      const req = this.db.fuses[fuseId]?.pendingApprovals[approvalId];
      return req ? this.clone(req) : undefined;
    });
  }

  async approvePendingApproval(
    fuseId: string,
    approvalId: string,
    decidedBy: string,
  ): Promise<PendingApprovalRequest> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const req = rec.pendingApprovals[approvalId];
      if (!req) throw new Error(`Approval ${approvalId} not found`);
      if (req.status !== 'PENDING') {
        throw new Error(`Approval ${approvalId} is ${req.status}, cannot approve`);
      }
      const now = new Date().toISOString();
      req.status = 'APPROVED';
      req.decidedAt = now;
      req.decidedBy = decidedBy;
      rec.updatedAt = now;
      await this.persist();
      return this.clone(req);
    });
  }

  async denyPendingApproval(
    fuseId: string,
    approvalId: string,
    decidedBy: string,
  ): Promise<PendingApprovalRequest> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      if (!rec) throw new Error(`Fuse ${fuseId} not found`);
      const req = rec.pendingApprovals[approvalId];
      if (!req) throw new Error(`Approval ${approvalId} not found`);
      if (req.status !== 'PENDING') {
        throw new Error(`Approval ${approvalId} is ${req.status}, cannot deny`);
      }
      const now = new Date().toISOString();
      req.status = 'DENIED';
      req.decidedAt = now;
      req.decidedBy = decidedBy;
      rec.updatedAt = now;
      await this.persist();
      return this.clone(req);
    });
  }

  async consumeApprovedApproval(
    fuseId: string,
    approvalId: string,
    nowMs = Date.now(),
  ): Promise<boolean> {
    return this.mutex.runExclusive(async () => {
      const rec = this.db.fuses[fuseId];
      const req = rec?.pendingApprovals[approvalId];
      if (!rec || !req) return false;
      if (req.status !== 'APPROVED') return false;
      if (nowMs > Date.parse(req.expiresAt)) {
        req.status = 'EXPIRED';
        await this.persist();
        return false;
      }
      req.status = 'CONSUMED';
      rec.updatedAt = new Date(nowMs).toISOString();
      await this.persist();
      return true;
    });
  }

  async verifyAndRecordOperatorEnvelope(
    fuseId: string,
    envelope: OperatorAuthEnvelope,
    expectedAction: OperatorAuthEnvelope['action'],
    expectedPayload: unknown,
    accountResolver?: ConcordiumAccountResolver,
  ): Promise<{ ok: boolean; reasonCode?: FuseErrorCode; reason?: string }> {
    return this.mutex.runExclusive(async () => {
      const parsed = OperatorAuthEnvelopeSchema.safeParse(envelope);
      if (!parsed.success) {
        return {
          ok: false,
          reasonCode: 'UNAUTHORIZED_OPERATOR',
          reason: 'Malformed operator auth envelope',
        };
      }
      const env = parsed.data;
      if (env.fuseId !== fuseId || env.action !== expectedAction) {
        return {
          ok: false,
          reasonCode: 'UNAUTHORIZED_OPERATOR',
          reason: 'Operator envelope fuseId or action mismatch',
        };
      }

      const rec = this.db.fuses[fuseId];
      if (!rec) {
        return { ok: false, reasonCode: 'UNAUTHORIZED_OPERATOR', reason: 'Fuse not found' };
      }

      const skew = Math.abs(Date.now() - Date.parse(env.timestamp));
      if (!Number.isFinite(skew) || skew > MAX_OPERATOR_SKEW_MS) {
        return {
          ok: false,
          reasonCode: 'OPERATOR_REPLAY_DETECTED',
          reason: 'Operator timestamp outside allowed 5-minute window',
        };
      }

      if (rec.usedOperatorNonces.includes(env.nonce)) {
        return {
          ok: false,
          reasonCode: 'OPERATOR_REPLAY_DETECTED',
          reason: 'Operator nonce already used',
        };
      }

      const expectedHash = sha256Hex(canonicalJson(expectedPayload));
      if (!timingSafeEqualHex(expectedHash, env.payloadHash)) {
        return {
          ok: false,
          reasonCode: 'UNAUTHORIZED_OPERATOR',
          reason: 'Operator payloadHash mismatch',
        };
      }

      const signedBody = {
        action: env.action,
        fuseId: env.fuseId,
        timestamp: env.timestamp,
        nonce: env.nonce,
        payloadHash: env.payloadHash,
      };
      const valid = await verifyOperatorSignature(signedBody, env.operatorSignature, {
        expectedPrincipalAccount: rec.signedPolicy.payload.principalAccount,
        expectedPrincipalPublicKey: rec.signedPolicy.payload.principalPublicKey,
        accountResolver,
      });

      if (!valid) {
        return {
          ok: false,
          reasonCode: 'UNAUTHORIZED_OPERATOR',
          reason: 'Operator cryptographic signature verification failed',
        };
      }

      rec.usedOperatorNonces.push(env.nonce);
      if (rec.usedOperatorNonces.length > 500) {
        rec.usedOperatorNonces = rec.usedOperatorNonces.slice(-500);
      }
      await this.persist();
      return { ok: true };
    });
  }
}

export class JsonFileFuseStore extends MemoryFuseStore {
  private readonly filePath: string;
  private loaded = false;

  private constructor(filePath: string) {
    super();
    this.filePath = filePath;
  }

  static async open(filePath: string): Promise<JsonFileFuseStore> {
    const store = new JsonFileFuseStore(filePath);
    await store.loadFromDisk();
    return store;
  }

  private async loadFromDisk(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedDb;
      if (parsed && typeof parsed === 'object' && parsed.fuses) {
        this.db = parsed;
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw err;
      }
    }
    this.loaded = true;
  }

  protected override async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');

    // Windows atomic rename retry for transient EPERM / EBUSY locks
    let lastErr: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await rename(tmpPath, this.filePath);
        return;
      } catch (err) {
        lastErr = err;
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'EBUSY') {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 20 * (attempt + 1)));
      }
    }
    throw lastErr;
  }
}
