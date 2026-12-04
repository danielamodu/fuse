import { readFile } from 'node:fs/promises';
import {
  AccountAddress,
  AccountTransactionType,
  CcdAmount,
  ContractAddress,
  ContractName,
  Energy,
  EntrypointName,
  ModuleReference,
  Parameter,
  ReceiveName,
  ReturnValue,
  TransactionExpiry,
  buildAccountSigner,
  deserializeReceiveReturnValue,
  serializeUpdateContractParameters,
  signTransaction,
  type AccountTransaction,
  type DeployModulePayload,
  type InitContractInput,
  type UpdateContractInput,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import { AsyncMutex } from '../core/state-store.js';
import {
  CONCORDIUM_TESTNET_GRPC_HOST,
  CONCORDIUM_TESTNET_GRPC_PORT,
} from '../core/types.js';

export type OnChainFuseStatus = 'Active' | 'Tripped' | 'Killed';

export interface OnChainFuseRecord {
  owner: string;
  proxyAccount: string;
  cis8004TokenId: string;
  status: OnChainFuseStatus;
  policyHash: string;
  latestAuditRoot: string;
  lastTripReason: string;
  eventCount: number;
  updatedAt: string;
}

export interface ContractTxReceipt {
  txHash: string;
  explorerUrl: string | null;
  mode: 'testnet' | 'local-test';
}

export interface RegisterOnChainFuseInput {
  fuseIdHex: string;
  cis8004TokenId: string;
  policyHashHex: string;
  proxyAccount: string;
}

export interface TripOnChainFuseInput {
  fuseIdHex: string;
  reasonCode: string;
  auditRootHex: string;
  callerAccount?: string;
}

export interface KillOnChainFuseInput {
  fuseIdHex: string;
  auditRootHex: string;
  callerAccount?: string;
}

export interface ResetOnChainFuseInput {
  fuseIdHex: string;
  newPolicyHashHex: string;
  auditRootHex: string;
  callerAccount?: string;
}

export interface AnchorAuditRootInput {
  fuseIdHex: string;
  auditRootHex: string;
  eventCount: number;
  callerAccount?: string;
}

export interface FuseContractClient {
  readonly mode: 'testnet' | 'local-test';
  isActive(fuseIdHex: string): Promise<boolean>;
  getFuseState(fuseIdHex: string): Promise<OnChainFuseRecord | null>;
  registerFuse(input: RegisterOnChainFuseInput): Promise<ContractTxReceipt>;
  tripFuse(input: TripOnChainFuseInput): Promise<ContractTxReceipt>;
  killFuse(input: KillOnChainFuseInput): Promise<ContractTxReceipt>;
  resetFuse(input: ResetOnChainFuseInput): Promise<ContractTxReceipt>;
  anchorAuditRoot(input: AnchorAuditRootInput): Promise<ContractTxReceipt>;
}

/**
 * Deterministic in-memory mirror of contracts/fuse-breaker for hermetic unit/adversarial tests.
 */
export class LocalFuseContractSimulator implements FuseContractClient {
  readonly mode = 'local-test' as const;
  private readonly records = new Map<string, OnChainFuseRecord>();
  private readonly defaultOwner: string;
  private counter = 0;

  constructor(defaultOwner = '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB') {
    this.defaultOwner = defaultOwner;
  }

  private nextHash(tag: string): string {
    this.counter += 1;
    return `local_contract_${tag}_${this.counter}`;
  }

  async isActive(fuseIdHex: string): Promise<boolean> {
    const rec = this.records.get(fuseIdHex);
    return rec?.status === 'Active';
  }

  async getFuseState(fuseIdHex: string): Promise<OnChainFuseRecord | null> {
    const rec = this.records.get(fuseIdHex);
    return rec ? { ...rec } : null;
  }

  async registerFuse(
    input: RegisterOnChainFuseInput,
    ownerAccount = this.defaultOwner,
  ): Promise<ContractTxReceipt> {
    if (this.records.has(input.fuseIdHex)) {
      throw new Error('FuseAlreadyExists');
    }
    this.records.set(input.fuseIdHex, {
      owner: ownerAccount,
      proxyAccount: input.proxyAccount,
      cis8004TokenId: input.cis8004TokenId,
      status: 'Active',
      policyHash: input.policyHashHex,
      latestAuditRoot: '0'.repeat(64),
      lastTripReason: '',
      eventCount: 1,
      updatedAt: new Date().toISOString(),
    });
    return { txHash: this.nextHash('register'), explorerUrl: null, mode: 'local-test' };
  }

  async tripFuse(input: TripOnChainFuseInput): Promise<ContractTxReceipt> {
    const rec = this.records.get(input.fuseIdHex);
    if (!rec) throw new Error('FuseNotFound');
    const caller = input.callerAccount ?? rec.proxyAccount;
    if (caller !== rec.owner && caller !== rec.proxyAccount) {
      throw new Error('UnauthorizedOwnerOrProxy');
    }
    if (rec.status === 'Killed') {
      throw new Error('FuseAlreadyKilled');
    }
    rec.status = 'Tripped';
    rec.latestAuditRoot = input.auditRootHex;
    rec.lastTripReason = input.reasonCode;
    rec.eventCount += 1;
    rec.updatedAt = new Date().toISOString();
    return { txHash: this.nextHash('trip'), explorerUrl: null, mode: 'local-test' };
  }

  async killFuse(input: KillOnChainFuseInput): Promise<ContractTxReceipt> {
    const rec = this.records.get(input.fuseIdHex);
    if (!rec) throw new Error('FuseNotFound');
    const caller = input.callerAccount ?? rec.owner;
    if (caller !== rec.owner) {
      throw new Error('UnauthorizedOwnerOnly');
    }
    rec.status = 'Killed';
    rec.latestAuditRoot = input.auditRootHex;
    rec.lastTripReason = 'KILLED_BY_OWNER';
    rec.eventCount += 1;
    rec.updatedAt = new Date().toISOString();
    return { txHash: this.nextHash('kill'), explorerUrl: null, mode: 'local-test' };
  }

  async resetFuse(input: ResetOnChainFuseInput): Promise<ContractTxReceipt> {
    const rec = this.records.get(input.fuseIdHex);
    if (!rec) throw new Error('FuseNotFound');
    const caller = input.callerAccount ?? rec.owner;
    if (caller !== rec.owner) {
      throw new Error('UnauthorizedOwnerOnly');
    }
    rec.status = 'Active';
    rec.policyHash = input.newPolicyHashHex;
    rec.latestAuditRoot = input.auditRootHex;
    rec.lastTripReason = '';
    rec.eventCount += 1;
    rec.updatedAt = new Date().toISOString();
    return { txHash: this.nextHash('reset'), explorerUrl: null, mode: 'local-test' };
  }

  async anchorAuditRoot(input: AnchorAuditRootInput): Promise<ContractTxReceipt> {
    const rec = this.records.get(input.fuseIdHex);
    if (!rec) throw new Error('FuseNotFound');
    const caller = input.callerAccount ?? rec.proxyAccount;
    if (caller !== rec.owner && caller !== rec.proxyAccount) {
      throw new Error('UnauthorizedOwnerOrProxy');
    }
    if (input.eventCount < rec.eventCount) {
      throw new Error('EventCountRegression');
    }
    rec.latestAuditRoot = input.auditRootHex;
    rec.eventCount = input.eventCount;
    rec.updatedAt = new Date().toISOString();
    return { txHash: this.nextHash('anchor'), explorerUrl: null, mode: 'local-test' };
  }
}

export interface ConcordiumContractClientConfig {
  contractIndex: bigint | number;
  contractSubindex?: bigint | number;
  grpcHost?: string;
  grpcPort?: number;
  useTls?: boolean;
  signerAccount?: string;
  signerPrivateKey?: string;
  explorerBaseUrl?: string;
}

const CONTRACT_NAME = ContractName.fromStringUnchecked('fuse_breaker');

function hexToBytes32(hex: string): number[] {
  const clean = hex.trim().replace(/^0x/i, '');
  const buf = Buffer.from(clean, 'hex');
  if (buf.length !== 32) {
    throw new Error(`Expected 32-byte (64-hex) value, got ${buf.length} bytes (${hex})`);
  }
  return Array.from(buf);
}

function bytes32ToHex(val: unknown): string {
  if (Array.isArray(val)) {
    return Buffer.from(val.map((n) => Number(n) & 0xff)).toString('hex');
  }
  return String(val ?? '');
}

export class ConcordiumFuseContractClient implements FuseContractClient {
  readonly mode = 'testnet' as const;
  private readonly grpc: ConcordiumGRPCNodeClient;
  private readonly contractAddress: ContractAddress.Type;
  private readonly signerAccount?: string;
  private readonly signerPrivateKey?: string;
  private readonly explorerBaseUrl: string;
  private readonly txMutex = new AsyncMutex();
  private cachedModuleSchema?: ArrayBuffer;

  constructor(config: ConcordiumContractClientConfig) {
    const host = config.grpcHost ?? CONCORDIUM_TESTNET_GRPC_HOST;
    const port = config.grpcPort ?? CONCORDIUM_TESTNET_GRPC_PORT;
    const creds =
      config.useTls === false ? credentials.createInsecure() : credentials.createSsl();
    this.grpc = new ConcordiumGRPCNodeClient(host, port, creds);
    this.contractAddress = ContractAddress.create(
      BigInt(config.contractIndex),
      BigInt(config.contractSubindex ?? 0),
    );
    this.signerAccount = config.signerAccount;
    this.signerPrivateKey = config.signerPrivateKey;
    this.explorerBaseUrl =
      config.explorerBaseUrl ?? 'https://ccdexplorer.io/testnet/transaction';
  }

  private async getModuleSchema(): Promise<ArrayBuffer> {
    if (this.cachedModuleSchema) {
      return this.cachedModuleSchema;
    }
    const instanceInfo = await this.grpc.getInstanceInfo(this.contractAddress);
    const rawSchema = await this.grpc.getEmbeddedSchema(instanceInfo.sourceModule);
    if (!rawSchema) {
      throw new Error('Embedded module schema not found on chain');
    }
    this.cachedModuleSchema = rawSchema.buffer;
    return rawSchema.buffer;
  }

  private toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
    const ab = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(ab).set(bytes);
    return ab;
  }

  private serializeParam(
    entrypoint: string,
    jsonParam: unknown,
    schema: ArrayBuffer,
  ): Parameter.Type {
    return serializeUpdateContractParameters(
      CONTRACT_NAME,
      EntrypointName.fromStringUnchecked(entrypoint),
      jsonParam,
      schema,
    );
  }

  async isActive(fuseIdHex: string): Promise<boolean> {
    const schema = await this.getModuleSchema();
    const param = this.serializeParam('is_active', { fuse_id: hexToBytes32(fuseIdHex) }, schema);
    const res = await this.grpc.invokeContract({
      contract: this.contractAddress,
      method: ReceiveName.create(CONTRACT_NAME, EntrypointName.fromStringUnchecked('is_active')),
      parameter: param,
    });
    if (res.tag !== 'success' || !res.returnValue) {
      return false;
    }
    const ab = this.toArrayBuffer(ReturnValue.toBuffer(res.returnValue));
    const parsed = deserializeReceiveReturnValue(
      ab,
      schema,
      CONTRACT_NAME,
      EntrypointName.fromStringUnchecked('is_active'),
    );
    return Boolean(parsed);
  }

  async getFuseState(fuseIdHex: string): Promise<OnChainFuseRecord | null> {
    const schema = await this.getModuleSchema();
    const param = this.serializeParam('get_fuse_state', { fuse_id: hexToBytes32(fuseIdHex) }, schema);
    const res = await this.grpc.invokeContract({
      contract: this.contractAddress,
      method: ReceiveName.create(
        CONTRACT_NAME,
        EntrypointName.fromStringUnchecked('get_fuse_state'),
      ),
      parameter: param,
    });
    if (res.tag !== 'success' || !res.returnValue) {
      return null;
    }
    const ab = this.toArrayBuffer(ReturnValue.toBuffer(res.returnValue));
    const parsed = deserializeReceiveReturnValue(
      ab,
      schema,
      CONTRACT_NAME,
      EntrypointName.fromStringUnchecked('get_fuse_state'),
    ) as { Some?: [Record<string, unknown>]; None?: unknown[] } | null;

    const raw = parsed?.Some?.[0];
    if (!raw) return null;
    const statusVal: unknown = raw.status;
    const isVariant = (name: string): boolean =>
      statusVal === name ||
      (typeof statusVal === 'object' && statusVal !== null && name in statusVal);
    const status: OnChainFuseStatus = isVariant('Killed')
      ? 'Killed'
      : isVariant('Tripped')
        ? 'Tripped'
        : 'Active';
    return {
      owner: String(raw.owner),
      proxyAccount: String(raw.proxy_account),
      cis8004TokenId: String(raw.cis8004_token_id),
      status,
      policyHash: bytes32ToHex(raw.policy_hash),
      latestAuditRoot: bytes32ToHex(raw.latest_audit_root),
      lastTripReason: String(raw.last_trip_reason ?? ''),
      eventCount: Number(raw.event_count ?? 0),
      updatedAt: String(raw.updated_at ?? ''),
    };
  }

  private async sendContractUpdate(
    entrypoint: string,
    jsonParam: unknown,
  ): Promise<ContractTxReceipt> {
    if (!this.signerAccount || !this.signerPrivateKey) {
      throw new Error('signerAccount and signerPrivateKey are required for contract writes');
    }
    return this.txMutex.runExclusive(async () => {
      const schema = await this.getModuleSchema();
      const param = this.serializeParam(entrypoint, jsonParam, schema);
      const sender = AccountAddress.fromBase58(this.signerAccount!);
      const { nonce } = await this.grpc.getNextAccountNonce(sender);

      const tx: AccountTransaction<AccountTransactionType.Update, UpdateContractInput> = {
        type: AccountTransactionType.Update,
        header: {
          sender,
          nonce,
          expiry: TransactionExpiry.futureMinutes(5),
        },
        payload: {
          amount: CcdAmount.zero(),
          address: this.contractAddress,
          receiveName: ReceiveName.create(
            CONTRACT_NAME,
            EntrypointName.fromStringUnchecked(entrypoint),
          ),
          message: param,
          maxContractExecutionEnergy: Energy.create(30_000n),
        },
      };

      const signer = buildAccountSigner(this.signerPrivateKey!);
      const sig = await signTransaction(tx, signer);
      const txHashObj = await this.grpc.sendAccountTransaction(tx, sig);
      const txHash = txHashObj.toString();
      const summaryRes = await this.grpc.waitForTransactionFinalization(txHashObj);
      const rawSummary = summaryRes.summary as unknown as { rejectReason?: unknown };
      if (rawSummary?.rejectReason) {
        const msg = JSON.stringify(rawSummary.rejectReason, (_, v) =>
          typeof v === 'bigint' ? v.toString() : v,
        );
        throw new Error(`Contract update ${entrypoint} rejected (${txHash}): ${msg}`);
      }
      return {
        txHash,
        explorerUrl: `${this.explorerBaseUrl}/${txHash}`,
        mode: 'testnet',
      };
    });
  }

  async registerFuse(input: RegisterOnChainFuseInput): Promise<ContractTxReceipt> {
    return this.sendContractUpdate('register_fuse', {
      fuse_id: hexToBytes32(input.fuseIdHex),
      cis8004_token_id: input.cis8004TokenId,
      policy_hash: hexToBytes32(input.policyHashHex),
      proxy_account: input.proxyAccount,
    });
  }

  async tripFuse(input: TripOnChainFuseInput): Promise<ContractTxReceipt> {
    return this.sendContractUpdate('trip_fuse', {
      fuse_id: hexToBytes32(input.fuseIdHex),
      reason_code: input.reasonCode,
      audit_root: hexToBytes32(input.auditRootHex),
    });
  }

  async killFuse(input: KillOnChainFuseInput): Promise<ContractTxReceipt> {
    return this.sendContractUpdate('kill_fuse', {
      fuse_id: hexToBytes32(input.fuseIdHex),
      audit_root: hexToBytes32(input.auditRootHex),
    });
  }

  async resetFuse(input: ResetOnChainFuseInput): Promise<ContractTxReceipt> {
    return this.sendContractUpdate('reset_fuse', {
      fuse_id: hexToBytes32(input.fuseIdHex),
      new_policy_hash: hexToBytes32(input.newPolicyHashHex),
      audit_root: hexToBytes32(input.auditRootHex),
    });
  }

  async anchorAuditRoot(input: AnchorAuditRootInput): Promise<ContractTxReceipt> {
    return this.sendContractUpdate('anchor_audit_root', {
      fuse_id: hexToBytes32(input.fuseIdHex),
      audit_root: hexToBytes32(input.auditRootHex),
      event_count: input.eventCount,
    });
  }
}

