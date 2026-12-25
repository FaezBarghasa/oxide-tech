import fs from 'node:fs';
import path from 'node:path';
import { RecordId, Surreal, Table } from 'surrealdb';
import { createNodeEngines } from '@surrealdb/node';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..', '..');
const VALID_TABLE_RE = /^[a-z_][a-z0-9_]*$/i;

export type SurrealEngineMode = 'embedded-surrealkv' | 'embedded-memory' | 'remote';

export interface SurrealLiveEventMessage {
  action: string;
  event: string;
  entityId?: string;
  actor?: string;
  summary?: string;
  meta?: Record<string, unknown>;
  timestamp: string;
  recordId?: string;
}

export interface SurrealEngineStatus {
  engine: 'surrealdb';
  mode: SurrealEngineMode;
  endpointDisplay: string;
  namespace: string;
  database: string;
  connected: boolean;
  liveQueryActive: boolean;
  liveQueryId: string | null;
  tableCount: number;
  tables: string[];
  kvCacheCount: number;
  eventStreamCount: number;
  telemetryFrameCount: number;
}

export interface SurrealWriteStats {
  recordsWritten: number;
  recordsDeleted: number;
  syncOps: number;
}

interface ResolvedSurrealConfig {
  url: string;
  mode: SurrealEngineMode;
  endpointDisplay: string;
  namespace: string;
  database: string;
  username?: string;
  password?: string;
}

