import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Factory,
  Receipt,
  TrendingUp,
  Webhook,
  HardDrive,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Lock,
  Eye,
  EyeOff,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { SystemSettingRecord } from '../../types/auth';

interface SystemControlCenterViewProps {
  lang: 'fa' | 'en';
}

type SettingsCategory =
  | 'AUTH'
  | 'MANUFACTURING'
  | 'SALES'
  | 'PRICING'
  | 'INTEGRATIONS'
  | 'BACKUPS';

interface ChannelReadiness {
  SMS: boolean;
  BALE: boolean;
  TELEGRAM: boolean;
  WHATSAPP: boolean;
  BACKUP_ENCRYPTED: boolean;
  BACKUP_REMOTE: boolean;
}

const SETTING_PLACEHOLDERS: Record<string, string> = {
  sms_provider_url: 'https://api.sms-provider.example/v1/send',
  sms_api_key: 'Enter SMS carrier API key (optional)',
  sms_sender: 'OxideTech',
  bale_webhook_url: 'https://tapi.bale.ai/bot.../sendMessage',
  telegram_bot_token: '123456789:AA... (optional)',
  telegram_chat_id: '-1001234567890 or @channel',
  whatsapp_webhook_url: 'https://graph.facebook.com/v20.0/...',
  backup_encryption_passphrase: 'Strong AES-256 passphrase (optional)',
  backup_remote_target: 'rclone-remote:oxide-backups or user@host:/backups',
};

