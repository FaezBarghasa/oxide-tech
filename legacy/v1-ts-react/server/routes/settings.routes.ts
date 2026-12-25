import express from 'express';
import {
  db,
  getAllSystemSettings,
  getRuntimeIntegrationConfig,
  getSystemSetting,
  getSystemSettingBool,
  getSystemSettingNum,
  type SystemSettingRow,
} from '../db.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import { isAllowedExternalHttpsUrl } from '../sms.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

const OPTIONAL_INTEGRATION_ENV_MAP: Record<string, string> = {
  sms_provider_url: 'SMS_PROVIDER_URL',
  sms_api_key: 'SMS_API_KEY',
  sms_sender: 'SMS_SENDER',
  bale_webhook_url: 'BALE_WEBHOOK_URL',
  telegram_bot_token: 'TELEGRAM_BOT_TOKEN',
  telegram_chat_id: 'TELEGRAM_CHAT_ID',
  whatsapp_webhook_url: 'WHATSAPP_WEBHOOK_URL',
  backup_encryption_passphrase: 'BACKUP_ENCRYPTION_PASSPHRASE',
  backup_remote_target: 'BACKUP_REMOTE_TARGET',
};

function maskSecretPreview(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 6) return '••••••••';
  return `••••••${trimmed.slice(-4)}`;
}