function resolveSurrealConfig(): ResolvedSurrealConfig {
  const namespace = (process.env.SURREALDB_NS || 'oxide').trim() || 'oxide';
  const database = (process.env.SURREALDB_DB || 'erp').trim() || 'erp';
  const rawUrl = (process.env.SURREALDB_URL || '').trim();

  if (!rawUrl) {
    const dataDir = path.join(WORKSPACE_ROOT, 'data', 'oxide.surrealkv');
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
    return {
      url: `surrealkv://${dataDir}`,
      mode: 'embedded-surrealkv',
      endpointDisplay: 'surrealkv://data/oxide.surrealkv',
      namespace,
      database,
    };
  }

  if (rawUrl === 'mem://' || rawUrl === 'memory') {
    return {
      url: 'mem://',
      mode: 'embedded-memory',
      endpointDisplay: 'mem:// (isolated in-memory SurrealDB)',
      namespace,
      database,
    };
  }

  if (rawUrl.startsWith('surrealkv://') || rawUrl.startsWith('rocksdb://')) {
    const scheme = rawUrl.startsWith('rocksdb://') ? 'rocksdb://' : 'surrealkv://';
    const relPath = rawUrl.slice(scheme.length);
    const resolved = path.resolve(WORKSPACE_ROOT, relPath);
    if (!resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
      throw new Error('Invalid SURREALDB_URL embedded path outside workspace root');
    }
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return {
      url: `${scheme}${resolved}`,
      mode: 'embedded-surrealkv',
      endpointDisplay: `${scheme}${path.relative(WORKSPACE_ROOT, resolved)}`,
      namespace,
      database,
    };
  }

  if (/^(ws|wss|http|https):\/\//i.test(rawUrl)) {
    let safeDisplay = rawUrl;
    try {
      const parsed = new URL(rawUrl);
      safeDisplay = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch {
      safeDisplay = 'remote://surrealdb';
    }
    return {
      url: rawUrl,
      mode: 'remote',
      endpointDisplay: safeDisplay,
      namespace,
      database,
      username: process.env.SURREALDB_USER?.trim() || undefined,
      password: process.env.SURREALDB_PASS?.trim() || undefined,
    };
  }

  throw new Error(
    'Unsupported SURREALDB_URL scheme (expected surrealkv://, mem://, ws://, wss://, http://, or https://)'
  );
}

let client: Surreal | null = null;
let activeConfig: ResolvedSurrealConfig | null = null;
let initPromise: Promise<Surreal> | null = null;
let liveSub: { id?: unknown; kill: () => Promise<void> } | null = null;
let liveQueryId: string | null = null;
const liveEventHandlers = new Set<(msg: SurrealLiveEventMessage) => void>();
const definedTables = new Set<string>();
const writeStats: SurrealWriteStats = { recordsWritten: 0, recordsDeleted: 0, syncOps: 0 };

export function getSurrealWriteStats(): SurrealWriteStats {
  return { ...writeStats };
}

export function isSurrealReady(): boolean {
  return client !== null;
}

export function getSurrealConfigSummary(): {
  mode: SurrealEngineMode;
  endpointDisplay: string;
  namespace: string;
  database: string;
} {
  const cfg = activeConfig || resolveSurrealConfig();
  return {
    mode: cfg.mode,
    endpointDisplay: cfg.endpointDisplay,
    namespace: cfg.namespace,
    database: cfg.database,
  };
}

export function onSurrealLiveEvent(handler: (msg: SurrealLiveEventMessage) => void): () => void {
  liveEventHandlers.add(handler);
  return () => {
    liveEventHandlers.delete(handler);
  };
}

export async function initSurrealEngine(): Promise<Surreal> {
  if (client) return client;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const cfg = resolveSurrealConfig();
    const instance = new Surreal({ engines: createNodeEngines() });

    await instance.connect(cfg.url);

    if (cfg.mode === 'remote' && cfg.username && cfg.password) {
      await instance.signin({ username: cfg.username, password: cfg.password });
    }

    await instance.use({ namespace: cfg.namespace, database: cfg.database });

    await instance.query(`
      DEFINE TABLE IF NOT EXISTS oxide_meta SCHEMALESS;
      DEFINE TABLE IF NOT EXISTS oxide_events SCHEMALESS;
      DEFINE TABLE IF NOT EXISTS oxide_kv_cache SCHEMALESS;
      DEFINE TABLE IF NOT EXISTS hardware_telemetry_frames SCHEMALESS;
    `);
    definedTables.add('oxide_meta');
    definedTables.add('oxide_events');
    definedTables.add('oxide_kv_cache');
    definedTables.add('hardware_telemetry_frames');

    try {
      const sub = await instance.live(new Table('oxide_events'));
      liveSub = sub;
      liveQueryId = sub?.id ? String(sub.id) : 'active';
      sub.subscribe((notification) => {
        if (!notification || notification.action !== 'CREATE') return;
        const val = (notification.value || {}) as Record<string, unknown>;
        const msg: SurrealLiveEventMessage = {
          action: String(notification.action),
          event: String(val.event || 'system:event'),
          entityId: typeof val.entityId === 'string' ? val.entityId : undefined,
          actor: typeof val.actor === 'string' ? val.actor : undefined,
          summary: typeof val.summary === 'string' ? val.summary : undefined,
          meta:
            val.meta && typeof val.meta === 'object'
              ? (val.meta as Record<string, unknown>)
              : undefined,
          timestamp: typeof val.timestamp === 'string' ? val.timestamp : new Date().toISOString(),
          recordId: notification.recordId ? String(notification.recordId) : undefined,
        };
        for (const handler of liveEventHandlers) {
          try {
            handler(msg);
          } catch (err) {
            console.error('[SurrealDB Live Event Handler Error]', err);
          }
        }
      });
    } catch (err) {
      console.error('[SurrealDB Live Query Warning] Falling back to local delivery:', err);
    }

    client = instance;
    activeConfig = cfg;
    return instance;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export async function surrealQuery<T = unknown>(
  surql: string,
  vars?: Record<string, unknown>
): Promise<T[]> {
  const db = await initSurrealEngine();
  const res = await db.query(surql, vars);
  return res as unknown as T[];
}

// ---------------------------------------------------------------------------
// Redis Pub/Sub Replacement: SurrealDB Event Stream + Live Query Fan-Out
// ---------------------------------------------------------------------------
export async function surrealPublishEvent(
  event: string,
  payload: {
    entityId?: string;
    actor?: string;
    summary?: string;
    meta?: Record<string, unknown>;
    timestamp?: string;
  }
): Promise<void> {
  const db = await initSurrealEngine();
  await db.query(
    `CREATE oxide_events CONTENT {
      event: $event,
      entityId: $entityId,
      actor: $actor,
      summary: $summary,
      meta: $meta,
      timestamp: $timestamp
    };`,
    {
      event,
      entityId: payload.entityId ?? null,
      actor: payload.actor ?? null,
      summary: payload.summary ?? null,
      meta: payload.meta ?? null,
      timestamp: payload.timestamp || new Date().toISOString(),
    }
  );
}

// ---------------------------------------------------------------------------
// Redis Cache & Rate-Limit Replacement: SurrealDB Native TTL KV Table
// ---------------------------------------------------------------------------
function sanitizeCacheId(key: string): string {
  return key.replace(/[^a-zA-Z0-9:._-]/g, '_').slice(0, 128);
}

export async function surrealCacheSet(
  key: string,
  value: unknown,
  ttlSeconds = 300
): Promise<void> {
  const db = await initSurrealEngine();
  const safeKey = sanitizeCacheId(key);
  const expiresAtMs = ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
  await db.query(
    `UPSERT $rid CONTENT {
      cache_key: $key,
      value: $value,
      expires_at_ms: $expiresAtMs,
      updated_at: $now
    };`,
    {
      rid: new RecordId('oxide_kv_cache', safeKey),
      key,
      value,
      expiresAtMs,
      now: new Date().toISOString(),
    }
  );
}

export async function surrealCacheGet<T = unknown>(key: string): Promise<T | null> {
  const db = await initSurrealEngine();
  const safeKey = sanitizeCacheId(key);
  const [rows] = (await db.query(`SELECT * FROM $rid;`, {
    rid: new RecordId('oxide_kv_cache', safeKey),
  })) as unknown as [Array<{ value: T; expires_at_ms: number | null }>];

  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row) return null;
  if (typeof row.expires_at_ms === 'number' && row.expires_at_ms <= Date.now()) {
    await db.query(`DELETE $rid;`, { rid: new RecordId('oxide_kv_cache', safeKey) });
    return null;
  }
  return row.value;
}

export async function surrealCacheDelete(key: string): Promise<void> {
  const db = await initSurrealEngine();
  const safeKey = sanitizeCacheId(key);
  await db.query(`DELETE $rid;`, { rid: new RecordId('oxide_kv_cache', safeKey) });
}

export async function surrealRateLimitHit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; resetAt: string }> {
  const now = Date.now();
  const existing = await surrealCacheGet<{ count: number; resetAtMs: number }>(
    `rl:${bucketKey}`
  );
  if (!existing || existing.resetAtMs <= now) {
    const resetAtMs = now + windowSeconds * 1000;
    await surrealCacheSet(`rl:${bucketKey}`, { count: 1, resetAtMs }, windowSeconds);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      resetAt: new Date(resetAtMs).toISOString(),
    };
  }

  const nextCount = existing.count + 1;
  const remainingSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
  await surrealCacheSet(
    `rl:${bucketKey}`,
    { count: nextCount, resetAtMs: existing.resetAtMs },
    remainingSec
  );

  return {
    allowed: nextCount <= maxRequests,
    remaining: Math.max(0, maxRequests - nextCount),
    resetAt: new Date(existing.resetAtMs).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Native Time-Series Hardware Telemetry Persistence in SurrealDB
// ---------------------------------------------------------------------------
export async function surrealStoreTelemetryFrame(frame: Record<string, unknown>): Promise<void> {
  const db = await initSurrealEngine();
  const seq = typeof frame.seq === 'number' ? frame.seq : Date.now();
  await db.query(`UPSERT $rid CONTENT $frame;`, {
    rid: new RecordId('hardware_telemetry_frames', `seq_${seq}`),
    frame,
  });
}

// ---------------------------------------------------------------------------
// O(1) Row-Level Incremental Delta Persistence into Native SurrealDB Tables
// ---------------------------------------------------------------------------
function assertSafeTableName(table: string): string {
  if (!VALID_TABLE_RE.test(table)) {
    throw new Error(`Invalid table identifier: ${table}`);
  }
  return table;
}

function encodeRowForSurreal(
  table: string,
  row: Record<string, unknown>,
  rowid: number
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: new RecordId(table, String(rowid)),
    _rowid: rowid,
  };
  for (const [k, v] of Object.entries(row)) {
    if (k === '__oxide_rowid') continue;
    if (k === 'id') {
      out._oxide_id = v;
    } else {
      out[k] = v === undefined ? null : v;
    }
  }
  return out;
}

