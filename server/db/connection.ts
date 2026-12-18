import os from 'node:os';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import {
  closeSurrealEngine,
  getSurrealConfigSummary,
  initSurrealEngine,
  isSurrealHydrated,
  loadAllTablesFromSurreal,
  markSurrealHydrated,
  syncAllTablesBatchToSurreal,
  syncBatchDeltasToSurreal,
} from './surreal.ts';

const LOW_MEM_MODE =
  process.env.OXIDE_LOW_MEM === '1' ||
  (process.env.OXIDE_LOW_MEM !== '0' && os.totalmem() <= 1.5 * 1024 * 1024 * 1024);

/**
 * Oxide-OS Unified Storage Engine — Backed by SurrealDB (SurrealKV / Remote Cluster)
 *
 * Performance Architecture:
 * 1. O(1) Row-Level Incremental Delta Sync via TEMP SQLite triggers on `rowid` — only exact
 *    modified/deleted rowids are batched in a SINGLE SurrealQL transaction per tick.
 * 2. Monotonic `dbGeneration` counter bumped in O(1) on every committed write — powers
 *    zero-staleness L1 auth, settings, and pre-compressed HTTP response caches.
 * 3. Zero-regex Bounded Prepared-Statement Cache with pre-wrapped mutators (auto-scaled for 1 GB RAM).
 * 4. Composite secondary indexes across every hot Auth, ERP, MES, SLA, and GL filter path.
 */
const rawEngine = new DatabaseSync(':memory:');
rawEngine.exec(
  `PRAGMA foreign_keys = OFF; PRAGMA temp_store = MEMORY; PRAGMA cache_size = ${LOW_MEM_MODE ? -8000 : -64000}; PRAGMA locking_mode = EXCLUSIVE;`
);

// Temp change-log table participating in the exact same SQLite transaction (automatic rollback!)
rawEngine.exec(`
  CREATE TEMP TABLE IF NOT EXISTS _oxide_dirty_rows (
    table_name TEXT NOT NULL,
    row_id INTEGER NOT NULL,
    PRIMARY KEY (table_name, row_id)
  ) WITHOUT ROWID;
`);

const MAX_STMT_CACHE = LOW_MEM_MODE ? 256 : 1024;
const MUTATION_PREFIX_RE = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i;
const DDL_PREFIX_RE = /\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX)\b/i;

interface CachedStmtEntry {
  raw: StatementSync;
  exposed: StatementSync;
  isMutation: boolean;
}

const stmtCache = new Map<string, CachedStmtEntry>();
const trackedTables = new Set<string>();

let dbGeneration = 1;
let txDepth = 0;
let spCounter = 0;
let manualTxActive = false;
let suppressSync = false;
let triggersInstalled = false;
let microtaskScheduled = false;
let flushPromise: Promise<void> = Promise.resolve();

export function getDbGeneration(): number {
  return dbGeneration;
}

export function bumpDbGeneration(): number {
  dbGeneration += 1;
  return dbGeneration;
}

function createWrappedMutator(stmt: StatementSync): StatementSync {
  const wrappedRun = (...args: Parameters<typeof stmt.run>) => {
    const res = stmt.run(...args);
    dbGeneration += 1;
    scheduleDeltaDrain();
    return res;
  };
  return new Proxy(stmt, {
    get(stmtTarget, stmtProp) {
      if (stmtProp === 'run') {
        return wrappedRun;
      }
      const val = Reflect.get(stmtTarget, stmtProp, stmtTarget);
      return typeof val === 'function' ? val.bind(stmtTarget) : val;
    },
  });
}

function getCachedStatementEntry(sql: string): CachedStmtEntry {
  const hit = stmtCache.get(sql);
  if (hit) return hit;
  if (stmtCache.size >= MAX_STMT_CACHE) {
    const oldestKey = stmtCache.keys().next().value;
    if (oldestKey !== undefined) stmtCache.delete(oldestKey);
  }
  const raw = rawEngine.prepare(sql);
  const isMutation = MUTATION_PREFIX_RE.test(sql);
  const entry: CachedStmtEntry = {
    raw,
    exposed: isMutation ? createWrappedMutator(raw) : raw,
    isMutation,
  };
  stmtCache.set(sql, entry);
  return entry;
}

function getCachedStatement(sql: string): StatementSync {
  return getCachedStatementEntry(sql).raw;
}

function invalidateStatementCache() {
  stmtCache.clear();
}

