#!/usr/bin/env node
import { startFuseMcpStdio } from './server.js';

const proxyUrl = process.env.FUSE_PROXY_URL ?? 'http://localhost:3000/api';
const fuseId = process.env.FUSE_ID ?? '';
const apiKey = process.env.FUSE_API_KEY ?? '';

if (!fuseId || !apiKey) {
  console.error('fuse-mcp requires FUSE_ID and FUSE_API_KEY environment variables');
  process.exit(1);
}

await startFuseMcpStdio({ proxyUrl, fuseId, apiKey });
