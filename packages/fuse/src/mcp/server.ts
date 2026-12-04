import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { FuseClient, type FuseClientConfig } from '../sdk/index.js';

export const FUSE_NATIVE_TOOLS: Tool[] = [
  {
    name: 'fuse_fetch',
    description:
      'Fetch an HTTP or x402 paid endpoint through Fuse circuit breaker (enforces spend caps, velocity limits, CIS-8004 counterparty firewall, and on-chain kill switch).',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target HTTP(S) URL' },
        method: {
          type: 'string',
          enum: ['GET', 'POST', 'PUT', 'DELETE'],
          default: 'GET',
        },
        headers: { type: 'object', additionalProperties: { type: 'string' } },
        body: { type: 'string' },
        approvalId: {
          type: 'string',
          description: 'Approved step-up ID when retrying a 202 PENDING_HUMAN_APPROVAL call',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'fuse_task',
    description:
      'Execute an agent task through Fuse task-scoped circuit breaker (spend caps, velocity limits, CIS-8004 counterparty firewall, on-chain kill switch, Article 12 audit trail).',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Agent task identifier to execute under Fuse task scope' },
        url: { type: 'string', description: 'Target HTTP(S) URL for the task action' },
        method: {
          type: 'string',
          enum: ['GET', 'POST', 'PUT', 'DELETE'],
          default: 'GET',
        },
        body: { type: 'string' },
        toolName: { type: 'string' },
      },
      required: ['taskId', 'url'],
    },
  },
  {
    name: 'fuse_status',
    description:
      'Return live Fuse breaker state (ACTIVE/TRIPPED/KILLED), on-chain contract status, remaining budget, and latest audit root.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'fuse_verify_counterparty',
    description:
      'Verify a counterparty payTo address / CIS-8004 token / Agent Card SHA-256 on Concordium Agent Registry.',
    inputSchema: {
      type: 'object',
      properties: {
        payTo: { type: 'string' },
        agentTokenAddress: { type: 'string' },
        expectedOrigin: { type: 'string' },
        network: { type: 'string', enum: ['testnet', 'mainnet'], default: 'testnet' },
      },
      required: ['payTo'],
    },
  },
  {
    name: 'fuse_list_events',
    description:
      'List recorded EU AI Act Article 12 & 14 forensic events (settlements, tripped injections, blocks, kills).',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
      },
    },
  },
  {
    name: 'fuse_verify_audit_chain',
    description:
      'Cryptographically verify the entire Article 12 Ed25519 hash-chained audit ledger for this Fuse.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'fuse_request_override',
    description:
      'Check status of a PENDING_HUMAN_APPROVAL step-up override request (PENDING/APPROVED/DENIED/CONSUMED).',
    inputSchema: {
      type: 'object',
      properties: {
        approvalId: { type: 'string' },
      },
      required: ['approvalId'],
    },
  },
];

export const FUSE_NATIVE_TOOL_NAMES = new Set(FUSE_NATIVE_TOOLS.map((t) => t.name));

