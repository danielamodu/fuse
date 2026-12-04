import { AccountAddress, buildBasicAccountSigner } from '@concordium/web-sdk';
import {
  ExactConcordiumScheme,
  type ClientConcordiumConfig,
} from '@x402/concordium/exact/client';
import type { PaymentPayload, PaymentRequirements, ResourceInfo } from '@x402/core/types';
import { sha256Hex } from '../core/crypto.js';
import { AsyncMutex } from '../core/state-store.js';

export interface FuseX402Signer {
  readonly mode: 'testnet' | 'local-test';
  readonly senderAddress: string;
  createPaymentPayload(
    requirements: PaymentRequirements,
    resource?: ResourceInfo,
  ): Promise<PaymentPayload>;
}

export class ConcordiumX402ClientSigner implements FuseX402Signer {
  readonly mode = 'testnet' as const;
  readonly senderAddress: string;
  private readonly scheme: ExactConcordiumScheme;
  private readonly signMutex = new AsyncMutex();

  constructor(
    senderAddress: string,
    privateKeyHex: string,
    config?: ClientConcordiumConfig,
  ) {
    this.senderAddress = senderAddress;
    this.scheme = new ExactConcordiumScheme(
      {
        accountAddress: AccountAddress.fromBase58(senderAddress),
        signer: buildBasicAccountSigner(privateKeyHex),
      },
      config,
    );
  }

  async createPaymentPayload(
    requirements: PaymentRequirements,
    resource?: ResourceInfo,
  ): Promise<PaymentPayload> {
    // Serialize sender account signing/nonce acquisition so concurrent requests never collide
    return this.signMutex.runExclusive(async () => {
      const partial = await this.scheme.createPaymentPayload(2, requirements);
      return {
        x402Version: partial.x402Version,
        resource,
        accepted: requirements,
        payload: partial.payload,
      };
    });
  }
}

export class LocalTestX402ClientSigner implements FuseX402Signer {
  readonly mode = 'local-test' as const;
  readonly senderAddress: string;
  private nonceCounter = 0;

  constructor(senderAddress = '3localAgentSenderAddressForTest1234567890') {
    this.senderAddress = senderAddress;
  }

  async createPaymentPayload(
    requirements: PaymentRequirements,
    resource?: ResourceInfo,
  ): Promise<PaymentPayload> {
    this.nonceCounter += 1;
    const feePayer =
      typeof requirements.extra?.feePayer === 'string'
        ? requirements.extra.feePayer
        : '3localSponsorAddressForTest123456789012345';
    const sigHex = sha256Hex(
      `${this.senderAddress}:${this.nonceCounter}:${requirements.payTo}:${requirements.amount}`,
    );

    const payload = {
      signedTransaction: {
        version: 1,
        header: {
          sender: this.senderAddress,
          nonce: this.nonceCounter,
          expiry: Math.floor(Date.now() / 1000) + 300,
          numSignatures: 1,
          sponsor: {
            address: feePayer,
            numSignatures: 1,
          },
        },
        payload:
          requirements.asset.toUpperCase() === 'CCD'
            ? {
                type: 'transfer',
                toAddress: requirements.payTo,
                amount: requirements.amount,
              }
            : {
                type: 'tokenUpdate',
                tokenId: requirements.asset,
                toAddress: requirements.payTo,
                amount: requirements.amount,
                operations: 'local-test-transfer',
              },
        signatures: {
          sender: { '0': { '0': sigHex } },
          sponsor: {},
        },
      },
    };

    return {
      x402Version: 2,
      resource,
      accepted: requirements,
      payload,
    };
  }
}
