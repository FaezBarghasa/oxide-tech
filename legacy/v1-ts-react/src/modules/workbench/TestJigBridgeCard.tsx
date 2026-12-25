import React, { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, Cpu, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { TestJigLogRecord } from '../../types/auth';

interface Props {
  lang: 'fa' | 'en';
  workOrderId?: string;
}

export const TestJigBridgeCard: React.FC<Props> = ({ lang, workOrderId = 'WO-408' }) => {
  const { apiRequest } = useAuth();
  const isFa = lang === 'fa';
  const [logs, setLogs] = useState<TestJigLogRecord[]>([]);
  const [form, setForm] = useState({
    workOrderId,
    stationPort: 'COM3 / USB-JIG-01',
    hipotVoltageV: 1500,
    hipotLeakageMa: 0.16,
    temp37cReading: 37.01,
    temp100cReading: 99.98,
    notes: '',
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    const res = await apiRequest<{ logs: TestJigLogRecord[] }>('/api/workbench/test-jig');
    if (res.ok && res.data) setLogs(res.data.logs);
  }, [apiRequest]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleLogReading = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ id: string; passed: boolean }>('/api/workbench/test-jig', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    if (res.ok && res.data) {
      setStatusMsg(
        res.data.passed
          ? isFa
            ? `تست ${res.data.id} با موفقیت قبول شد (PASS — استاندارد IEC 61010-1).`
            : `Test ${res.data.id} PASSED IEC 61010-1 Hipot & thermal bath spec.`
          : isFa
            ? `هشدار: تست ${res.data.id} مردود شد (FAIL) — برد قرنطینه شود!`
            : `ALERT: Test ${res.data.id} FAILED tolerance — quarantine board!`
      );
      void loadLogs();
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1018] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#ff7f41]" />
          <h3 className="text-sm font-black text-white">
            {isFa
              ? 'پل سخت‌افزاری Test-Jig (ثبت خودکار Hipot 1500V و کالیبراسیون ۳۷°C / ۱۰۰°C)'
              : 'USB/Serial Test-Jig Bridge (1500V Hipot I_leak & 37°C / 100°C Calibration)'}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-slate-300"
        >
          <RefreshCw className="h-3 w-3" />
          {isFa ? 'بروزرسانی' : 'Sync'}
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200">
          {statusMsg}
        </div>
      )}

      <form onSubmit={handleLogReading} className="grid gap-2.5 sm:grid-cols-6">
        <input
          value={form.workOrderId}
          onChange={(e) => setForm({ ...form, workOrderId: e.target.value })}
          placeholder="WO-408"
          className="rounded-lg border border-white/10 bg-[#06070b] px-2.5 py-2 font-mono text-xs text-white"
        />
        <input
          type="number"
          value={form.hipotVoltageV}
          onChange={(e) => setForm({ ...form, hipotVoltageV: Number(e.target.value) })}
          placeholder="1500V"
          className="rounded-lg border border-white/10 bg-[#06070b] px-2.5 py-2 font-mono text-xs text-white"
        />
        <input
          type="number"
          step="0.01"
          value={form.hipotLeakageMa}
          onChange={(e) => setForm({ ...form, hipotLeakageMa: Number(e.target.value) })}
          placeholder="I_leak (mA)"
          className="rounded-lg border border-white/10 bg-[#06070b] px-2.5 py-2 font-mono text-xs text-white"
        />
        <input
          type="number"
          step="0.01"
          value={form.temp37cReading}
          onChange={(e) => setForm({ ...form, temp37cReading: Number(e.target.value) })}
          placeholder="37.0°C"
          className="rounded-lg border border-white/10 bg-[#06070b] px-2.5 py-2 font-mono text-xs text-white"
        />
        <input
          type="number"
          step="0.01"
          value={form.temp100cReading}
          onChange={(e) => setForm({ ...form, temp100cReading: Number(e.target.value) })}
          placeholder="100.0°C"
          className="rounded-lg border border-white/10 bg-[#06070b] px-2.5 py-2 font-mono text-xs text-white"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#c1552c] px-3 py-2 text-xs font-black text-white hover:bg-[#ff7f41]"
        >
          <Activity className="h-3.5 w-3.5" />
          {isFa ? 'ثبت قرائت' : 'Capture Jig'}
        </button>
      </form>

      <div className="space-y-2">
        {logs.slice(0, 6).map((l) => (
          <div
            key={l.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#06070b] px-3 py-2 font-mono text-xs"
          >
            <div className="flex items-center gap-2">
              {l.passed ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-rose-400" />
              )}
              <span className="font-bold text-white">{l.work_order_id}</span>
              <span className="text-slate-400">{l.station_port}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-slate-300">
              <span>{l.hipot_voltage_v}V</span>
              <span className={l.hipot_leakage_ma < 0.5 ? 'text-emerald-300' : 'text-rose-300'}>
                I_leak={l.hipot_leakage_ma}mA
              </span>
              <span>37°C→{l.temp_37c_reading}°C</span>
              <span>100°C→{l.temp_100c_reading}°C</span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-black ${
                  l.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {l.passed ? 'PASS' : 'FAIL'}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