function listRelationalTables(): string[] {
  const rows = rawEngine
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all() as unknown as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

function readTableSnapshotWithRowIds(
  table: string
): Array<{ rowid: number; row: Record<string, unknown> }> {
  try {
    const safe = table.replace(/"/g, '');
    const rows = rawEngine
      .prepare(`SELECT rowid AS __oxide_rowid, * FROM "${safe}"`)
      .all() as unknown as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const rowid = Number(r.__oxide_rowid);
      const copy: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r)) {
        if (k !== '__oxide_rowid') copy[k] = v;
      }
      return { rowid, row: copy };
    });
  } catch {
    return [];
  }
}

function installDirtyRowTriggers() {
  const tables = listRelationalTables();
  for (const table of tables) {
    if (trackedTables.has(table)) continue;
    const safe = table.replace(/"/g, '');
    rawEngine.exec(`
      CREATE TEMP TRIGGER IF NOT EXISTS "_ox_ins_${safe}" AFTER INSERT ON main."${safe}"
      BEGIN
        INSERT OR IGNORE INTO temp._oxide_dirty_rows(table_name, row_id) VALUES ('${safe}', NEW.rowid);
      END;
      CREATE TEMP TRIGGER IF NOT EXISTS "_ox_upd_${safe}" AFTER UPDATE ON main."${safe}"
      BEGIN
        INSERT OR IGNORE INTO temp._oxide_dirty_rows(table_name, row_id) VALUES ('${safe}', NEW.rowid);
      END;
      CREATE TEMP TRIGGER IF NOT EXISTS "_ox_del_${safe}" AFTER DELETE ON main."${safe}"
      BEGIN
        INSERT OR IGNORE INTO temp._oxide_dirty_rows(table_name, row_id) VALUES ('${safe}', OLD.rowid);
      END;
    `);
    trackedTables.add(table);
  }
  triggersInstalled = true;
}

function ensurePerformanceIndexes() {
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_audit_logs_severity_ts ON audit_logs(severity, timestamp DESC)',
    'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_prod_orders_sla ON production_orders(sla_state, deposit_paid, balance_paid)',
    'CREATE INDEX IF NOT EXISTS idx_prod_orders_client_ts ON production_orders(client_user_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_todos_user_status ON todos(user_id, status, due_date)',
    'CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_code, journal_entry_id)',
    'CREATE INDEX IF NOT EXISTS idx_journal_entries_type_ref ON journal_entries(voucher_type, reference_no)',
    'CREATE INDEX IF NOT EXISTS idx_stock_ledger_item ON stock_ledger(item_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_bom_items_part ON bom_items(matched_part_code, revision_id)',
    'CREATE INDEX IF NOT EXISTS idx_comms_ref ON comms_notifications(ref_entity_id, event_type)',
    'CREATE INDEX IF NOT EXISTS idx_iot_device_ts ON iot_telemetry(device_uid, recorded_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status)',
    'CREATE INDEX IF NOT EXISTS idx_time_entries_user_open ON time_entries(user_id, ended_at, started_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_shipments_order_ts ON shipments(order_id, dispatched_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_supplier_rfqs_token ON supplier_rfqs(magic_token)',
    'CREATE INDEX IF NOT EXISTS idx_webauthn_creds_user ON webauthn_credentials(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_cms_status_ts ON cms_entries(status, updated_at DESC)',
  ];
  for (const ddl of indexes) {
    try {
      rawEngine.exec(ddl);
    } catch {
      // Ignore if table not yet created in an early bootstrap phase
    }
  }
}

const selectDirtyStmt = rawEngine.prepare('SELECT table_name, row_id FROM temp._oxide_dirty_rows');
const clearDirtyStmt = rawEngine.prepare('DELETE FROM temp._oxide_dirty_rows');

