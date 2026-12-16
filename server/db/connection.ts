import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..', '..');

export function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (!configured) {
    return path.join(WORKSPACE_ROOT, 'data', 'oxide.db');
  }
  const resolved = path.resolve(WORKSPACE_ROOT, configured);
  if (!resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Invalid SQLITE_DB_PATH outside workspace root');
  }
  return resolved;
}

export const DB_FILE = resolveDbPath();
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

export const db = new DatabaseSync(DB_FILE);

db.exec(
  'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA foreign_keys = OFF;'
);

export function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

let txDepth = 0;
let spCounter = 0;

/**
 * Executes a synchronous SQLite mutation atomically using BEGIN IMMEDIATE / SAVEPOINT.
 * Guarantees multi-table financial journals and warehouse stock movements either commit
 * completely or roll back cleanly on any error, including when nested inside legacy BEGIN blocks.
 */
export function runInTransaction<T>(fn: () => T): T {
  const spName = `sp_oxide_${++spCounter}`;
  let useSavepoint =
    txDepth > 0 || Boolean((db as unknown as { isTransaction?: boolean }).isTransaction);

  if (useSavepoint) {
    db.exec(`SAVEPOINT ${spName}`);
  } else {
    try {
      db.exec('BEGIN IMMEDIATE');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('within a transaction')) {
        useSavepoint = true;
        db.exec(`SAVEPOINT ${spName}`);
      } else {
        throw err;
      }
    }
  }

  txDepth += 1;
  try {
    const result = fn();
    db.exec(useSavepoint ? `RELEASE SAVEPOINT ${spName}` : 'COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec(useSavepoint ? `ROLLBACK TO SAVEPOINT ${spName}` : 'ROLLBACK');
      if (useSavepoint) db.exec(`RELEASE SAVEPOINT ${spName}`);
    } catch {
      // Ignore rollback cleanup errors if connection already reset
    }
    throw err;
  } finally {
    txDepth = Math.max(0, txDepth - 1);
  }
}
