export type AlertEventKind =
  | 'STEP_UP_REQUIRED'
  | 'FUSE_TRIPPED'
  | 'FUSE_KILLED'
  | 'TEST_ALERT';

export interface AlertEvent {
  kind: AlertEventKind;
  fuseId: string;
  agentTokenAddress: string;
  principalAccount: string;
  reason: string;
  amount?: string;
  asset?: string;
  targetUrl?: string;
  approvalId?: string;
  onChainTxHash?: string;
  consoleUrl?: string;
  timestamp?: string;
}

export interface AlertDispatcherConfig {
  defaultWebhookUrl?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  consoleBaseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface AlertDispatchResult {
  deliveredWebhook: boolean;
  deliveredTelegram: boolean;
  errors: string[];
}

export class AlertDispatcher {
  private readonly defaultWebhookUrl?: string;
  private readonly telegramBotToken?: string;
  private readonly telegramChatId?: string;
  private readonly consoleBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(config: AlertDispatcherConfig = {}) {
    this.defaultWebhookUrl = config.defaultWebhookUrl?.trim() || undefined;
    this.telegramBotToken = config.telegramBotToken?.trim() || undefined;
    this.telegramChatId = config.telegramChatId?.trim() || undefined;
    this.consoleBaseUrl = config.consoleBaseUrl ?? 'https://app.fuse.rent/console';
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.timeoutMs = config.timeoutMs ?? 4000;
  }

  isConfigured(overrideWebhookUrl?: string): boolean {
    return Boolean(
      overrideWebhookUrl?.trim() ||
        this.defaultWebhookUrl ||
        (this.telegramBotToken && this.telegramChatId),
    );
  }

  formatSummaryText(event: AlertEvent): string {
    const tag =
      event.kind === 'STEP_UP_REQUIRED'
        ? '[FUSE APPROVAL NEEDED]'
        : event.kind === 'FUSE_TRIPPED'
          ? '[FUSE TRIPPED]'
          : event.kind === 'FUSE_KILLED'
            ? '[FUSE EMERGENCY KILLED]'
            : '[FUSE TEST ALERT]';

    const parts = [
      `${tag} Guard ${event.fuseId.slice(0, 14)}... (${event.agentTokenAddress})`,
      `Reason: ${event.reason}`,
    ];
    if (event.amount && event.asset) {
      parts.push(`Amount: ${event.amount} micro-${event.asset}`);
    }
    if (event.approvalId) {
      parts.push(`Approval ID: ${event.approvalId}`);
    }
    if (event.targetUrl) {
      parts.push(`Target: ${event.targetUrl}`);
    }
    if (event.onChainTxHash) {
      parts.push(`Explorer: https://ccdexplorer.io/testnet/transaction/${event.onChainTxHash}`);
    }
    parts.push(`Console: ${event.consoleUrl ?? this.consoleBaseUrl}`);
    return parts.join('\n');
  }

  async dispatch(
    event: AlertEvent,
    overrideWebhookUrl?: string,
  ): Promise<AlertDispatchResult> {
    const webhookUrl = overrideWebhookUrl?.trim() || this.defaultWebhookUrl;
    const summaryText = this.formatSummaryText(event);
    const errors: string[] = [];
    let deliveredWebhook = false;
    let deliveredTelegram = false;

    const payload = {
      ...event,
      timestamp: event.timestamp ?? new Date().toISOString(),
      consoleUrl: event.consoleUrl ?? this.consoleBaseUrl,
      // Slack & Discord compatible fields alongside structured Fuse metadata
      text: summaryText,
      content: summaryText,
    };

    if (webhookUrl) {
      try {
        const res = await this.fetchImpl(webhookUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!res.ok) {
          errors.push(`Webhook HTTP ${res.status}`);
        } else {
          deliveredWebhook = true;
        }
      } catch (err) {
        errors.push(`Webhook failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (this.telegramBotToken && this.telegramChatId) {
      try {
        const tgUrl = `https://api.telegram.org/bot${this.telegramBotToken}/sendMessage`;
        const res = await this.fetchImpl(tgUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            chat_id: this.telegramChatId,
            text: summaryText,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!res.ok) {
          errors.push(`Telegram HTTP ${res.status}`);
        } else {
          deliveredTelegram = true;
        }
      } catch (err) {
        errors.push(`Telegram failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return { deliveredWebhook, deliveredTelegram, errors };
  }
}