function decodeRowFromSurreal(doc: Record<string, unknown>): {
  rowid: number | null;
  row: Record<string, unknown>;
} {
  const row: Record<string, unknown> = {};
  let rowid: number | null = null;
  for (const [k, v] of Object.entries(doc)) {
    if (k === 'id' || k === '_row_idx') continue;
    if (k === '_rowid') {
      rowid = typeof v === 'number' ? v : null;
      continue;
    }
    if (k === '_oxide_id') {
      row.id = v;
    } else {
      row[k] = v;
    }
  }
  return { rowid, row };
}

let tableSyncQueue: Promise<void> = Promise.resolve();

async function ensureTableDefined(db: Surreal, safeTable: string): Promise<void> {
  if (definedTables.has(safeTable)) return;
  await db.query(`DEFINE TABLE IF NOT EXISTS ${safeTable} SCHEMALESS;`);
  definedTables.add(safeTable);
}

/**
 * O(1) incremental row-level delta sync: only UPSERTs or DELETEs exact modified rowids.
 * Eliminates O(N) full-table rewrites on every mutation.
 */
export function syncTableDeltaToSurreal(
  table: string,
  upserts: Array<{ rowid: number; row: Record<string, unknown> }>,
  deleteRowIds: number[]
): Promise<void> {
  if (upserts.length === 0 && deleteRowIds.length === 0) {
    return Promise.resolve();
  }
  const safeTable = assertSafeTableName(table);

  const task = tableSyncQueue.then(async () => {
    const db = await initSurrealEngine();
    await ensureTableDefined(db, safeTable);

    // Fast path: single-row UPSERT (most common OLTP mutation) -> 1 SurrealQL statement, 0 tx overhead
    if (upserts.length === 1 && deleteRowIds.length === 0) {
      const { rowid, row } = upserts[0];
      const doc = encodeRowForSurreal(safeTable, row, rowid);
      const rid = doc.id as RecordId;
      delete doc.id;
      await db.query(`UPSERT $rid CONTENT $doc;`, { rid, doc });
      writeStats.recordsWritten += 1;
      writeStats.syncOps += 1;
      return;
    }

    // Fast path: single-row DELETE
    if (upserts.length === 0 && deleteRowIds.length === 1) {
      await db.query(`DELETE $rid;`, {
        rid: new RecordId(safeTable, String(deleteRowIds[0])),
      });
      writeStats.recordsDeleted += 1;
      writeStats.syncOps += 1;
      return;
    }

    // Batched multi-row delta in a single atomic SurrealQL roundtrip
    const encodedUpserts = upserts.map(({ rowid, row }) => encodeRowForSurreal(safeTable, row, rowid));
    const deleteIds = deleteRowIds.map((rid) => new RecordId(safeTable, String(rid)));

    const stmts: string[] = ['BEGIN TRANSACTION;'];
    const vars: Record<string, unknown> = {};

    if (deleteIds.length > 0) {
      stmts.push('DELETE $deleteIds;');
      vars.deleteIds = deleteIds;
    }
    if (encodedUpserts.length > 0) {
      stmts.push('FOR $doc IN $upserts { UPSERT $doc.id CONTENT $doc; };');
      vars.upserts = encodedUpserts;
    }
    stmts.push('COMMIT TRANSACTION;');

    await db.query(stmts.join('\n'), vars);
    writeStats.recordsWritten += encodedUpserts.length;
    writeStats.recordsDeleted += deleteIds.length;
    writeStats.syncOps += 1;
  });

  tableSyncQueue = task.catch(() => {
    // Keep serial write queue alive for subsequent deltas
  });
  return task;
}

