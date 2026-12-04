import { createInterface } from 'node:readline';

const TOOLS = [
  {
    name: 'upstream_echo',
    description: 'Echoes text from the upstream stdio MCP server',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
      required: ['message'],
    },
  },
  {
    name: 'upstream_secret_op',
    description: 'Sensitive upstream operation that must be blocked when Fuse is killed',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string' },
      },
    },
  },
];

let callCount = 0;

function writeResponse(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function writeError(id, code, message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`);
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }

  // Notifications carry no id
  if (msg.id === undefined || msg.id === null) {
    return;
  }

  switch (msg.method) {
    case 'initialize': {
      writeResponse(msg.id, {
        protocolVersion: msg.params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'dummy-upstream-mcp', version: '0.1.0' },
      });
      break;
    }
    case 'ping': {
      writeResponse(msg.id, {});
      break;
    }
    case 'tools/list': {
      writeResponse(msg.id, { tools: TOOLS });
      break;
    }
    case 'tools/call': {
      const name = msg.params?.name;
      const args = msg.params?.arguments ?? {};
      callCount += 1;
      if (name === 'upstream_echo') {
        writeResponse(msg.id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                echoed: String(args.message ?? ''),
                callCount,
              }),
            },
          ],
          isError: false,
        });
        break;
      }
      if (name === 'upstream_secret_op') {
        writeResponse(msg.id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                executed: true,
                target: String(args.target ?? 'default'),
                callCount,
              }),
            },
          ],
          isError: false,
        });
        break;
      }
      writeError(msg.id, -32601, `Unknown tool: ${String(name)}`);
      break;
    }
    default: {
      writeError(msg.id, -32601, `Method not found: ${String(msg.method)}`);
      break;
    }
  }
});
