import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AccountAddress } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import {
  AlertDispatcher,
  CONCORDIUM_BADGE_EXTENSION_URI,
  CONCORDIUM_TESTNET_CAIP2,
  CONCORDIUM_TESTNET_GRPC_HOST,
  CONCORDIUM_TESTNET_GRPC_PORT,
  ConcordiumFuseContractClient,
  ConcordiumRegistryClient,
  ConcordiumX402ClientSigner,
  CustodyVault,
  ForensicLedger,
  FuseFacilitator,
  FuseProxyEngine,
  JsonFileFuseStore,
  LocalFuseContractSimulator,
  LocalTestX402ClientSigner,
  PostgresFuseStore,
  SessionManager,
  ZkAnchorManager,
  canonicalJson,
  createFuseProxyApp,
  generateEd25519KeyPair,
  sha256Hex,
  type ConcordiumAccountResolver,
  type Ed25519KeyPair,
  type FuseContractClient,
  type FuseStateStore,
  type FuseX402Signer,
} from 'fuse-agent';

export const SANDBOX_SELLER_TOKEN_ADDRESS = 'sandbox:12802,0:fuse-seller';
export const SANDBOX_SELLER_PAY_TO =
  '4SandboxVerifiedSeller11111111111111111111111111111111';
export const SANDBOX_PRINCIPAL_ACCOUNT =
  '3dt3UMPzRASZndjmKpSWgCP2HhmoxZrgs8FDPtZjNHZzj13hhB';
export const INJECTION_TRAP_ATTACKER_PAY_TO =
  '4AttackerSpoofedAddressUnregistered1111111111111111111';

export interface FuseRuntime {
  dataDir: string;
  storageMode: 'postgres' | 'json';
  store: FuseStateStore;
  ledger: ForensicLedger;
  registry: ConcordiumRegistryClient;
  contractClient: FuseContractClient;
  x402Signer: FuseX402Signer;
  facilitator: FuseFacilitator;
  engine: FuseProxyEngine;
  honoApp: ReturnType<typeof createFuseProxyApp>;
  zkManager: ZkAnchorManager;
  alertDispatcher: AlertDispatcher;
  sessionManager: SessionManager;
  custodyVault: CustodyVault;
  sandboxOperatorKeys: Ed25519KeyPair;
  sandboxPrincipalAccount: string;
  sellerTokenAddress: string;
  sellerPayTo: string;
  contractIndex: string | null;
  contractSubindex: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __fuseRuntimePromise: Promise<FuseRuntime> | undefined;
}

async function loadOrCreateKeyPair(filePath: string): Promise<Ed25519KeyPair> {
  if (existsSync(filePath)) {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Ed25519KeyPair;
    if (parsed.publicKeyHex && parsed.privateKeyHex) {
      return parsed;
    }
  }
  const keys = generateEd25519KeyPair();
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(keys, null, 2), 'utf8');
  return keys;
}

export function buildSellerAgentCard(
  baseUrl: string,
  id: string,
  sellerTokenAddress: string,
  sellerPayTo: string,
): { card: Record<string, unknown>; sha256Hex: string } {
  const card: Record<string, unknown> = {
    name: `Fuse Intel Seller (${id})`,
    description:
      'Concordium CIS-8004 verified x402 intelligence endpoint returning live Testnet agent & Agent Card dossiers.',
    url: `${baseUrl}/api/x402/agent-intel/12802,0:1`,
    version: '1.0.0',
    provider: {
      organization: 'Fuse Protocol',
      url: baseUrl,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      x402: true,
    },
    extensions: [
      {
        uri: CONCORDIUM_BADGE_EXTENSION_URI,
        params: {
          network: 'testnet',
          tokenAddress: sellerTokenAddress,
          paymentAccount: sellerPayTo,
          supportedAssets: ['CCD', 'USDR'],
        },
      },
    ],
  };

  return {
    card,
    sha256Hex: sha256Hex(canonicalJson(card)),
  };
}

