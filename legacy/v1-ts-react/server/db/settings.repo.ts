import { db, getDbGeneration } from './connection.ts';

export type SystemSettingValueType = 'boolean' | 'number' | 'string' | 'url' | 'secret';
export type SystemSettingCategory =
  | 'AUTH'
  | 'MANUFACTURING'
  | 'SALES'
  | 'PRICING'
  | 'INTEGRATIONS'
  | 'BACKUPS';

export interface SystemSettingRow {
  key: string;
  value: string;
  value_type: SystemSettingValueType;
  category: SystemSettingCategory;
  label_fa: string;
  label_en: string;
  updated_by: string | null;
  updated_at: string;
}

export interface RuntimeIntegrationConfig {
  smsProviderUrl: string;
  smsApiKey: string;
  smsSender: string;
  baleWebhookUrl: string;
  telegramBotToken: string;
  telegramChatId: string;
  whatsappWebhookUrl: string;
  backupEncryptionPassphrase: string;
  backupRemoteTarget: string;
  sources: Record<string, 'db' | 'env' | 'unset'>;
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

/**
 * Resolves optional messaging & backup settings cleanly:
 * Admin Dashboard (DB) value takes precedence when non-empty; falls back to server process.env.
 */
export function getRuntimeIntegrationConfig(): RuntimeIntegrationConfig {
  ensureSettingsCacheFresh();
  const sources: Record<string, 'db' | 'env' | 'unset'> = {};

  const resolve = (dbKey: string, envKey: string, defaultVal = ''): string => {
    const dbVal = (rawValueMap.get(dbKey) || '').trim();
    if (dbVal) {
      sources[dbKey] = 'db';
      return dbVal;
    }
    const envVal = (process.env[envKey] || '').trim();
    if (envVal) {
      sources[dbKey] = 'env';
      return envVal;
    }
    sources[dbKey] = 'unset';
    return defaultVal;
  };

  return {
    smsProviderUrl: resolve('sms_provider_url', 'SMS_PROVIDER_URL'),
    smsApiKey: resolve('sms_api_key', 'SMS_API_KEY'),
    smsSender: resolve('sms_sender', 'SMS_SENDER', 'OxideTech'),
    baleWebhookUrl: resolve('bale_webhook_url', 'BALE_WEBHOOK_URL'),
    telegramBotToken: resolve('telegram_bot_token', 'TELEGRAM_BOT_TOKEN'),
    telegramChatId: resolve('telegram_chat_id', 'TELEGRAM_CHAT_ID'),
    whatsappWebhookUrl: resolve('whatsapp_webhook_url', 'WHATSAPP_WEBHOOK_URL'),
    backupEncryptionPassphrase: resolve('backup_encryption_passphrase', 'BACKUP_ENCRYPTION_PASSPHRASE'),
    backupRemoteTarget: resolve('backup_remote_target', 'BACKUP_REMOTE_TARGET'),
    sources,
  };
}