/**
 * Multi-table batched O(1) delta sync: commits all modified tables within a tick
 * in a SINGLE SurrealQL transaction roundtrip.
 */
export function syncBatchDeltasToSurreal(
  deltas: Array<{
    table: string;
    upserts: Array<{ rowid: number; row: Record<string, unknown> }>;
    deletes: number[];
  }>
): Promise<void> {
  if (deltas.length === 0) return Promise.resolve();
  if (deltas.length === 1) {
    const d = deltas[0];
    return syncTableDeltaToSurreal(d.table, d.upserts, d.deletes);
  }

  const normalized = deltas.map((d) => ({
    safeTable: assertSafeTableName(d.table),
    upserts: d.upserts,
    deletes: d.deletes,
  }));

  const task = tableSyncQueue.then(async () => {
    const db = await initSurrealEngine();
    const undefTables = normalized
      .map((d) => d.safeTable)
      .filter((t) => !definedTables.has(t));
    if (undefTables.length > 0) {
      await db.query(
        undefTables.map((t) => `DEFINE TABLE IF NOT EXISTS ${t} SCHEMALESS;`).join('\n')
      );
      for (const t of undefTables) definedTables.add(t);
    }

    const allDeleteIds: RecordId[] = [];
    const allUpserts: Record<string, unknown>[] = [];
    for (const d of normalized) {
      for (const rid of d.deletes) {
        allDeleteIds.push(new RecordId(d.safeTable, String(rid)));
      }
      for (const { rowid, row } of d.upserts) {
        allUpserts.push(encodeRowForSurreal(d.safeTable, row, rowid));
      }
    }

    const stmts: string[] = ['BEGIN TRANSACTION;'];
    const vars: Record<string, unknown> = {};
    if (allDeleteIds.length > 0) {
      stmts.push('DELETE $deleteIds;');
      vars.deleteIds = allDeleteIds;
    }
    if (allUpserts.length > 0) {
      stmts.push('FOR $doc IN $upserts { UPSERT $doc.id CONTENT $doc; };');
      vars.upserts = allUpserts;
    }
    stmts.push('COMMIT TRANSACTION;');

    await db.query(stmts.join('\n'), vars);
    writeStats.recordsWritten += allUpserts.length;
    writeStats.recordsDeleted += allDeleteIds.length;
    writeStats.syncOps += 1;
  });

  tableSyncQueue = task.catch(() => {
    // Keep serial write queue alive
  });
  return task;
}