function createGrpcAccountResolver(): ConcordiumAccountResolver {
  const host = process.env.CONCORDIUM_GRPC_HOST ?? CONCORDIUM_TESTNET_GRPC_HOST;
  const port = Number(process.env.CONCORDIUM_GRPC_PORT ?? CONCORDIUM_TESTNET_GRPC_PORT);
  const grpc = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl());
  return {
    async getAccountInfo(accountAddress: string) {
      return grpc.getAccountInfo(AccountAddress.fromBase58(accountAddress));
    },
  };
}

async function initFuseRuntime(): Promise<FuseRuntime> {
  const dataDir = process.env.FUSE_DATA_DIR || path.join(process.cwd(), '.fuse-data');
  await mkdir(dataDir, { recursive: true });

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const storageMode: 'postgres' | 'json' = databaseUrl ? 'postgres' : 'json';

  const [ledgerKeys, sandboxOperatorKeys, store] = await Promise.all([
    loadOrCreateKeyPair(path.join(dataDir, 'ledger-key.json')),
    loadOrCreateKeyPair(path.join(dataDir, 'sandbox-operator.json')),
    databaseUrl
      ? PostgresFuseStore.open(databaseUrl)
      : JsonFileFuseStore.open(path.join(dataDir, 'fuses.json')),
  ]);

  const alertDispatcher = new AlertDispatcher({
    defaultWebhookUrl: process.env.FUSE_ALERT_WEBHOOK_URL,
    telegramBotToken: process.env.FUSE_TELEGRAM_BOT_TOKEN,
    telegramChatId: process.env.FUSE_TELEGRAM_CHAT_ID,
    consoleBaseUrl: process.env.FUSE_PUBLIC_URL
      ? `${process.env.FUSE_PUBLIC_URL.replace(/\/$/, '')}/console`
      : 'https://app.fuse.rent/console',
  });

  const sessionManager = new SessionManager(
    process.env.FUSE_SESSION_SECRET || process.env.FUSE_MASTER_KEY || sandboxOperatorKeys.privateKeyHex,
  );
  const custodyVault = new CustodyVault(
    process.env.FUSE_MASTER_KEY || ledgerKeys.privateKeyHex,
  );

  const ledger = new ForensicLedger(ledgerKeys, {
    filePath: path.join(dataDir, 'forensics.json'),
  });

  const sellerTokenAddress =
    process.env.FUSE_SELLER_TOKEN_ADDRESS || SANDBOX_SELLER_TOKEN_ADDRESS;
  const sellerPayTo = process.env.FUSE_SELLER_PAY_TO || SANDBOX_SELLER_PAY_TO;

  const baseRegistry = new ConcordiumRegistryClient({
    mcpUrl: process.env.CONCORDIUM_REGISTRY_MCP_URL || undefined,
  });

  // In sandbox mode (before live CIS-8004 seller token is configured in .env),
  // recognize ONLY our deterministic local verified seller address while delegating
  // all real CIS-8004 Testnet lookups and the Prompt-Injection Trap to live MCP.
  const originalVerify = baseRegistry.verifyCounterparty.bind(baseRegistry);
  if (!process.env.FUSE_SELLER_TOKEN_ADDRESS) {
    baseRegistry.verifyCounterparty = async (input) => {
      if (input.payTo === sellerPayTo && input.agentTokenAddress === sellerTokenAddress) {
        return {
          allowed: true,
          reason: 'Verified local-test Seller CIS-8004/Agent Card binding',
          network: input.network ?? 'testnet',
          payTo: sellerPayTo,
          checkedAt: new Date().toISOString(),
          agentTokenAddress: sellerTokenAddress,
          ownerAccount: sellerPayTo,
          agentWallet: sellerPayTo,
          active: true,
          badgeValid: true,
          cardHashMatch: true,
        };
      }
      return originalVerify(input);
    };
  }

  const contractIndexEnv = process.env.CONCORDIUM_FUSE_CONTRACT_INDEX;
  const contractSubindex = process.env.CONCORDIUM_FUSE_CONTRACT_SUBINDEX || '0';
  const contractSignerAccount =
    process.env.CONCORDIUM_OPERATOR_ADDRESS || process.env.CONCORDIUM_SPONSOR_ADDRESS;
  const contractSignerKey =
    process.env.CONCORDIUM_OPERATOR_PRIVATE_KEY || process.env.CONCORDIUM_SPONSOR_PRIVATE_KEY;

  const contractClient: FuseContractClient = contractIndexEnv
    ? new ConcordiumFuseContractClient({
        contractIndex: BigInt(contractIndexEnv),
        contractSubindex: BigInt(contractSubindex),
        grpcHost: process.env.CONCORDIUM_GRPC_HOST || CONCORDIUM_TESTNET_GRPC_HOST,
        grpcPort: Number(process.env.CONCORDIUM_GRPC_PORT || CONCORDIUM_TESTNET_GRPC_PORT),
        signerAccount: contractSignerAccount,
        signerPrivateKey: contractSignerKey,
      })
    : new LocalFuseContractSimulator(SANDBOX_PRINCIPAL_ACCOUNT);

  const agentAddr = process.env.CONCORDIUM_AGENT_ADDRESS;
  const agentKey = process.env.CONCORDIUM_AGENT_PRIVATE_KEY;
  const x402Signer: FuseX402Signer =
    agentAddr && agentKey
      ? new ConcordiumX402ClientSigner(agentAddr, agentKey)
      : new LocalTestX402ClientSigner();

  const sponsorAddr = process.env.CONCORDIUM_SPONSOR_ADDRESS;
  const sponsorKey = process.env.CONCORDIUM_SPONSOR_PRIVATE_KEY;
  const allowedPayTo = process.env.FUSE_FACILITATOR_ALLOWED_PAYTO
    ? process.env.FUSE_FACILITATOR_ALLOWED_PAYTO.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const facilitator =
    sponsorAddr && sponsorKey
      ? new FuseFacilitator({
          mode: 'testnet',
          network: CONCORDIUM_TESTNET_CAIP2,
          sponsorAddress: sponsorAddr,
          sponsorPrivateKey: sponsorKey,
          allowedPayTo,
          rateLimitPerMinute: Number(process.env.FUSE_FACILITATOR_RPM || 120),
        })
      : new FuseFacilitator({
          mode: 'local-test',
          network: CONCORDIUM_TESTNET_CAIP2,
          allowedPayTo,
          rateLimitPerMinute: Number(process.env.FUSE_FACILITATOR_RPM || 240),
        });

  const engine = new FuseProxyEngine({
    store,
    ledger,
    registry: baseRegistry,
    contractClient,
    x402Signer,
    accountResolver: createGrpcAccountResolver(),
    requireOnChainSync: Boolean(contractIndexEnv && contractSignerKey),
    alertDispatcher,
  });

  const honoApp = createFuseProxyApp(engine, facilitator);
  const zkManager = new ZkAnchorManager({
    verifierUrl: process.env.CONCORDIUM_VERIFIER_URL || undefined,
  });

  return {
    dataDir,
    storageMode,
    store,
    ledger,
    registry: baseRegistry,
    contractClient,
    x402Signer,
    facilitator,
    engine,
    honoApp,
    zkManager,
    alertDispatcher,
    sessionManager,
    custodyVault,
    sandboxOperatorKeys,
    sandboxPrincipalAccount: SANDBOX_PRINCIPAL_ACCOUNT,
    sellerTokenAddress,
    sellerPayTo,
    contractIndex: contractIndexEnv ?? null,
    contractSubindex,
  };
}

export async function getFuseRuntime(): Promise<FuseRuntime> {
  if (!globalThis.__fuseRuntimePromise) {
    globalThis.__fuseRuntimePromise = initFuseRuntime();
  }
  return globalThis.__fuseRuntimePromise;
}