function isSafeBackupRemoteTarget(target: string): boolean {
  if (!target) return true;
  if (target.length > 256) return false;
  // Block control chars, newlines, and shell metacharacters so backup targets remain safe for rclone/rsync
  if (/[\r\n\0;|&$`<>()'"\\]/.test(target)) return false;
  return /^[a-zA-Z0-9._:@/+-]+$/.test(target);
}

function serializeSettingForAdmin(r: SystemSettingRow) {
  const envKey = OPTIONAL_INTEGRATION_ENV_MAP[r.key];
  const isOptional = Boolean(envKey);
  const isSecret = r.value_type === 'secret';
  const dbVal = (r.value || '').trim();
  const envVal = envKey ? (process.env[envKey] || '').trim() : '';
  const effectiveVal = dbVal || envVal;
  const source: 'db' | 'env' | 'unset' = dbVal ? 'db' : envVal ? 'env' : 'unset';

  return {
    key: r.key,
    // Never return raw secret values over the API
    value: isSecret ? '' : r.value,
    valueType: r.value_type,
    category: r.category,
    labelFa: r.label_fa,
    labelEn: r.label_en,
    optional: isOptional,
    isSecret,
    hasValue: Boolean(effectiveVal),
    maskedPreview: isSecret ? maskSecretPreview(effectiveVal) : null,
    source: isOptional ? source : undefined,
    envKey,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  };
}

function buildChannelReadiness() {
  const cfg = getRuntimeIntegrationConfig();
  return {
    smsGatewayConfigured: Boolean(cfg.smsProviderUrl && cfg.smsApiKey),
    channels: {
      SMS: Boolean(cfg.smsProviderUrl && cfg.smsApiKey),
      BALE: Boolean(cfg.baleWebhookUrl),
      TELEGRAM: Boolean(cfg.telegramBotToken && cfg.telegramChatId),
      WHATSAPP: Boolean(cfg.whatsappWebhookUrl),
      BACKUP_ENCRYPTED: Boolean(cfg.backupEncryptionPassphrase),
      BACKUP_REMOTE: Boolean(cfg.backupRemoteTarget),
    },
  };
}

export function mountSettingsRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // Public, safe runtime config (never exposes secrets or internal integration URLs)
  router.get('/settings/public', (_req, res) => {
    const { smsGatewayConfigured } = buildChannelReadiness();
    res.json({
      requireSmsVerification: getSystemSettingBool('require_sms_verification', false),
      allowWebAuthnBiometrics: getSystemSettingBool('allow_webauthn_biometrics', true),
      smsGatewayConfigured,
      monthlyMtsBufferTarget: getSystemSettingNum('monthly_mts_buffer_target', 100),
      qualityStrikeLimit: getSystemSettingNum('quality_strike_limit', 3),
      strikePenaltyRateIrr: getSystemSettingNum('strike_penalty_rate_irr', 150000),
      enableLotQrStickers: getSystemSettingBool('enable_lot_qr_stickers', false),
      defaultPrepaymentPct: getSystemSettingNum('default_prepayment_pct', 50),
      prepaymentDeadlineDays: getSystemSettingNum('prepayment_deadline_days', 5),
      deliveryGraceHoldDays: getSystemSettingNum('delivery_grace_hold_days', 10),
      defaultTaxPct: getSystemSettingNum('default_tax_pct', 0),
      defaultInflationBufferPct: getSystemSettingNum('default_inflation_buffer_pct', 15),
      defaultCurrencyDisplay: getSystemSetting('default_currency_display', 'TOMAN'),
    });
  });

  // Admin System Control Center: Read all configurable settings (secrets masked)
  router.get(
    '/settings',
    requireAuth,
    requirePermission('users:manage'),
    (_req, res) => {
      const rows = getAllSystemSettings();
      const readiness = buildChannelReadiness();
      res.json({
        ...readiness,
        settings: rows.map(serializeSettingForAdmin),
      });
    }
  );

  // Admin System Control Center: Batch-update dynamic system settings with immutable audit diff
  router.patch(
    '/settings',
    requireAuth,
    requirePermission('users:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const updates = req.body?.updates;
      if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        res.status(400).json({
          errorFa: 'ساختار تنظیمات ارسالی نامعتبر است.',
          errorEn: 'Invalid settings update payload.',
        });
        return;
      }

      const existingRows = getAllSystemSettings();
      const existingMap = new Map(existingRows.map((r) => [r.key, r]));
      const validatedChanges: Array<{ key: string; nextVal: string; prevVal: string; isSecret: boolean }> = [];

      for (const [key, rawVal] of Object.entries(updates as Record<string, unknown>)) {
        const meta = existingMap.get(key);
        if (!meta) continue;

        const isOptional = key in OPTIONAL_INTEGRATION_ENV_MAP;
        const isSecret = meta.value_type === 'secret';
        let nextStr: string;

        if (meta.value_type === 'boolean') {
          nextStr = rawVal === true || rawVal === 'true' || rawVal === '1' ? 'true' : 'false';
        } else if (meta.value_type === 'number') {
          const num = Number(rawVal);
          if (!Number.isFinite(num) || num < 0) {
            res.status(400).json({
              errorFa: `مقدار عددی برای «${meta.label_fa}» نامعتبر است.`,
              errorEn: `Invalid numeric value for ${meta.key}.`,
            });
            return;
          }
          nextStr = String(num);
        } else if (meta.value_type === 'url') {
          nextStr = String(rawVal ?? '').trim().slice(0, 512);
          if (nextStr && !isAllowedExternalHttpsUrl(nextStr)) {
            res.status(400).json({
              errorFa: `آدرس «${meta.label_fa}» باید یک آدرس معتبر HTTPS خارجی باشد.`,
              errorEn: `${meta.key} must be a valid external HTTPS URL (private/local addresses are blocked).`,
            });
            return;
          }
        } else if (meta.value_type === 'secret') {
          nextStr = String(rawVal ?? '').replace(/[\r\n\0]/g, '').trim().slice(0, 512);
        } else {
          const maxLen = isOptional ? 256 : 64;
          nextStr = String(rawVal ?? '').replace(/[\r\n\0]/g, '').trim().slice(0, maxLen);
          if (!nextStr && !isOptional) continue;

          if (key === 'backup_remote_target' && nextStr && !isSafeBackupRemoteTarget(nextStr)) {
            res.status(400).json({
              errorFa: 'فرمت مقصد بکاپ راه‌دور نامعتبر است (کاراکترهای غیرمجاز شناسایی شد).',
              errorEn: 'Invalid backup_remote_target format (shell metacharacters are not allowed).',
            });
            return;
          }
          if (key === 'telegram_chat_id' && nextStr && !/^[@a-zA-Z0-9_-]{1,64}$/.test(nextStr)) {
            res.status(400).json({
              errorFa: 'شناسه چت تلگرام باید عدد یا نام کاربری معتبر (با @) باشد.',
              errorEn: 'Invalid telegram_chat_id format.',
            });
            return;
          }
        }

        if (nextStr !== meta.value) {
          validatedChanges.push({
            key,
            nextVal: nextStr,
            prevVal: meta.value,
            isSecret,
          });
        }
      }

      const before: Record<string, string> = {};
      const after: Record<string, string> = {};
      const now = new Date().toISOString();

      const updateStmt = db.prepare(
        `UPDATE system_settings SET value = ?, updated_by = ?, updated_at = ? WHERE key = ?`
      );

      for (const ch of validatedChanges) {
        updateStmt.run(ch.nextVal, auth.user.fullNameEn, now, ch.key);
        // Never write raw secret strings into audit log history
        before[ch.key] = ch.isSecret ? (ch.prevVal ? '[REDACTED]' : '[EMPTY]') : ch.prevVal;
        after[ch.key] = ch.isSecret ? (ch.nextVal ? '[REDACTED]' : '[CLEARED]') : ch.nextVal;
      }

      const changedKeys = validatedChanges.map((c) => c.key);
      if (changedKeys.length > 0) {
        recordImmutableDiffAudit({
          actorName: auth.user.fullNameEn,
          actorRole: auth.effectiveRole,
          actionFa: `به‌روزرسانی ${changedKeys.length} تنظیم سیستمی در مرکز کنترل (${changedKeys.join(', ')})`,
          actionEn: `Updated ${changedKeys.length} system setting(s): ${changedKeys.join(', ')}`,
          target: 'system_settings',
          severity: 'warning',
          ipAddress: req.ip,
          before,
          after,
        });
        oxideEventBus.emit('system:settings_updated', {
          entityId: 'system_settings',
          actor: auth.user.fullNameEn,
          summary: changedKeys.join(', '),
        });
      }

      const refreshed = getAllSystemSettings();
      const readiness = buildChannelReadiness();
      res.json({
        ok: true,
        changedCount: changedKeys.length,
        ...readiness,
        settings: refreshed.map(serializeSettingForAdmin),
      });
    }
  );
}
