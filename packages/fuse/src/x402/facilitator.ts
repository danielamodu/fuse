import { Hono } from 'hono';
import {
  getConcordiumGrpcUrl,
  getExplorerTxUrl,
  parseGrpcUrl,
  toConcordiumFacilitatorSigner,
} from '@x402/concordium';
import { ExactConcordiumScheme } from '@x402/concordium/exact/facilitator';
import type {
  Network,
  PaymentPayload,
  PaymentRequirements,
  SettleResponse,
  SupportedResponse,
  VerifyResponse,
} from '@x402/core/types';
import { AsyncMutex } from '../core/state-store.js';
import { CONCORDIUM_TESTNET_CAIP2 } from '../core/types.js';

export interface FuseFacilitatorConfig {
  mode: 'testnet' | 'local-test';
  network?: Network;
  sponsorAddress?: string;
  sponsorPrivateKey?: string;
  allowedPayTo?: string[];
  rateLimitPerMinute?: number;
  requireFinalization?: boolean;
}

export type FuseSettleResponse = SettleResponse & {
  mode: 'testnet' | 'local-test';
  explorerUrl: string | null;
};

export class FuseFacilitator {
  readonly mode: 'testnet' | 'local-test';
  readonly network: Network;
  readonly sponsorAddress: string;
  private readonly scheme?: ExactConcordiumScheme;
  private readonly allowedPayTo?: Set<string>;
  private readonly rateLimitPerMinute: number;
  private readonly ipTimestamps = new Map<string, number[]>();
  private readonly settleMutex = new AsyncMutex();
  private localCounter = 0;

