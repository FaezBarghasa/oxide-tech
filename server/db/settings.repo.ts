import { db } from './connection.ts';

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

export function getSystemSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function getSystemSettingBool(key: string, fallback: boolean): boolean {
  const raw = getSystemSetting(key, fallback ? 'true' : 'false').toLowerCase();
  return raw === 'true' || raw === '1';
}

export function getSystemSettingNum(key: string, fallback: number): number {
  const raw = Number(getSystemSetting(key, String(fallback)));
  return Number.isFinite(raw) ? raw : fallback;
}

export function getAllSystemSettings(): SystemSettingRow[] {
  return db
    .prepare(
      `SELECT key, value, value_type, category, label_fa, label_en, updated_by, updated_at
       FROM system_settings ORDER BY category ASC, key ASC`
    )
    .all() as unknown as SystemSettingRow[];
}