/**
 * Helper for M1-T2: deploys compiled module.wasm.v1 and initializes a fuse_breaker instance on Testnet.
 */
export async function deployAndInitFuseBreaker(options: {
  wasmPath: string;
  ownerAddress: string;
  ownerPrivateKey: string;
  existingModuleRef?: string;
  grpcHost?: string;
  grpcPort?: number;
}): Promise<{
  moduleRef: string;
  contractIndex: bigint;
  contractSubindex: bigint;
  deployTxHash: string;
  initTxHash: string;
}> {
  const grpc = new ConcordiumGRPCNodeClient(
    options.grpcHost ?? CONCORDIUM_TESTNET_GRPC_HOST,
    options.grpcPort ?? CONCORDIUM_TESTNET_GRPC_PORT,
    credentials.createSsl(),
  );
  const sender = AccountAddress.fromBase58(options.ownerAddress);
  const signer = buildAccountSigner(options.ownerPrivateKey);
  const safeJson = (v: unknown) =>
    JSON.stringify(v, (_, val) => (typeof val === 'bigint' ? val.toString() : val));

  let modRefStr = options.existingModuleRef;
  let deployTxHash = '';

  if (!modRefStr) {
    const wasmBytes = await readFile(options.wasmPath);
    const isRawWasm =
      wasmBytes.length >= 4 &&
      wasmBytes[0] === 0x00 &&
      wasmBytes[1] === 0x61 &&
      wasmBytes[2] === 0x73 &&
      wasmBytes[3] === 0x6d;

    const { nonce: nonce1 } = await grpc.getNextAccountNonce(sender);
    const deployTx: AccountTransaction<AccountTransactionType.DeployModule, DeployModulePayload> = {
      type: AccountTransactionType.DeployModule,
      header: {
        sender,
        nonce: nonce1,
        expiry: TransactionExpiry.futureMinutes(5),
      },
      payload: isRawWasm
        ? {
            version: 1,
            source: new Uint8Array(wasmBytes),
          }
        : {
            source: new Uint8Array(wasmBytes),
          },
    };
    const deploySig = await signTransaction(deployTx, signer);
    const deployHash = await grpc.sendAccountTransaction(deployTx, deploySig);
    deployTxHash = deployHash.toString();
    const deploySummary = await grpc.waitForTransactionFinalization(deployHash);
    const deployRaw = deploySummary.summary as unknown as {
      rejectReason?: unknown;
      moduleDeployed?: { contents?: unknown } | unknown;
    };
    if (deployRaw?.rejectReason) {
      throw new Error(`DeployModule rejected (${deployTxHash}): ${safeJson(deployRaw.rejectReason)}`);
    }
    const modEvent = deployRaw?.moduleDeployed as { contents?: unknown } | undefined;
    const rawModRef = modEvent?.contents ?? deployRaw?.moduleDeployed;
    modRefStr =
      typeof rawModRef === 'string'
        ? rawModRef
        : rawModRef && typeof (rawModRef as { toString?: () => string }).toString === 'function'
          ? (rawModRef as { toString: () => string }).toString()
          : undefined;
    if (!modRefStr || modRefStr === '[object Object]') {
      throw new Error(
        `DeployModule finalized (${deployTxHash}) but moduleRef missing: ${safeJson(deployRaw)}`,
      );
    }
  }

  const { nonce: nonce2 } = await grpc.getNextAccountNonce(sender);
  const initTx: AccountTransaction<AccountTransactionType.InitContract, InitContractInput> = {
    type: AccountTransactionType.InitContract,
    header: {
      sender,
      nonce: nonce2,
      expiry: TransactionExpiry.futureMinutes(5),
    },
    payload: {
      amount: CcdAmount.zero(),
      moduleRef: ModuleReference.fromHexString(modRefStr),
      initName: CONTRACT_NAME,
      param: Parameter.empty(),
      maxContractExecutionEnergy: Energy.create(30_000n),
    },
  };
  const initSig = await signTransaction(initTx, signer);
  const initHash = await grpc.sendAccountTransaction(initTx, initSig);
  const initSummary = await grpc.waitForTransactionFinalization(initHash);
  const initRaw = initSummary.summary as unknown as {
    rejectReason?: unknown;
    contractInitialized?: { address: ContractAddress.Type };
  };
  if (initRaw?.rejectReason) {
    throw new Error(
      `InitContract rejected (${initHash.toString()}): ${safeJson(initRaw.rejectReason)}`,
    );
  }
  const initContractAddr = initRaw?.contractInitialized?.address;
  if (!initContractAddr) {
    throw new Error(`InitContract finalized (${initHash.toString()}) but address missing`);
  }

  return {
    moduleRef: modRefStr,
    contractIndex: initContractAddr.index,
    contractSubindex: initContractAddr.subindex,
    deployTxHash,
    initTxHash: initHash.toString(),
  };
}
