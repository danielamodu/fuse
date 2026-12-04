import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { FuseClient, type FuseClientConfig } from '../sdk/index.js';
import {
  FUSE_NATIVE_TOOLS,
  FUSE_NATIVE_TOOL_NAMES,
  handleFuseNativeTool,
} from './server.js';

export interface FuseMcpWrapperConfig extends FuseClientConfig {
  command: string;
  args: string[];
  env?: Record<string, string>;
  allowedUpstreamTools?: string[];
  blockedUpstreamTools?: string[];
}

/**
 * Transparent MCP-in-the-Middle Wrapper (`fuse wrap -- <any-mcp-server>`):
 * Spawns any existing stdio MCP server, exposes merged tools to the LLM client,
 * and enforces live Fuse active/on-chain kill state + tool policy before every upstream call.
 */
export async function startFuseMcpWrapper(config: FuseMcpWrapperConfig): Promise<{
  close: () => Promise<void>;
}> {
  const fuseClient = new FuseClient(config);
  const upstreamClient = new Client(
    { name: 'fuse-mcp-wrapper-client', version: '0.1.0' },
    { capabilities: {} },
  );

  const upstreamTransport = new StdioClientTransport({
    command: config.command,
    args: config.args,
    env: config.env,
    stderr: 'pipe',
  });

  await upstreamClient.connect(upstreamTransport);

  const server = new Server(
    { name: 'fuse-wrapped-mcp', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const upstreamList = await upstreamClient.listTools();
    const upstreamTools: Tool[] = (upstreamList.tools ?? []).filter((t) => {
      if (config.blockedUpstreamTools?.includes(t.name)) return false;
      if (config.allowedUpstreamTools && !config.allowedUpstreamTools.includes(t.name)) {
        return false;
      }
      return true;
    });

    const merged = [...upstreamTools];
    for (const nativeTool of FUSE_NATIVE_TOOLS) {
      if (!merged.some((t) => t.name === nativeTool.name)) {
        merged.push(nativeTool);
      }
    }
    return { tools: merged };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const toolName = request.params.name;
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;

    if (FUSE_NATIVE_TOOL_NAMES.has(toolName)) {
      return handleFuseNativeTool(fuseClient, toolName, args);
    }

    if (config.blockedUpstreamTools?.includes(toolName)) {
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              error: 'SCOPE_TOOL_DENIED',
              toolName,
              reason: `Upstream MCP tool "${toolName}" is blocked by Fuse wrapper policy`,
            }),
          },
        ],
      };
    }

    if (config.allowedUpstreamTools && !config.allowedUpstreamTools.includes(toolName)) {
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              error: 'SCOPE_TOOL_DENIED',
              toolName,
              reason: `Upstream MCP tool "${toolName}" is not in allowedUpstreamTools`,
            }),
          },
        ],
      };
    }

    // Gate every upstream MCP call against live Fuse + on-chain breaker state
    try {
      const status = await fuseClient.getStatus();
      if (status.status !== 'ACTIVE' || (status.onChainStatus && status.onChainStatus !== 'Active')) {
        return {
          isError: true,
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({
                error: status.status === 'KILLED' ? 'FUSE_KILLED' : 'FUSE_TRIPPED',
                fuseId: status.fuseId,
                status: status.status,
                onChainStatus: status.onChainStatus,
                reason:
                  status.tripReason ??
                  `Fuse is ${status.status}; upstream tool "${toolName}" blocked`,
              }),
            },
          ],
        };
      }
    } catch (err) {
      // Fail-closed if Fuse control plane cannot verify active state
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              error: 'FUSE_CONTROL_UNREACHABLE',
              reason: `Fail-closed: could not verify Fuse status (${err instanceof Error ? err.message : String(err)})`,
            }),
          },
        ],
      };
    }

    const upstreamResult = await upstreamClient.callTool({
      name: toolName,
      arguments: args,
    });
    return upstreamResult as {
      content: Array<{ type: 'text'; text: string }>;
      isError?: boolean;
    };
  });

  const stdioServerTransport = new StdioServerTransport();
  await server.connect(stdioServerTransport);

  return {
    close: async () => {
      await server.close();
      await upstreamClient.close();
    },
  };
}