function drainDirtyDeltasNow(): void {
  if (suppressSync || !triggersInstalled || txDepth > 0 || manualTxActive) return;

  const dirty = selectDirtyStmt.all() as unknown as Array<{ table_name: string; row_id: number }>;
  if (dirty.length === 0) return;
  clearDirtyStmt.run();

  // Group modified rowids by table — O(changed rows), never O(table size)
  const byTable = new Map<string, number[]>();
  for (const d of dirty) {
    let list = byTable.get(d.table_name);
    if (!list) {
      list = [];
      byTable.set(d.table_name, list);
    }
    list.push(d.row_id);
  }

  const deltas: Array<{
    table: string;
    upserts: Array<{ rowid: number; row: Record<string, unknown> }>;
    deletes: number[];
  }> = [];

  for (const [table, rowIds] of byTable.entries()) {
    const safe = table.replace(/"/g, '');
    const foundRowIds = new Set<number>();
    const upserts: Array<{ rowid: number; row: Record<string, unknown> }> = [];

    // Chunk IN (...) clauses to stay well below SQLite's bind parameter limit
    for (let i = 0; i < rowIds.length; i += 250) {
      const chunk = rowIds.slice(i, i + 250);
      const placeholders = chunk.map(() => '?').join(',');
      const stmt =
        chunk.length === 1
          ? getCachedStatement(`SELECT rowid AS __oxide_rowid, * FROM "${safe}" WHERE rowid = ?`)
          : rawEngine.prepare(
              `SELECT rowid AS __oxide_rowid, * FROM "${safe}" WHERE rowid IN (${placeholders})`
            );
      const rows = stmt.all(...chunk) as unknown as Array<Record<string, unknown>>;
      for (const r of rows) {
        const rid = Number(r.__oxide_rowid);
        foundRowIds.add(rid);
        const copy: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(r)) {
          if (k !== '__oxide_rowid') copy[k] = v;
        }
        upserts.push({ rowid: rid, row: copy });
      }
    }

    const deletes: number[] = [];
    for (const rid of rowIds) {
      if (!foundRowIds.has(rid)) deletes.push(rid);
    }

    if (upserts.length > 0 || deletes.length > 0) {
      deltas.push({ table, upserts, deletes });
    }
  }

  if (deltas.length === 0) return;

  flushPromise = flushPromise
    .then(async () => {
      await syncBatchDeltasToSurreal(deltas);
    })
    .catch((err) => {
      console.error('[SurrealDB O(1) Delta Sync Error]', err);
    });
}

function scheduleDeltaDrain() {
  if (suppressSync || !triggersInstalled || txDepth > 0 || manualTxActive) return;
  if (microtaskScheduled) return;
  microtaskScheduled = true;
  queueMicrotask(() => {
    microtaskScheduled = false;
    drainDirtyDeltasNow();
  });
}

export const db: DatabaseSync = new Proxy(rawEngine, {
  get(target, prop, receiver) {
    if (prop === 'prepare') {
      return (sql: string) => getCachedStatementEntry(sql).exposed;
    }

    if (prop === 'exec') {
      return (sql: string) => {
        const upper = sql.trim().toUpperCase();
        if (upper.startsWith('BEGIN')) {
          manualTxActive = true;
          return target.exec(sql);
        }
        if (upper === 'COMMIT' || upper.startsWith('COMMIT;')) {
          const res = target.exec(sql);
          manualTxActive = false;
          dbGeneration += 1;
          if (txDepth === 0) scheduleDeltaDrain();
          return res;
        }
        if (upper === 'ROLLBACK' || upper.startsWith('ROLLBACK;')) {
          const res = target.exec(sql);
          manualTxActive = false;
          return res;
        }
        const res = target.exec(sql);
        if (DDL_PREFIX_RE.test(sql)) {
          invalidateStatementCache();
          dbGeneration += 1;
          if (triggersInstalled) installDirtyRowTriggers();
        } else if (MUTATION_PREFIX_RE.test(sql)) {
          dbGeneration += 1;
          scheduleDeltaDrain();
        }
        return res;
      };
    }

    const val = Reflect.get(target, prop, receiver);
    return typeof val === 'function' ? val.bind(target) : val;
  },
});

export const DB_FILE = getSurrealConfigSummary().endpointDisplay;

export function resolveDbPath(): string {
  return getSurrealConfigSummary().endpointDisplay;
}

export function ensureColumn(table: string, column: string, definition: string) {
  const cols = rawEngine.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{
    name: string;
  }>;
  if (!cols.some((c) => c.name === column)) {
    rawEngine.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    invalidateStatementCache();
  }
}

/**
 * Executes a synchronous multi-table mutation atomically using BEGIN IMMEDIATE / SAVEPOINT.
 * Because `_oxide_dirty_rows` is transactional, rolled-back changes vanish automatically and
 * committed row deltas flush to SurrealDB in O(changed rows).
 */
export function runInTransaction<T>(fn: () => T): T {
  const spName = `sp_oxide_${++spCounter}`;
  let useSavepoint =
    txDepth > 0 ||
    manualTxActive ||
    Boolean((rawEngine as unknown as { isTransaction?: boolean }).isTransaction);

  if (useSavepoint) {
    rawEngine.exec(`SAVEPOINT ${spName}`);
  } else {
    try {
      rawEngine.exec('BEGIN IMMEDIATE');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('within a transaction')) {
        useSavepoint = true;
        rawEngine.exec(`SAVEPOINT ${spName}`);
      } else {
        throw err;
      }
    }
  }

  txDepth += 1;
  try {
    const result = fn();
    rawEngine.exec(useSavepoint ? `RELEASE SAVEPOINT ${spName}` : 'COMMIT');
    txDepth = Math.max(0, txDepth - 1);

    if (!useSavepoint && txDepth === 0 && !manualTxActive) {
      scheduleDeltaDrain();
    }
    return result;
  } catch (err) {
    try {
      rawEngine.exec(useSavepoint ? `ROLLBACK TO SAVEPOINT ${spName}` : 'ROLLBACK');
      if (useSavepoint) rawEngine.exec(`RELEASE SAVEPOINT ${spName}`);
    } catch {
      // Ignore rollback cleanup errors if connection already reset
    }
    txDepth = Math.max(0, txDepth - 1);
    throw err;
  }
}