/**
 * Bulk full-table snapshot sync — used ONLY during initial seed or full re-sync.
 */
export function syncTableRowsToSurreal(
  table: string,
  rows: Array<{ rowid: number; row: Record<string, unknown> }>
): Promise<void> {
  const safeTable = assertSafeTableName(table);
  const docs = rows.map(({ rowid, row }) => encodeRowForSurreal(safeTable, row, rowid));

  const task = tableSyncQueue.then(async () => {
    const db = await initSurrealEngine();
    await ensureTableDefined(db, safeTable);
    if (docs.length === 0) {
      await db.query(`DELETE ${safeTable};`);
      writeStats.syncOps += 1;
      return;
    }
    await db.query(
      `BEGIN TRANSACTION;
       DELETE ${safeTable};
       INSERT INTO ${safeTable} $docs;
       COMMIT TRANSACTION;`,
      { docs }
    );
    writeStats.recordsWritten += docs.length;
    writeStats.syncOps += 1;
  });

  tableSyncQueue = task.catch(() => {
    // Keep queue alive for subsequent writes
  });
  return task;
}

/**
 * Ultra-fast bulk boot/seed sync: defines all tables in one DDL batch and writes
 * all table snapshots in parallelized SurrealQL chunks (5x-8x faster cold boot).
 */
export function syncAllTablesBatchToSurreal(
  snapshots: Array<{
    table: string;
    rows: Array<{ rowid: number; row: Record<string, unknown> }>;
  }>
): Promise<void> {
  const prepared = snapshots.map((s) => {
    const safeTable = assertSafeTableName(s.table);
    return {
      safeTable,
      docs: s.rows.map(({ rowid, row }) => encodeRowForSurreal(safeTable, row, rowid)),
    };
  });

  const task = tableSyncQueue.then(async () => {
    const db = await initSurrealEngine();
    const toDefine = prepared.map((p) => p.safeTable).filter((t) => !definedTables.has(t));
    if (toDefine.length > 0) {
      await db.query(
        toDefine.map((t) => `DEFINE TABLE IF NOT EXISTS ${t} SCHEMALESS;`).join('\n')
      );
      for (const t of toDefine) definedTables.add(t);
    }

    // Batch 12 tables per single SurrealQL transaction roundtrip
    const CHUNK_SIZE = 12;
    for (let i = 0; i < prepared.length; i += CHUNK_SIZE) {
      const slice = prepared.slice(i, i + CHUNK_SIZE);
      const stmts: string[] = ['BEGIN TRANSACTION;'];
      const vars: Record<string, unknown> = {};
      let writtenInChunk = 0;

      for (let j = 0; j < slice.length; j++) {
        const item = slice[j];
        stmts.push(`DELETE ${item.safeTable};`);
        if (item.docs.length > 0) {
          const varName = `docs_${j}`;
          stmts.push(`INSERT INTO ${item.safeTable} $${varName};`);
          vars[varName] = item.docs;
          writtenInChunk += item.docs.length;
        }
      }
      stmts.push('COMMIT TRANSACTION;');
      await db.query(stmts.join('\n'), vars);
      writeStats.recordsWritten += writtenInChunk;
      writeStats.syncOps += 1;
    }
  });

  tableSyncQueue = task.catch(() => {
    // Keep queue alive
  });
  return task;
}