export const SystemControlCenterView: React.FC<SystemControlCenterViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest, refreshBootstrapStatus } = useAuth();

  const [settings, setSettings] = useState<SystemSettingRecord[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [clearedSecrets, setClearedSecrets] = useState<Record<string, boolean>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [smsGatewayConfigured, setSmsGatewayConfigured] = useState(false);
  const [channels, setChannels] = useState<ChannelReadiness>({
    SMS: false,
    BALE: false,
    TELEGRAM: false,
    WHATSAPP: false,
    BACKUP_ENCRYPTED: false,
    BACKUP_REMOTE: false,
  });
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('AUTH');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hydrateFromResponse = useCallback(
    (data: {
      smsGatewayConfigured?: boolean;
      channels?: ChannelReadiness;
      settings: SystemSettingRecord[];
    }) => {
      setSettings(data.settings);
      if (typeof data.smsGatewayConfigured === 'boolean') {
        setSmsGatewayConfigured(data.smsGatewayConfigured);
      }
      if (data.channels) {
        setChannels(data.channels);
      }
      const nextDraft: Record<string, string> = {};
      for (const s of data.settings) {
        nextDraft[s.key] = s.isSecret ? '' : s.value;
      }
      setDraft(nextDraft);
      setClearedSecrets({});
      setRevealedSecrets({});
    },
    []
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{
      smsGatewayConfigured: boolean;
      channels?: ChannelReadiness;
      settings: SystemSettingRecord[];
    }>('/api/settings');
    if (res.ok && res.data) {
      hydrateFromResponse(res.data);
    } else {
      setError(
        isRtl
          ? res.errorFa || 'خطا در بارگذاری تنظیمات سیستم'
          : res.errorEn || 'Failed to load settings'
      );
    }
    setLoading(false);
  }, [apiRequest, hydrateFromResponse, isRtl]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const dirtySettings = settings.filter((s) => {
    if (s.isSecret) {
      return Boolean(clearedSecrets[s.key]) || Boolean((draft[s.key] || '').trim());
    }
    return draft[s.key] !== undefined && draft[s.key] !== s.value;
  });

  const handleSave = async () => {
    if (dirtySettings.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    const updates: Record<string, string> = {};
    for (const s of dirtySettings) {
      if (s.isSecret && clearedSecrets[s.key]) {
        updates[s.key] = '';
      } else {
        updates[s.key] = draft[s.key] ?? '';
      }
    }

    const res = await apiRequest<{
      ok: boolean;
      changedCount: number;
      smsGatewayConfigured?: boolean;
      channels?: ChannelReadiness;
      settings: SystemSettingRecord[];
    }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    });

    setSaving(false);
    if (!res.ok || !res.data) {
      setError(
        isRtl ? res.errorFa || 'خطا در ذخیره تنظیمات' : res.errorEn || 'Failed to save settings'
      );
      return;
    }

    hydrateFromResponse(res.data);
    await refreshBootstrapStatus();
    setNotice(
      isRtl
        ? `${res.data.changedCount} تنظیم سیستمی ذخیره و در ممیزی امنیت ثبت شد.`
        : `Saved ${res.data.changedCount} system setting(s) and logged immutable audit diff.`
    );
  };

  const handleResetDraft = () => {
    const restored: Record<string, string> = {};
    for (const s of settings) {
      restored[s.key] = s.isSecret ? '' : s.value;
    }
    setDraft(restored);
    setClearedSecrets({});
    setNotice(null);
    setError(null);
  };

  const categories: Array<{
    id: SettingsCategory;
    labelFa: string;
    labelEn: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'AUTH',
      labelFa: 'امنیت و احراز هویت (SMS)',
      labelEn: 'Auth & SMS Policy',
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
    },
    {
      id: 'INTEGRATIONS',
      labelFa: 'پیامک و پیام‌رسان‌ها',
      labelEn: 'SMS & Messaging',
      icon: <Webhook className="w-3.5 h-3.5" />,
    },
    {
      id: 'BACKUPS',
      labelFa: 'بکاپ و رمزنگاری',
      labelEn: 'Encrypted Backups',
      icon: <HardDrive className="w-3.5 h-3.5" />,
    },
    {
      id: 'MANUFACTURING',
      labelFa: 'تولید، بافر و QC',
      labelEn: 'Manufacturing & QC',
      icon: <Factory className="w-3.5 h-3.5" />,
    },
    {
      id: 'SALES',
      labelFa: 'فروش، SLA و مالیات',
      labelEn: 'Sales SLA & Tax',
      icon: <Receipt className="w-3.5 h-3.5" />,
    },
    {
      id: 'PRICING',
      labelFa: 'قیمت‌گذاری و ارز',
      labelEn: 'Pricing & Currency',
      icon: <TrendingUp className="w-3.5 h-3.5" />,
    },
  ];

  const visibleSettings = settings.filter((s) => s.category === activeCategory);
  const smsEnabled = draft['require_sms_verification'] === 'true';

  const renderSourceBadge = (setting: SystemSettingRecord) => {
    if (!setting.optional) return null;
    if (clearedSecrets[setting.key]) {
      return (
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-xs bg-red-500/15 border border-red-500/35 text-red-300">
          {isRtl ? 'حذف در ذخیره' : 'will clear'}
        </span>
      );
    }
    if (setting.source === 'db') {
      return (
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-xs bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
          {isRtl ? 'تنظیم‌شده در پنل' : 'dashboard'}
        </span>
      );
    }
    if (setting.source === 'env') {
      return (
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-xs bg-sky-500/15 border border-sky-500/35 text-sky-300">
          {isRtl ? 'از متغیر سرور' : 'server env'}
        </span>
      );
    }
    return (
      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-xs bg-white/5 border border-white/10 text-[#8f7e74]">
        {isRtl ? 'اختیاری' : 'optional'}
      </span>
    );
  };

  return (
    <div className="space-y-6 text-start">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#fbfbfb]">
            {isRtl ? 'مرکز کنترل سیستم (Zero-Hardcode Settings)' : 'System Control Center'}
          </h2>
          <p className="text-xs sm:text-sm text-[#8f7e74] mt-1">
            {isRtl
              ? 'مدیریت زنده آستانه‌های عملیاتی، درگاه پیامک و پیام‌رسان‌ها، بکاپ رمزنگاری‌شده، مالیات ۰٪ و سیاست تایید پیامکی.'
              : 'Live operational thresholds, optional SMS/messaging gateways, encrypted backup targets, 0% Non-VAT tax engine, and 3-Strike QC rules.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDraft}
            disabled={dirtySettings.length === 0 || saving}
            className="px-3.5 py-2 text-xs font-medium text-[#c8bcb4] hover:text-white border border-white/12 rounded-sm disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRtl ? 'بازگردانی' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={dirtySettings.length === 0 || saving}
            className="px-4 py-2 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-sm disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saving
                ? isRtl
                  ? 'در حال ذخیره...'
                  : 'Saving...'
                : isRtl
                ? `ذخیره تغییرات (${dirtySettings.length})`
                : `Save Changes (${dirtySettings.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="p-3 rounded-sm bg-red-500/10 border border-red-500/35 text-red-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-sm bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Anti-lockout safety banner when enabling SMS without live carrier keys */}
      {activeCategory === 'AUTH' && smsEnabled && !smsGatewayConfigured && (
        <div className="p-3.5 rounded-sm bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-200">
              {isRtl
                ? 'هشدار ایمنی ضدقفل‌شدن: کلید درگاه پیامک (SMS_API_KEY) تنظیم نشده است'
                : 'Anti-Lockout Safeguard: Live SMS carrier keys (SMS_API_KEY) are not configured'}
            </p>
            <p className="text-amber-200/80 mt-0.5">
              {isRtl
                ? 'در حالت فعال بودن تایید پیامکی بدون درگاه زنده، سامانه کد ۶ رقمی آزمایشی نمایش می‌دهد تا دسترسی مدیر کل هرگز قفل نشود. می‌توانید درگاه را در تب «پیامک و پیام‌رسان‌ها» تنظیم کنید.'
                : 'With SMS OTP enabled without live gateway credentials, Oxide-OS stays in sandbox OTP mode so Admin access can never lock out. You can optionally configure SMS keys under SMS & Messaging.'}
            </p>
          </div>
        </div>
      )}

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {categories.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3.5 py-2 rounded-sm text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#c1552c]/20 text-[#ff7f41] border border-[#c1552c]/50'
                  : 'bg-[#0d1018] text-[#9b8d84] border border-white/10 hover:text-white'
              }`}
            >
              {cat.icon}
              <span>{isRtl ? cat.labelFa : cat.labelEn}</span>
            </button>
          );
        })}
      </div>

      {/* Live Optional Channel Readiness Strip for Integrations & Backups */}
      {activeCategory === 'INTEGRATIONS' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              { key: 'SMS', labelFa: 'درگاه پیامک (SMS)', labelEn: 'SMS Gateway' },
              { key: 'BALE', labelFa: 'پیام‌رسان بله', labelEn: 'Bale Webhook' },
              { key: 'TELEGRAM', labelFa: 'ربات تلگرام', labelEn: 'Telegram Bot' },
              { key: 'WHATSAPP', labelFa: 'وب‌هوک واتساپ', labelEn: 'WhatsApp Webhook' },
            ] as const
          ).map((ch) => {
            const active = channels[ch.key];
            return (
              <div
                key={ch.key}
                className="p-3 rounded-sm bg-[#0d1018] border border-white/10 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-medium text-[#d4d1da]">
                  {isRtl ? ch.labelFa : ch.labelEn}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-xs border ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-white/5 border-white/10 text-[#8f7e74]'
                  }`}
                >
                  {active ? (isRtl ? 'متصل' : 'LIVE') : isRtl ? 'اختیاری' : 'SANDBOX'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {activeCategory === 'BACKUPS' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-sm bg-[#0d1018] border border-white/10 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#d4d1da]">
              {isRtl ? 'رمزنگاری AES-256 بکاپ' : 'AES-256 Backup Encryption'}
            </span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-xs border ${
                channels.BACKUP_ENCRYPTED
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-[#8f7e74]'
              }`}
            >
              {channels.BACKUP_ENCRYPTED
                ? isRtl
                  ? 'فعال'
                  : 'ENABLED'
                : isRtl
                ? 'اختیاری'
                : 'OPTIONAL'}
            </span>
          </div>
          <div className="p-3 rounded-sm bg-[#0d1018] border border-white/10 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#d4d1da]">
              {isRtl ? 'همگام‌سازی بکاپ راه‌دور' : 'Offsite Remote Backup Sync'}
            </span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-xs border ${
                channels.BACKUP_REMOTE
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-[#8f7e74]'
              }`}
            >
              {channels.BACKUP_REMOTE
                ? isRtl
                  ? 'پیکربندی‌شده'
                  : 'CONFIGURED'
                : isRtl
                ? 'محلی / اختیاری'
                : 'LOCAL ONLY'}
            </span>
          </div>
        </div>
      )}

      {/* Settings List — Clean Single-Elevation Rows */}
      {loading ? (
        <div className="p-8 text-center text-xs text-[#8f7e74]">
          {isRtl ? 'در حال خواندن تنظیمات از پایگاه داده...' : 'Loading system settings...'}
        </div>
      ) : (
        <div className="bg-[#0d1018] border border-white/10 rounded-sm divide-y divide-white/8">
          {visibleSettings.map((setting) => {
            const currentVal = draft[setting.key] ?? (setting.isSecret ? '' : setting.value);
            const isModified = setting.isSecret
              ? Boolean(clearedSecrets[setting.key]) || Boolean(currentVal.trim())
              : currentVal !== setting.value;
            const isWideOptional =
              setting.optional && (setting.valueType === 'url' || setting.valueType === 'secret' || setting.valueType === 'string');

            return (
              <div
                key={setting.key}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#fbfbfb]">
                      {isRtl ? setting.labelFa : setting.labelEn}
                    </h3>
                    {renderSourceBadge(setting)}
                    {isModified && (
                      <span className="text-[11px] font-mono text-[#ff7f41]">
                        {isRtl ? '• تغییریافته' : '• modified'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-[#8f7e74]" dir="ltr">
                    {setting.envKey || setting.key}
                    {setting.isSecret && setting.maskedPreview && !clearedSecrets[setting.key]
                      ? ` · ${setting.maskedPreview}`
                      : ''}
                    {setting.updatedBy ? ` · ${setting.updatedBy}` : ''} ·{' '}
                    {setting.updatedAt.slice(0, 10)}
                  </p>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {setting.valueType === 'boolean' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          [setting.key]: currentVal === 'true' ? 'false' : 'true',
                        }))
                      }
                      className={`px-4 py-2 rounded-sm text-xs font-mono font-semibold border transition-colors cursor-pointer min-w-[110px] ${
                        currentVal === 'true'
                          ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                          : 'bg-[#06070b] border-white/15 text-[#9b8d84] hover:text-white'
                      }`}
                    >
                      {currentVal === 'true'
                        ? isRtl
                          ? 'فعال (ON)'
                          : 'ENABLED'
                        : isRtl
                        ? 'غیرفعال (OFF)'
                        : 'DISABLED'}
                    </button>
                  ) : setting.key === 'default_currency_display' ? (
                    <select
                      value={currentVal}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, [setting.key]: e.target.value }))
                      }
                      className="bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none"
                    >
                      <option value="TOMAN">TOMAN (IRT)</option>
                      <option value="IRR">RIAL (IRR)</option>
                    </select>
                  ) : setting.valueType === 'secret' ? (
                    <div className="flex items-center gap-1.5 w-full lg:w-auto">
                      <div className="relative flex-1 lg:w-72">
                        <input
                          type={revealedSecrets[setting.key] ? 'text' : 'password'}
                          dir="ltr"
                          autoComplete="new-password"
                          placeholder={
                            clearedSecrets[setting.key]
                              ? isRtl
                                ? 'حذف می‌شود — ذخیره کنید'
                                : 'Will be cleared on save'
                              : setting.hasValue
                              ? `${setting.maskedPreview || '••••••••'} (${isRtl ? 'خالی بگذارید تا حفظ شود' : 'blank keeps current'})`
                              : SETTING_PLACEHOLDERS[setting.key] || 'Optional secret'
                          }
                          value={currentVal}
                          onChange={(e) => {
                            const next = e.target.value;
                            setDraft((prev) => ({ ...prev, [setting.key]: next }));
                            if (next.trim() && clearedSecrets[setting.key]) {
                              setClearedSecrets((prev) => ({ ...prev, [setting.key]: false }));
                            }
                          }}
                          className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm ps-3 pe-8 py-2 text-xs font-mono text-white placeholder:text-[#6e6a76] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSecrets((prev) => ({
                              ...prev,
                              [setting.key]: !prev[setting.key],
                            }))
                          }
                          aria-label={revealedSecrets[setting.key] ? 'Hide secret' : 'Show secret'}
                          className="absolute inset-y-0 end-2 flex items-center text-[#8f7e74] hover:text-white cursor-pointer"
                        >
                          {revealedSecrets[setting.key] ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      {setting.source === 'db' && !clearedSecrets[setting.key] && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft((prev) => ({ ...prev, [setting.key]: '' }));
                            setClearedSecrets((prev) => ({ ...prev, [setting.key]: true }));
                          }}
                          title={isRtl ? 'پاک کردن مقدار ذخیره‌شده' : 'Clear saved value'}
                          className="p-2 rounded-sm border border-white/12 text-[#8f7e74] hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ) : isWideOptional ? (
                    <div className="flex items-center gap-1.5 w-full lg:w-auto">
                      <input
                        type={setting.valueType === 'url' ? 'url' : 'text'}
                        dir="ltr"
                        placeholder={SETTING_PLACEHOLDERS[setting.key] || ''}
                        value={currentVal}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, [setting.key]: e.target.value }))
                        }
                        className="w-full lg:w-80 bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white placeholder:text-[#6e6a76] focus:outline-none"
                      />
                      {currentVal.trim() !== '' && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, [setting.key]: '' }))
                          }
                          title={isRtl ? 'پاک کردن مقدار اختیاری' : 'Clear optional value'}
                          className="p-2 rounded-sm border border-white/12 text-[#8f7e74] hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <input
                      type={setting.valueType === 'number' ? 'number' : 'text'}
                      dir="ltr"
                      min={0}
                      step="any"
                      value={currentVal}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, [setting.key]: e.target.value }))
                      }
                      className="w-40 bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono tabular-nums text-white text-right focus:outline-none dir-ltr"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