export async function handleFuseNativeTool(
  client: FuseClient,
  name: string,
  args: Record<string, unknown>,
) {
  switch (name) {
    case 'fuse_fetch': {
      const url = String(args.url ?? '');
      const method = typeof args.method === 'string' ? args.method : 'GET';
      const headers =
        args.headers && typeof args.headers === 'object'
          ? (args.headers as Record<string, string>)
          : undefined;
      const body = typeof args.body === 'string' ? args.body : undefined;
      const approvalId = typeof args.approvalId === 'string' ? args.approvalId : undefined;
      const res = await client.proxiedFetch(url, {
        method,
        headers,
        body,
        approvalId,
        toolName: 'fuse_fetch',
      });
      const text = await res.text();
      return {
        isError: res.status >= 400,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                status: res.status,
                outcome: res.headers.get('x-fuse-outcome'),
                reasonCode: res.headers.get('x-fuse-reason-code'),
                txHash: res.headers.get('x-fuse-tx-hash'),
                explorerUrl: res.headers.get('x-fuse-explorer-url'),
                approvalId: res.headers.get('x-fuse-approval-id'),
                eventHash: res.headers.get('x-fuse-event-hash'),
                body: safeJsonOrRaw(text),
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    case 'fuse_task': {
      const taskId = String(args.taskId ?? '');
      const url = String(args.url ?? '');
      const method = typeof args.method === 'string' ? args.method : 'GET';
      const body = typeof args.body === 'string' ? args.body : undefined;
      const toolName = typeof args.toolName === 'string' ? args.toolName : undefined;
      const taskRes = await client.executeTask({ taskId, url, method, body, toolName });
      const taskText = await taskRes.text();
      return {
        isError: taskRes.status >= 400,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                status: taskRes.status,
                taskId,
                outcome: taskRes.headers.get('x-fuse-outcome'),
                reasonCode: taskRes.headers.get('x-fuse-reason-code'),
                txHash: taskRes.headers.get('x-fuse-tx-hash'),
                explorerUrl: taskRes.headers.get('x-fuse-explorer-url'),
                eventHash: taskRes.headers.get('x-fuse-event-hash'),
                body: safeJsonOrRaw(taskText),
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    case 'fuse_status': {
      const status = await client.getStatus();
      return {
        isError: false,
        content: [{ type: 'text' as const, text: JSON.stringify(status, null, 2) }],
      };
    }

    case 'fuse_verify_counterparty': {
      const verdict = await client.verifyCounterparty({
        payTo: String(args.payTo ?? ''),
        agentTokenAddress:
          typeof args.agentTokenAddress === 'string' ? args.agentTokenAddress : undefined,
        expectedOrigin:
          typeof args.expectedOrigin === 'string' ? args.expectedOrigin : undefined,
        network: args.network === 'mainnet' ? 'mainnet' : 'testnet',
      });
      return {
        isError: !verdict.allowed,
        content: [{ type: 'text' as const, text: JSON.stringify(verdict, null, 2) }],
      };
    }

    case 'fuse_list_events': {
      const bundle = await client.getAuditBundle();
      const limit = typeof args.limit === 'number' ? args.limit : 20;
      const slice = bundle.events.slice(-limit);
      return {
        isError: false,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              { total: bundle.events.length, events: slice },
              null,
              2,
            ),
          },
        ],
      };
    }

    case 'fuse_verify_audit_chain': {
      const result = await client.verifyAuditChain();
      return {
        isError: !result.valid,
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    }

    case 'fuse_request_override': {
      const approvalId = String(args.approvalId ?? '');
      const status = await client.getApprovalStatus(approvalId);
      return {
        isError: status.status === 'DENIED' || status.status === 'EXPIRED',
        content: [{ type: 'text' as const, text: JSON.stringify(status, null, 2) }],
      };
    }

    default:
      return {
        isError: true,
        content: [{ type: 'text' as const, text: `Unknown Fuse tool: ${name}` }],
      };
  }
}

export function createFuseMcpServer(config: FuseClientConfig): Server {
  const client = new FuseClient(config);
  const server = new Server(
    { name: 'fuse-mcp', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: FUSE_NATIVE_TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    return handleFuseNativeTool(client, request.params.name, args);
  });

  return server;
}

export async function startFuseMcpStdio(config: FuseClientConfig): Promise<Server> {
  const server = createFuseMcpServer(config);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}

export function buildMcpClientConfig(options: {
  proxyUrl: string;
  fuseId: string;
  apiKey: string;
  wrapCommand?: string[];
}): Record<string, unknown> {
  const env = {
    FUSE_PROXY_URL: options.proxyUrl,
    FUSE_ID: options.fuseId,
    FUSE_API_KEY: options.apiKey,
  };
  if (options.wrapCommand && options.wrapCommand.length > 0) {
    return {
      mcpServers: {
        'fuse-wrapped': {
          command: 'npx',
          args: ['fuse', 'wrap', '--', ...options.wrapCommand],
          env,
        },
      },
    };
  }
  return {
    mcpServers: {
      fuse: {
        command: 'npx',
        args: ['fuse-mcp'],
        env,
      },
    },
  };
}

function safeJsonOrRaw(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