export async function flushSurrealSync(): Promise<void> {
  // Synchronously drain any pending microtask-coalesced dirty rowids before awaiting SurrealDB
  drainDirtyDeltasNow();
  await flushPromise;
}

export async function syncAllTablesToSurreal(): Promise<number> {
  await initSurrealEngine();
  ensurePerformanceIndexes();
  clearDirtyStmt.run();
  const tables = listRelationalTables();
  const snapshots = tables.map((table) => ({
    table,
    rows: readTableSnapshotWithRowIds(table),
  }));
  await syncAllTablesBatchToSurreal(snapshots);
  installDirtyRowTriggers();
  const versionRow = rawEngine.prepare('PRAGMA user_version').get() as { user_version: number };
  await markSurrealHydrated(versionRow?.user_version || 8);
  dbGeneration += 1;
  return tables.length;
}

/**
 * Connects SurrealDB (`surrealkv://` or remote `SURREALDB_URL`), installs hot indexes & O(1)
 * dirty-row triggers, and hydrates or seeds durable tables in parallelized batches.
 */
export async function initSurrealPersistence(): Promise<{
  hydratedFromSurreal: boolean;
  tableCount: number;
}> {
  await initSurrealEngine();
  ensurePerformanceIndexes();
  const alreadyHydrated = await isSurrealHydrated();
  const tables = listRelationalTables();

  if (alreadyHydrated) {
    suppressSync = true;
    rawEngine.exec('PRAGMA foreign_keys = OFF;');
    try {
      const loadedMap = await loadAllTablesFromSurreal(tables);
      rawEngine.exec('BEGIN IMMEDIATE;');
      try {
        for (const table of tables) {
          const docs = loadedMap.get(table) || [];
          const colInfo = rawEngine.prepare(`PRAGMA table_info("${table}")`).all() as unknown as Array<{
            name: string;
          }>;
          const validCols = new Set(colInfo.map((c) => c.name));

          rawEngine.exec(`DELETE FROM "${table}";`);
          if (docs.length === 0) continue;

          // Reuse compiled INSERT statement per unique column signature inside the table
          const insertStmtCache = new Map<string, StatementSync>();
          for (const { rowid, row } of docs) {
            const cols = Object.keys(row).filter((k) => validCols.has(k));
            if (cols.length === 0) continue;

            const includeRowid = typeof rowid === 'number' && !validCols.has('rowid');
            const sig = `${includeRowid ? '1:' : '0:'}${cols.join(',')}`;
            let stmt = insertStmtCache.get(sig);
            if (!stmt) {
              const allCols = includeRowid ? ['rowid', ...cols] : cols;
              const placeholders = allCols.map(() => '?').join(', ');
              const quotedCols = allCols.map((c) => (c === 'rowid' ? 'rowid' : `"${c}"`)).join(', ');
              stmt = rawEngine.prepare(
                `INSERT OR REPLACE INTO "${table}" (${quotedCols}) VALUES (${placeholders})`
              );
              insertStmtCache.set(sig, stmt);
            }
            const values = cols.map((c) => {
              const v = row[c];
              if (v === undefined) return null;
              if (v !== null && typeof v === 'object') return JSON.stringify(v);
              return v as string | number | null;
            });
            if (includeRowid) values.unshift(rowid);
            stmt.run(...values);
          }
        }
        rawEngine.exec('COMMIT;');
      } catch (err) {
        try {
          rawEngine.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }
    } finally {
      clearDirtyStmt.run();
      rawEngine.exec('PRAGMA foreign_keys = ON;');
      suppressSync = false;
    }
    installDirtyRowTriggers();
    dbGeneration += 1;
    return { hydratedFromSurreal: true, tableCount: tables.length };
  }

  const synced = await syncAllTablesToSurreal();
  return { hydratedFromSurreal: false, tableCount: synced };
}

export async function shutdownDatabase(): Promise<void> {
  await flushSurrealSync();
  await closeSurrealEngine();
}
