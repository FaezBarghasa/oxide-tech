import express from 'express';
import {
  db,
  getAllSystemSettings,
  getSystemSetting,
  getSystemSettingBool,
  getSystemSettingNum,
} from '../db.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

export function mountSettingsRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // Public, safe runtime config (never exposes secrets) for login UX & currency/tax defaults
  router.get('/settings/public', (_req, res) => {
    const smsGatewayConfigured = Boolean(
      process.env.SMS_PROVIDER_URL?.trim() && process.env.SMS_API_KEY?.trim()
    );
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

  // Admin System Control Center: Read all configurable settings
  router.get(
    '/settings',
    requireAuth,
    requirePermission('users:manage'),
    (_req, res) => {
      const rows = getAllSystemSettings();
      const smsGatewayConfigured = Boolean(
        process.env.SMS_PROVIDER_URL?.trim() && process.env.SMS_API_KEY?.trim()
      );
      res.json({
        smsGatewayConfigured,
        settings: rows.map((r) => ({
          key: r.key,
          value: r.value,
          valueType: r.value_type,
          category: r.category,
          labelFa: r.label_fa,
          labelEn: r.label_en,
          updatedBy: r.updated_by,
          updatedAt: r.updated_at,
        })),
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
      const before: Record<string, string> = {};
      const after: Record<string, string> = {};
      const now = new Date().toISOString();

      const updateStmt = db.prepare(
        `UPDATE system_settings SET value = ?, updated_by = ?, updated_at = ? WHERE key = ?`
      );

      for (const [key, rawVal] of Object.entries(updates as Record<string, unknown>)) {
        const meta = existingMap.get(key);
        if (!meta) continue;

        let nextStr: string;
        if (meta.value_type === 'boolean') {
          nextStr = rawVal === true || rawVal === 'true' || rawVal === '1' ? 'true' : 'false';
        } else if (meta.value_type === 'number') {
          const num = Number(rawVal);
          if (!Number.isFinite(num) || num < 0) continue;
          nextStr = String(num);
        } else {
          nextStr = String(rawVal ?? '').trim().slice(0, 64);
          if (!nextStr) continue;
        }

        if (nextStr !== meta.value) {
          before[key] = meta.value;
          after[key] = nextStr;
          updateStmt.run(nextStr, auth.user.fullNameEn, now, key);
        }
      }

      const changedKeys = Object.keys(after);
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
      res.json({
        ok: true,
        changedCount: changedKeys.length,
        settings: refreshed.map((r) => ({
          key: r.key,
          value: r.value,
          valueType: r.value_type,
          category: r.category,
          labelFa: r.label_fa,
          labelEn: r.label_en,
          updatedBy: r.updated_by,
          updatedAt: r.updated_at,
        })),
      });
    }
  );
}
