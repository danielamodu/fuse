import { NextRequest, NextResponse } from 'next/server';
import {
  FUSE_NATIVE_TOOLS,
  FuseClient,
  handleFuseNativeTool,
} from 'fuse-agent';
import { getFuseRuntime } from '@/lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Fuse-Id, Mcp-Session-Id',
};

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null | undefined, result: unknown): NextResponse {
  return NextResponse.json(
    { jsonrpc: '2.0', id: id ?? null, result },
    { headers: CORS_HEADERS },
  );
}

function rpcErr(
  id: string | number | null | undefined,
  code: number,
  message: string,
  status = 200,
): NextResponse {
  return NextResponse.json(
    { jsonrpc: '2.0', id: id ?? null, error: { code, message } },
    { status, headers: CORS_HEADERS },
  );
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      ok: true,
      name: 'fuse-mcp',
      version: '0.1.1',
      protocol: 'mcp',
      transport: 'streamable-http',
      tools: FUSE_NATIVE_TOOLS,
    },
    { headers: CORS_HEADERS },
  );
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rpc = (await req.json().catch(() => null)) as JsonRpcRequest | null;
  if (!rpc || typeof rpc.method !== 'string') {
    return rpcErr(null, -32600, 'Invalid JSON-RPC 2.0 request', 400);
  }

  const { id, method, params } = rpc;

  if (method === 'notifications/initialized' || id === undefined) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  if (method === 'initialize') {
    return rpcOk(id, {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'fuse-mcp', version: '0.1.1' },
    });
  }

  if (method === 'ping') {
    return rpcOk(id, {});
  }

  if (method === 'tools/list') {
    return rpcOk(id, { tools: FUSE_NATIVE_TOOLS });
  }

  if (method === 'tools/call') {
    const fuseId =
      req.nextUrl.searchParams.get('fuseId')?.trim() ||
      req.headers.get('x-fuse-id')?.trim() ||
      '';
    const authHeader = req.headers.get('authorization') ?? '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    const apiKey = req.nextUrl.searchParams.get('apiKey')?.trim() || bearer;

    if (!fuseId || !apiKey) {
      return rpcErr(
        id,
        -32001,
        'Missing fuseId or apiKey credentials. Use the Remote MCP URL from Fuse Console (?fuseId=...&apiKey=fuse_sk_...).',
      );
    }

    const toolName = typeof params?.name === 'string' ? params.name : '';
    const toolArgs =
      params?.arguments && typeof params.arguments === 'object'
        ? (params.arguments as Record<string, unknown>)
        : {};

    const runtimeInstance = await getFuseRuntime();
    const internalBase = 'http://fuse.internal';
    const client = new FuseClient({
      proxyUrl: internalBase,
      fuseId,
      apiKey,
      fetchImpl: (input, init) => {
        const target =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (target.startsWith(internalBase)) {
          return Promise.resolve(
            runtimeInstance.honoApp.fetch(new Request(input, init)),
          );
        }
        return fetch(input, init);
      },
    });

    const result = await handleFuseNativeTool(client, toolName, toolArgs);
    return rpcOk(id, result);
  }

  return rpcErr(id, -32601, `Method not found: ${method}`);
}