  constructor(config: FuseFacilitatorConfig) {
    this.mode = config.mode;
    this.network = (config.network ?? CONCORDIUM_TESTNET_CAIP2) as Network;
    this.allowedPayTo =
      config.allowedPayTo && config.allowedPayTo.length > 0
        ? new Set(config.allowedPayTo)
        : undefined;
    this.rateLimitPerMinute = config.rateLimitPerMinute ?? 120;

    if (config.mode === 'testnet') {
      if (!config.sponsorAddress || !config.sponsorPrivateKey) {
        throw new Error(
          'sponsorAddress and sponsorPrivateKey are required for testnet FuseFacilitator',
        );
      }
      this.sponsorAddress = config.sponsorAddress;
      const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(this.network));
      const signer = toConcordiumFacilitatorSigner(
        config.sponsorAddress,
        config.sponsorPrivateKey,
        { host, port, useTls: true, network: this.network },
      );
      this.scheme = new ExactConcordiumScheme({
        signer,
        requireFinalization: config.requireFinalization ?? true,
      });
    } else {
      this.sponsorAddress =
        config.sponsorAddress ?? '3localSponsorAddressForTest123456789012345';
    }
  }

  checkRateLimit(clientIp: string): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    const recent = (this.ipTimestamps.get(clientIp) ?? []).filter((t) => t >= cutoff);
    if (recent.length >= this.rateLimitPerMinute) {
      this.ipTimestamps.set(clientIp, recent);
      return false;
    }
    recent.push(now);
    this.ipTimestamps.set(clientIp, recent);
    return true;
  }

  getSupported(): SupportedResponse {
    if (this.scheme) {
      return {
        kinds: [
          {
            x402Version: 2,
            scheme: 'exact',
            network: this.network,
            extra: this.scheme.getExtra(this.network),
          },
        ],
        extensions: [],
        signers: { [this.network]: this.scheme.getSigners(this.network) },
      };
    }

    return {
      kinds: [
        {
          x402Version: 2,
          scheme: 'exact',
          network: this.network,
          extra: { feePayer: this.sponsorAddress, sponsored: true },
        },
      ],
      extensions: [],
      signers: { [this.network]: [this.sponsorAddress] },
    };
  }

  async verify(
    payload: PaymentPayload,
    requirements: PaymentRequirements,
  ): Promise<VerifyResponse> {
    if (this.allowedPayTo && !this.allowedPayTo.has(requirements.payTo)) {
      return {
        isValid: false,
        invalidReason: 'seller_not_allowlisted',
        invalidMessage: `payTo ${requirements.payTo} is not on facilitator allowlist`,
      };
    }

    if (this.scheme) {
      return this.scheme.verify(payload, requirements);
    }

    return this.verifyLocalTest(payload, requirements);
  }

  async settle(
    payload: PaymentPayload,
    requirements: PaymentRequirements,
  ): Promise<FuseSettleResponse> {
    return this.settleMutex.runExclusive(async () => {
      if (this.allowedPayTo && !this.allowedPayTo.has(requirements.payTo)) {
        return {
          success: false,
          errorReason: 'seller_not_allowlisted',
          errorMessage: `payTo ${requirements.payTo} is not on facilitator allowlist`,
          transaction: '',
          network: requirements.network,
          mode: this.mode,
          explorerUrl: null,
        };
      }

      if (this.scheme) {
        const res = await this.scheme.settle(payload, requirements);
        const explorerUrl =
          res.success && res.transaction
            ? (getExplorerTxUrl(requirements.network, res.transaction) ?? null)
            : null;
        return {
          ...res,
          mode: 'testnet',
          explorerUrl,
        };
      }

      const verification = this.verifyLocalTest(payload, requirements);
      if (!verification.isValid) {
        return {
          success: false,
          errorReason: verification.invalidReason ?? 'verification_failed',
          errorMessage: verification.invalidMessage,
          payer: verification.payer,
          transaction: '',
          network: requirements.network,
          mode: 'local-test',
          explorerUrl: null,
        };
      }

      this.localCounter += 1;
      const txHash = `local_x402_tx_${this.localCounter}_${Date.now()}`;
      return {
        success: true,
        payer: verification.payer,
        transaction: txHash,
        network: requirements.network,
        amount: requirements.amount,
        mode: 'local-test',
        explorerUrl: null,
      };
    });
  }

  private verifyLocalTest(
    payload: PaymentPayload,
    requirements: PaymentRequirements,
  ): VerifyResponse {
    if (payload.x402Version !== 2 || payload.accepted?.scheme !== 'exact') {
      return { isValid: false, invalidReason: 'unsupported_scheme' };
    }
    const signedTx = (payload.payload as {
      signedTransaction?: {
        version?: number;
        header?: {
          sender?: string;
          expiry?: number;
          sponsor?: { address?: string };
        };
        payload?: {
          type?: string;
          toAddress?: string;
          amount?: string;
          tokenId?: string;
        };
        signatures?: { sender?: Record<string, unknown> };
      };
    })?.signedTransaction;

    if (!signedTx || signedTx.version !== 1 || !signedTx.header?.sender) {
      return { isValid: false, invalidReason: 'invalid_concordium_v1_tx' };
    }
    if (
      !signedTx.signatures?.sender ||
      Object.keys(signedTx.signatures.sender).length === 0
    ) {
      return {
        isValid: false,
        invalidReason: 'missing_sender_signature',
        payer: signedTx.header.sender,
      };
    }
    if (signedTx.payload?.toAddress && signedTx.payload.toAddress !== requirements.payTo) {
      return {
        isValid: false,
        invalidReason: 'recipient_mismatch',
        payer: signedTx.header.sender,
      };
    }
    if (signedTx.payload?.amount && signedTx.payload.amount !== requirements.amount) {
      return {
        isValid: false,
        invalidReason: 'amount_mismatch',
        payer: signedTx.header.sender,
      };
    }

    return {
      isValid: true,
      payer: signedTx.header.sender,
    };
  }
}

export function createFacilitatorRoutes(facilitator: FuseFacilitator): Hono {
  const app = new Hono();

  app.get('/health', (c) =>
    c.json({
      ok: true,
      mode: facilitator.mode,
      network: facilitator.network,
      sponsorAddress: facilitator.sponsorAddress,
    }),
  );

  app.get('/supported', (c) => c.json(facilitator.getSupported()));

  app.post('/verify', async (c) => {
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    if (!facilitator.checkRateLimit(ip)) {
      return c.json({ isValid: false, invalidReason: 'rate_limited' }, 429);
    }
    const body = (await c.req.json()) as {
      paymentPayload: PaymentPayload;
      paymentRequirements: PaymentRequirements;
    };
    const res = await facilitator.verify(body.paymentPayload, body.paymentRequirements);
    return c.json(res, res.isValid ? 200 : 400);
  });

  app.post('/settle', async (c) => {
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    if (!facilitator.checkRateLimit(ip)) {
      return c.json({ success: false, errorReason: 'rate_limited' }, 429);
    }
    const body = (await c.req.json()) as {
      paymentPayload: PaymentPayload;
      paymentRequirements: PaymentRequirements;
    };
    const res = await facilitator.settle(body.paymentPayload, body.paymentRequirements);
    return c.json(res, res.success ? 200 : 400);
  });

  return app;
}
