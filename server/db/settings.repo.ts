import { db, getDbGeneration } from './connection.ts';

export interface SystemSettingRow {
  key: string;
  value: string;
  value_type: 'boolean' | 'number' | 'string';
  category: 'AUTH' | 'MANUFACTURING' | 'SALES' | 'PRICING';
  label_fa: string;
  label_en: string;
  updated_by: string | null;
  updated_at: string;
}

// Generation-versioned O(1) L1 cache — instantaneously invalidated on any DB mutation
let cachedGen = -1;
let rawValueMap = new Map<string, string>();
let numValueMap = new Map<string, number>();
let boolValueMap = new Map<string, boolean>();
let allRowsCache: SystemSettingRow[] | null = null;

function ensureSettingsCacheFresh(): void {
  const gen = getDbGeneration();
  if (cachedGen === gen) return;

  const rows = db
    .prepare(
      `SELECT key, value, value_type, category, label_fa, label_en, updated_by, updated_at
       FROM system_settings ORDER BY category ASC, key ASC`
    )
    .all() as unknown as SystemSettingRow[];

  const nextRaw = new Map<string, string>();
  const nextNum = new Map<string, number>();
  const nextBool = new Map<string, boolean>();

  for (const r of rows) {
    nextRaw.set(r.key, r.value);
    const parsedNum = Number(r.value);
    if (Number.isFinite(parsedNum)) {
      nextNum.set(r.key, parsedNum);
    }
    const low = r.value.toLowerCase();
    nextBool.set(r.key, low === 'true' || low === '1');
  }

  rawValueMap = nextRaw;
  numValueMap = nextNum;
  boolValueMap = nextBool;
  allRowsCache = rows;
  cachedGen = gen;
}

export function getSystemSetting(key: string, fallback: string): string {
  ensureSettingsCacheFresh();
  const val = rawValueMap.get(key);
  return val !== undefined ? val : fallback;
}

export function getSystemSettingBool(key: string, fallback: boolean): boolean {
  ensureSettingsCacheFresh();
  const val = boolValueMap.get(key);
  return val !== undefined ? val : fallback;
}

export function getSystemSettingNum(key: string, fallback: number): number {
  ensureSettingsCacheFresh();
  const val = numValueMap.get(key);
  return val !== undefined ? val : fallback;
}

export function getAllSystemSettings(): SystemSettingRow[] {
  ensureSettingsCacheFresh();
  return allRowsCache ? allRowsCache.slice() : [];
}
