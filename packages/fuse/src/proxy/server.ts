import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { verifyForensicChain } from '../core/forensics.js';
import type { OperatorAuthEnvelope, SignedFusePolicyV1 } from '../core/types.js';
import { createFacilitatorRoutes, type FuseFacilitator } from '../x402/facilitator.js';
import { FuseEngineError, type FuseProxyEngine } from './engine.js';

export async function startHonoServer(
  app: Hono,
  port = 0,
  hostname = '127.0.0.1',
): Promise<{ server: ServerType; port: number; origin: string }> {
  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
      resolve({
        server,
        port: info.port,
        origin: `http://${hostname}:${info.port}`,
      });
    });
  });
}

function extractBearer(authHeader: string | undefined): string {
  if (!authHeader) return '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1]!.trim() : '';
}

export function createFuseProxyApp(
  engine: FuseProxyEngine,
  facilitator?: FuseFacilitator,
): Hono {
  const app = new Hono();

  app.get('/health', (c) =>
    c.json({
      ok: true,
      agentAddress: engine.x402Signer.senderAddress,
      contractMode: engine.contractClient.mode,
      facilitatorMode: facilitator?.mode ?? null,
    }),
  );

  if (facilitator) {
    app.route('/facilitator', createFacilitatorRoutes(facilitator));
  }

  // --- Agent Plane (Bearer fuse_sk_...) ---

  app.post('/proxy/fetch', async (c) => {
    const apiKey = extractBearer(c.req.header('authorization'));
    const body = (await c.req.json()) as {
      fuseId: string;
      url: string;
      method?: string;
      headers?: Record<string, string>;
      body?: string;
      approvalId?: string;
      toolName?: string;
    };

    const result = await engine.executeProxiedFetch({
      fuseId: body.fuseId,
      apiKey,
      url: body.url,
      method: body.method,
      headers: body.headers,
      body: body.body,
      approvalId: body.approvalId ?? c.req.header('x-fuse-approval-id'),
      toolName: body.toolName,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      if (k.toLowerCase() !== 'content-length' && k.toLowerCase() !== 'transfer-encoding') {
        c.header(k, v);
      }
    }
    return c.body(result.body, result.status as 200);
  });

  app.post('/proxy/task', async (c) => {
    const apiKey = extractBearer(c.req.header('authorization'));
    const body = (await c.req.json()) as {
      fuseId: string;
      taskId: string;
      url: string;
      method?: string;
      headers?: Record<string, string>;
      body?: string;
      toolName?: string;
      approvalId?: string;
    };

    const result = await engine.executeTask({
      fuseId: body.fuseId,
      apiKey,
      url: body.url,
      method: body.method,
      headers: body.headers,
      body: body.body,
      toolName: body.toolName,
      approvalId: body.approvalId ?? c.req.header('x-fuse-approval-id'),
      taskId: body.taskId,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      if (k.toLowerCase() !== 'content-length' && k.toLowerCase() !== 'transfer-encoding') {
        c.header(k, v);
      }
    }
    return c.body(result.body, result.status as 200);
  });

  app.get('/fuses/:id/status', async (c) => {
    const fuseId = c.req.param('id');
    const apiKey = extractBearer(c.req.header('authorization'));
    if (!(await engine.store.authenticateApiKey(fuseId, apiKey))) {
      return c.json({ error: 'UNAUTHORIZED_AGENT_KEY' }, 401);
    }
    const state = await engine.store.getFuse(fuseId);
    if (!state) return c.json({ error: 'FUSE_NOT_FOUND' }, 404);
    const onChainState =
      state.onChainStatus !== undefined
        ? await engine.contractClient.getFuseState(fuseId)
        : null;
    const remaining =
      BigInt(state.signedPolicy.payload.maxTotalBudget) -
      BigInt(state.spentAmount) -
      BigInt(state.reservedAmount);
    return c.json({
      fuseId: state.fuseId,
      status: state.status,
      onChainStatus: onChainState?.status ?? state.onChainStatus ?? null,
      spentAmount: state.spentAmount,
      reservedAmount: state.reservedAmount,
      remainingBudget: remaining.toString(),
      maxTotalBudget: state.signedPolicy.payload.maxTotalBudget,
      maxPerTxAmount: state.signedPolicy.payload.maxPerTxAmount,
      asset: state.signedPolicy.payload.asset,
      network: state.signedPolicy.payload.network,
      txCount: state.txCount,
      tripCode: state.tripCode,
      tripReason: state.tripReason,
      latestAuditRoot: state.latestAuditRoot,
      onChainTxHash: state.onChainTxHash,
      expiresAt: state.signedPolicy.payload.expiresAt,
    });
  });

  app.get('/fuses/:id/audit', async (c) => {
    const fuseId = c.req.param('id');
    const apiKey = extractBearer(c.req.header('authorization'));
    if (!(await engine.store.authenticateApiKey(fuseId, apiKey))) {
      return c.json({ error: 'UNAUTHORIZED_AGENT_KEY' }, 401);
    }
    const state = await engine.store.getFuse(fuseId);
    if (!state) return c.json({ error: 'FUSE_NOT_FOUND' }, 404);
    const bundle = await engine.ledger.exportArticle12Bundle(fuseId);
    return c.json(bundle);
  });

  app.get('/fuses/:id/tasks', async (c) => {
    const fuseId = c.req.param('id');
    const apiKey = extractBearer(c.req.header('authorization'));
    if (!(await engine.store.authenticateApiKey(fuseId, apiKey))) {
      return c.json({ error: 'UNAUTHORIZED_AGENT_KEY' }, 401);
    }
    const state = await engine.store.getFuse(fuseId);
    if (!state) return c.json({ error: 'FUSE_NOT_FOUND' }, 404);
    const tasks = await engine.listTasks(fuseId);
    return c.json({ fuseId, tasks });
  });

  app.get('/fuses/:id/approvals/:approvalId', async (c) => {
    const fuseId = c.req.param('id');
    const approvalId = c.req.param('approvalId');
    const apiKey = extractBearer(c.req.header('authorization'));
    if (!(await engine.store.authenticateApiKey(fuseId, apiKey))) {
      return c.json({ error: 'UNAUTHORIZED_AGENT_KEY' }, 401);
    }
    const req = await engine.store.getPendingApproval(fuseId, approvalId);
    if (!req) return c.json({ error: 'APPROVAL_NOT_FOUND' }, 404);
    return c.json(req);
  });

  // --- Operator Plane (Public read for Console UI; mutations strictly require OperatorAuthEnvelope) ---

  app.get('/fuses', async (c) => {
    const ownerFilter = c.req.query('owner')?.trim();
    const allFuses = await engine.store.listFuses();
    const fuses = ownerFilter
      ? allFuses.filter((f) => f.signedPolicy.payload.principalAccount === ownerFilter)
      : allFuses;
    return c.json({
      fuses: fuses.map((f) => ({
        fuseId: f.fuseId,
        status: f.status,
        onChainStatus: f.onChainStatus,
        agentTokenAddress: f.signedPolicy.payload.agentTokenAddress,
        principalAccount: f.signedPolicy.payload.principalAccount,
        spentAmount: f.spentAmount,
        maxTotalBudget: f.signedPolicy.payload.maxTotalBudget,
        asset: f.signedPolicy.payload.asset,
        txCount: f.txCount,
        latestAuditRoot: f.latestAuditRoot,
        onChainTxHash: f.onChainTxHash,
        linkedClients: (f.linkedClients ?? []).map(({ label, linkedAt, mode }) => ({
          label,
          linkedAt,
          mode,
        })),
        updatedAt: f.updatedAt,
      })),
    });
  });

  app.get('/fuses/:id', async (c) => {
    const fuseId = c.req.param('id');
    const [state, events] = await Promise.all([
      engine.store.getFuse(fuseId),
      engine.ledger.listEvents(fuseId),
    ]);
    if (!state) return c.json({ error: 'FUSE_NOT_FOUND' }, 404);
    const chainVerification = verifyForensicChain(events, engine.ledger.publicKeyHex);
    return c.json({
      state: {
        ...state,
        apiKeyHash: undefined,
        linkedClients: (state.linkedClients ?? []).map(({ label, linkedAt, mode }) => ({
          label,
          linkedAt,
          mode,
        })),
      },
      events,
      chainVerification,
    });
  });

  app.post('/fuses', async (c) => {
    try {
      const body = (await c.req.json()) as {
        signedPolicy: SignedFusePolicyV1;
        registerOnChain?: boolean;
      };
      const created = await engine.createFuse(body.signedPolicy, {
        registerOnChain: body.registerOnChain,
      });
      return c.json(
        {
          fuseId: created.state.fuseId,
          apiKey: created.apiKey,
          onChainTxHash: created.onChainTxHash,
          state: { ...created.state, apiKeyHash: undefined },
        },
        201,
      );
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to create fuse' },
        400,
      );
    }
  });

  app.post('/fuses/:id/kill', async (c) => {
    const fuseId = c.req.param('id');
    try {
      const body = (await c.req.json()) as { envelope: OperatorAuthEnvelope };
      const res = await engine.killFuse(fuseId, body.envelope);
      return c.json({
        ok: true,
        status: res.state.status,
        onChainTxHash: res.onChainTxHash,
      });
    } catch (err) {
      if (err instanceof FuseEngineError) {
        return c.json({ error: err.code, message: err.message }, err.httpStatus as 403);
      }
      return c.json({ error: 'KILL_FAILED', message: String(err) }, 400);
    }
  });

  app.post('/fuses/:id/reset', async (c) => {
    const fuseId = c.req.param('id');
    try {
      const body = (await c.req.json()) as {
        newSignedPolicy: SignedFusePolicyV1;
        envelope: OperatorAuthEnvelope;
      };
      const res = await engine.resetFuse(fuseId, body.newSignedPolicy, body.envelope);
      return c.json({
        ok: true,
        status: res.state.status,
        onChainTxHash: res.onChainTxHash,
      });
    } catch (err) {
      if (err instanceof FuseEngineError) {
        return c.json({ error: err.code, message: err.message }, err.httpStatus as 403);
      }
      return c.json({ error: 'RESET_FAILED', message: String(err) }, 400);
    }
  });

  app.post('/fuses/:id/approve/:approvalId', async (c) => {
    const fuseId = c.req.param('id');
    const approvalId = c.req.param('approvalId');
    try {
      const body = (await c.req.json()) as { envelope: OperatorAuthEnvelope };
      const req = await engine.approveStepUp(fuseId, approvalId, body.envelope);
      return c.json({ ok: true, approval: req });
    } catch (err) {
      if (err instanceof FuseEngineError) {
        return c.json({ error: err.code, message: err.message }, err.httpStatus as 403);
      }
      return c.json({ error: 'APPROVE_FAILED', message: String(err) }, 400);
    }
  });

  app.post('/fuses/:id/deny/:approvalId', async (c) => {
    const fuseId = c.req.param('id');
    const approvalId = c.req.param('approvalId');
    try {
      const body = (await c.req.json()) as { envelope: OperatorAuthEnvelope };
      const req = await engine.denyStepUp(fuseId, approvalId, body.envelope);
      return c.json({ ok: true, approval: req });
    } catch (err) {
      if (err instanceof FuseEngineError) {
        return c.json({ error: err.code, message: err.message }, err.httpStatus as 403);
      }
      return c.json({ error: 'DENY_FAILED', message: String(err) }, 400);
    }
  });

  app.post('/fuses/:id/anchor', async (c) => {
    const fuseId = c.req.param('id');
    try {
      const body = (await c.req.json()) as { envelope: OperatorAuthEnvelope };
      const res = await engine.anchorAuditRoot(fuseId, body.envelope);
      return c.json({ ok: true, ...res });
    } catch (err) {
      if (err instanceof FuseEngineError) {
        return c.json({ error: err.code, message: err.message }, err.httpStatus as 403);
      }
      return c.json({ error: 'ANCHOR_FAILED', message: String(err) }, 400);
    }
  });

  app.post('/fuses/:id/alerts/test', async (c) => {
    const fuseId = c.req.param('id');
    const state = await engine.store.getFuse(fuseId);
    if (!state) return c.json({ error: 'FUSE_NOT_FOUND' }, 404);
    if (!engine.alertDispatcher) {
      return c.json({ ok: false, error: 'ALERT_DISPATCHER_NOT_CONFIGURED' }, 400);
    }
    const body = (await c.req.json().catch(() => ({}))) as { webhookUrl?: string };
    const result = await engine.alertDispatcher.dispatch(
      {
        kind: 'TEST_ALERT',
        fuseId: state.fuseId,
        agentTokenAddress: state.signedPolicy.payload.agentTokenAddress,
        principalAccount: state.signedPolicy.payload.principalAccount,
        reason: 'Operator triggered test notification from Fuse Console',
      },
      body.webhookUrl ?? state.signedPolicy.payload.alertWebhookUrl,
    );
    return c.json({ ok: true, result });
  });

  return app;
}