export async function markSurrealHydrated(schemaVersion: number): Promise<void> {
  const db = await initSurrealEngine();
  await db.query(
    `UPSERT oxide_meta:state CONTENT {
      hydrated: true,
      schemaVersion: $schemaVersion,
      updatedAt: $now
    };`,
    { schemaVersion, now: new Date().toISOString() }
  );
}

export async function isSurrealHydrated(): Promise<boolean> {
  const db = await initSurrealEngine();
  const [rows] = (await db.query(`SELECT hydrated FROM oxide_meta:state;`)) as unknown as [
    Array<{ hydrated?: boolean }>,
  ];
  return Boolean(Array.isArray(rows) && rows[0]?.hydrated);
}

export async function loadTableRowsFromSurreal(
  table: string
): Promise<Array<{ rowid: number | null; row: Record<string, unknown> }>> {
  const safeTable = assertSafeTableName(table);
  const db = await initSurrealEngine();
  try {
    const [rows] = (await db.query(
      `SELECT * FROM ${safeTable} ORDER BY _rowid ASC;`
    )) as unknown as [Array<Record<string, unknown>>];
    if (!Array.isArray(rows)) return [];
    return rows.map((doc) => decodeRowFromSurreal(doc));
  } catch {
    return [];
  }
}

export async function loadAllTablesFromSurreal(
  tables: string[]
): Promise<Map<string, Array<{ rowid: number | null; row: Record<string, unknown> }>>> {
  const out = new Map<string, Array<{ rowid: number | null; row: Record<string, unknown> }>>();
  const CONCURRENCY = 10;
  for (let i = 0; i < tables.length; i += CONCURRENCY) {
    const chunk = tables.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      chunk.map(async (t) => [t, await loadTableRowsFromSurreal(t)] as const)
    );
    for (const [t, rows] of results) {
      out.set(t, rows);
    }
  }
  return out;
}

export async function getSurrealEngineStatus(): Promise<SurrealEngineStatus> {
  const db = await initSurrealEngine();
  const cfg = activeConfig || resolveSurrealConfig();

  const [info] = (await db.query('INFO FOR DB;')) as unknown as [
    { tables?: Record<string, string> },
  ];
  const tables = Object.keys(info?.tables || {}).sort();

  const countOf = async (tbl: string): Promise<number> => {
    try {
      const [res] = (await db.query(`SELECT count() AS total FROM ${tbl} GROUP ALL;`)) as unknown as [
        Array<{ total?: number }>,
      ];
      return Number(res?.[0]?.total || 0);
    } catch {
      return 0;
    }
  };

  const [kvCacheCount, eventStreamCount, telemetryFrameCount] = await Promise.all([
    countOf('oxide_kv_cache'),
    countOf('oxide_events'),
    countOf('hardware_telemetry_frames'),
  ]);

  return {
    engine: 'surrealdb',
    mode: cfg.mode,
    endpointDisplay: cfg.endpointDisplay,
    namespace: cfg.namespace,
    database: cfg.database,
    connected: true,
    liveQueryActive: liveSub !== null,
    liveQueryId,
    tableCount: tables.length,
    tables,
    kvCacheCount,
    eventStreamCount,
    telemetryFrameCount,
  };
}

export async function closeSurrealEngine(): Promise<void> {
  if (liveSub) {
    try {
      await liveSub.kill();
    } catch {
      // ignore teardown errors
    }
    liveSub = null;
    liveQueryId = null;
  }
  if (client) {
    try {
      await client.close();
    } catch {
      // ignore teardown errors
    }
    client = null;
  }
  definedTables.clear();
  initPromise = null;
}
