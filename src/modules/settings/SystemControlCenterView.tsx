import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Factory,
  Receipt,
  TrendingUp,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { SystemSettingRecord } from '../../types/auth';

interface SystemControlCenterViewProps {
  lang: 'fa' | 'en';
}

type SettingsCategory = 'AUTH' | 'MANUFACTURING' | 'SALES' | 'PRICING';

export const SystemControlCenterView: React.FC<SystemControlCenterViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest, refreshBootstrapStatus } = useAuth();

  const [settings, setSettings] = useState<SystemSettingRecord[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [smsGatewayConfigured, setSmsGatewayConfigured] = useState(false);
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('AUTH');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{
      smsGatewayConfigured: boolean;
      settings: SystemSettingRecord[];
    }>('/api/settings');
    if (res.ok && res.data) {
      setSettings(res.data.settings);
      setSmsGatewayConfigured(res.data.smsGatewayConfigured);
      const nextDraft: Record<string, string> = {};
      for (const s of res.data.settings) {
        nextDraft[s.key] = s.value;
      }
      setDraft(nextDraft);
    } else {
      setError(isRtl ? res.errorFa || 'خطا در بارگذاری تنظیمات سیستم' : res.errorEn || 'Failed to load settings');
    }
    setLoading(false);
  }, [apiRequest, isRtl]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const dirtyKeys = settings.filter((s) => draft[s.key] !== undefined && draft[s.key] !== s.value);

  const handleSave = async () => {
    if (dirtyKeys.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    const updates: Record<string, string> = {};
    for (const s of dirtyKeys) {
      updates[s.key] = draft[s.key];
    }

    const res = await apiRequest<{
      ok: boolean;
      changedCount: number;
      settings: SystemSettingRecord[];
    }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    });

    setSaving(false);
    if (!res.ok || !res.data) {
      setError(isRtl ? res.errorFa || 'خطا در ذخیره تنظیمات' : res.errorEn || 'Failed to save settings');
      return;
    }

    setSettings(res.data.settings);
    const nextDraft: Record<string, string> = {};
    for (const s of res.data.settings) {
      nextDraft[s.key] = s.value;
    }
    setDraft(nextDraft);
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
      restored[s.key] = s.value;
    }
    setDraft(restored);
    setNotice(null);
  };

  const categories: Array<{
    id: SettingsCategory;
    labelFa: string;
    labelEn: string;
    icon: React.ReactNode;
  }> = [
    { id: 'AUTH', labelFa: 'امنیت و احراز هویت (SMS)', labelEn: 'Auth & SMS Policy', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'MANUFACTURING', labelFa: 'تولید، بافر و QC', labelEn: 'Manufacturing & QC', icon: <Factory className="w-3.5 h-3.5" /> },
    { id: 'SALES', labelFa: 'فروش، SLA و مالیات', labelEn: 'Sales SLA & Tax', icon: <Receipt className="w-3.5 h-3.5" /> },
    { id: 'PRICING', labelFa: 'قیمت‌گذاری و ارز', labelEn: 'Pricing & Currency', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  ];

  const visibleSettings = settings.filter((s) => s.category === activeCategory);
  const smsEnabled = draft['require_sms_verification'] === 'true';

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
              ? 'مدیریت زنده تمامی آستانه‌های عملیاتی، نرخ مالیات ۰٪، قانون ۳-اخطار و سیاست تایید پیامکی بدون نیاز به تغییر کد.'
              : 'Live operational thresholds, optional SMS OTP policy, 0% Non-VAT tax engine, and 3-Strike QC rules persisted in SQLite.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDraft}
            disabled={dirtyKeys.length === 0 || saving}
            className="px-3.5 py-2 text-xs font-medium text-[#c8bcb4] hover:text-white border border-white/12 rounded-sm disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRtl ? 'بازگردانی' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={dirtyKeys.length === 0 || saving}
            className="px-4 py-2 text-xs font-semibold bg-[#c1552c] hover:bg-[#d9531e] text-white rounded-sm disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saving
                ? isRtl
                  ? 'در حال ذخیره...'
                  : 'Saving...'
                : isRtl
                ? `ذخیره تغییرات (${dirtyKeys.length})`
                : `Save Changes (${dirtyKeys.length})`}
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
                ? 'هشدار ایمنی ضدقفل‌شدن: کلید درگاه پیامک (SMS_API_KEY) روی سرور تنظیم نشده است'
                : 'Anti-Lockout Safeguard: Live SMS carrier keys (SMS_API_KEY) are not configured on server'}
            </p>
            <p className="text-amber-200/80 mt-0.5">
              {isRtl
                ? 'در حالت فعال بودن تایید پیامکی بدون درگاه زنده، سامانه کد ۶ رقمی آزمایشی (Sandbox OTP) نمایش می‌دهد تا دسترسی مدیر کل هرگز قفل نشود.'
                : 'With SMS OTP enabled in sandbox mode, Oxide-OS renders a fallback OTP preview and workspace bypass option so Admin access can never lock out.'}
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

      {/* Settings List — Clean Single-Elevation Rows */}
      {loading ? (
        <div className="p-8 text-center text-xs text-[#8f7e74]">
          {isRtl ? 'در حال خواندن تنظیمات از SQLite...' : 'Loading system settings from SQLite...'}
        </div>
      ) : (
        <div className="bg-[#0d1018] border border-white/10 rounded-sm divide-y divide-white/8">
          {visibleSettings.map((setting) => {
            const currentVal = draft[setting.key] ?? setting.value;
            const isModified = currentVal !== setting.value;

            return (
              <div
                key={setting.key}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#fbfbfb]">
                      {isRtl ? setting.labelFa : setting.labelEn}
                    </h3>
                    {isModified && (
                      <span className="text-[11px] font-mono text-[#ff7f41]">
                        {isRtl ? '• تغییریافته' : '• modified'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-[#8f7e74]" dir="ltr">
                    {setting.key} · {setting.updatedBy ? `${setting.updatedBy} · ` : ''}
                    {setting.updatedAt.slice(0, 10)}
                  </p>
                </div>

                <div className="shrink-0">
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
