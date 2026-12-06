import { Pool, type PoolConfig } from 'pg';
import type { FuseRuntimeState, FuseTaskRecord } from './types.js';
import { MemoryFuseStore } from './state-store.js';

export interface PostgresPoolLike {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[] }>;
  connect(): Promise<{
    query<R = Record<string, unknown>>(
      text: string,
      values?: unknown[],
    ): Promise<{ rows: R[] }>;
    release(): void;
  }>;
  end?(): Promise<void>;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS fuse_guards (
  fuse_id TEXT PRIMARY KEY,
  principal_account TEXT NOT NULL,
  status TEXT NOT NULL,
  state_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fuse_guards_principal
  ON fuse_guards (principal_account);

CREATE TABLE IF NOT EXISTS fuse_tasks (
  task_id TEXT PRIMARY KEY,
  fuse_id TEXT NOT NULL,
  status TEXT NOT NULL,
  task_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fuse_tasks_fuse_id
  ON fuse_tasks (fuse_id);
`;

export class PostgresFuseStore extends MemoryFuseStore {
  private readonly pool: PostgresPoolLike;

  private constructor(pool: PostgresPoolLike) {
    super();
    this.pool = pool;
  }

  static async open(
    connectionOrPool: string | PoolConfig | PostgresPoolLike,
  ): Promise<PostgresFuseStore> {
    const pool: PostgresPoolLike =
      typeof connectionOrPool === 'string'
        ? new Pool({ connectionString: connectionOrPool })
        : 'query' in connectionOrPool && 'connect' in connectionOrPool
          ? connectionOrPool
          : new Pool(connectionOrPool);

    const store = new PostgresFuseStore(pool);
    await store.initialize();
    return store;
  }

  private async initialize(): Promise<void> {
    await this.pool.query(SCHEMA_SQL);

    const guardsRes = await this.pool.query<{
      fuse_id: string;
      state_json: FuseRuntimeState | string;
    }>('SELECT fuse_id, state_json FROM fuse_guards');

    for (const row of guardsRes.rows) {
      const parsed =
        typeof row.state_json === 'string'
          ? (JSON.parse(row.state_json) as FuseRuntimeState)
          : row.state_json;
      this.db.fuses[row.fuse_id] = parsed;
    }

    const tasksRes = await this.pool.query<{
      task_id: string;
      task_json: FuseTaskRecord | string;
    }>('SELECT task_id, task_json FROM fuse_tasks');

    for (const row of tasksRes.rows) {
      const parsed =
        typeof row.task_json === 'string'
          ? (JSON.parse(row.task_json) as FuseTaskRecord)
          : row.task_json;
      this.tasks.set(row.task_id, parsed);
      this.db.tasks[row.task_id] = parsed;
    }
  }

  protected override async persist(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      for (const state of Object.values(this.db.fuses)) {
        await client.query(
          `INSERT INTO fuse_guards (fuse_id, principal_account, status, state_json, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (fuse_id) DO UPDATE SET
             principal_account = EXCLUDED.principal_account,
             status = EXCLUDED.status,
             state_json = EXCLUDED.state_json,
             updated_at = NOW()`,
          [
            state.fuseId,
            state.signedPolicy.payload.principalAccount,
            state.status,
            JSON.stringify(state),
          ],
        );
      }

      for (const task of this.tasks.values()) {
        this.db.tasks[task.taskId] = task;
        await client.query(
          `INSERT INTO fuse_tasks (task_id, fuse_id, status, task_json, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (task_id) DO UPDATE SET
             fuse_id = EXCLUDED.fuse_id,
             status = EXCLUDED.status,
             task_json = EXCLUDED.task_json,
             updated_at = NOW()`,
          [task.taskId, task.fuseId, task.status, JSON.stringify(task)],
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    if (this.pool.end) {
      await this.pool.end();
    }
  }
}
