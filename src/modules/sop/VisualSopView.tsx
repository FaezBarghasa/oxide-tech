import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckSquare, ShieldAlert, ZoomIn, ZoomOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { VisualSopRecord } from '../../types/auth';

interface Props {
  lang: 'fa' | 'en';
}

export const VisualSopView: React.FC<Props> = ({ lang }) => {
  const { apiRequest } = useAuth();
  const isFa = lang === 'fa';
  const [sops, setSops] = useState<VisualSopRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const loadSops = useCallback(async () => {
    const res = await apiRequest<{ sops: VisualSopRecord[] }>('/api/sops');
    if (res.ok && res.data && res.data.sops.length > 0) {
      setSops(res.data.sops);
      setSelectedId((prev) => prev || res.data!.sops[0].id);
    }
  }, [apiRequest]);

  useEffect(() => {
    void loadSops();
  }, [loadSops]);

  const activeSop = sops.find((s) => s.id === selectedId) || sops[0];

  const toggleStep = (sopId: string, stepNum: number) => {
    const key = `${sopId}-${stepNum}`;
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">
            {isFa ? 'پایگاه دانش تصویری SOP و دیاگرام پین‌اوت PCB' : 'Interactive Visual SOP & PCB Pinout Knowledge Base'}
          </h2>
          <p className="text-xs text-slate-400">
            {isFa
              ? 'راهنمای قطبیت SMD و گل‌ریزی پراب NTC (فاطمه و مرجان) + استاندارد وان قلع ۲۶۵°C، گشتاور میکا BT139 و تست ۱۵۰۰V Hipot (کارن)'
              : 'Mobile-friendly SMD polarity & NTC potting guides (Fatemeh & Marjan) + 265°C solder pot, BT139 mica torque & 1500V Hipot checklist (Karen)'}
          </p>
        </div>
        <div className="flex gap-2">
          {sops.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedId(s.id);
                setZoom(1);
              }}
              className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                activeSop?.id === s.id
                  ? 'bg-[#c1552c] text-white'
                  : 'border border-white/10 bg-[#0d1018] text-slate-300 hover:bg-white/5'
              }`}
            >
              <span className="font-mono">{s.code}</span> · {s.targetRoles.join(', ')}
            </button>
          ))}
        </div>
      </div>

      {activeSop && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Interactive Zoomable PCB Placement & Pinout SVG Diagram */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1018] p-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#ff7f41]" />
                <h3 className="text-sm font-black text-white">
                  {isFa ? activeSop.titleFa : activeSop.titleEn}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(1))))}
                  className="rounded border border-white/10 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono text-xs text-slate-300">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.2).toFixed(1))))}
                  className="rounded border border-white/10 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-400">{isFa ? activeSop.summaryFa : activeSop.summaryEn}</p>

            <div className="overflow-auto rounded-xl border border-white/10 bg-[#06070b] p-4">
              <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }} className="transition-transform">
                <svg viewBox="0 0 560 270" className="h-64 w-full min-w-[480px]">
                  {/* Industrial PCB Substrate */}
                  <rect x="14" y="14" width="532" height="242" rx="14" fill="#0b1f1a" stroke="#10b981" strokeWidth="2" />
                  {/* High-Voltage Creepage Isolation Slot (6.4mm IEC 61010-1) */}
                  <rect x="358" y="24" width="8" height="222" rx="4" fill="#06070b" stroke="#ef4444" strokeDasharray="4 3" />
                  <text x="348" y="248" fill="#f87171" fontSize="9" textAnchor="end" fontFamily="monospace">
                    IEC 61010-1 6.4mm HV ISOLATION SLOT
                  </text>

                  {/* STM32F407 MCU with Pin-1 Chamfer */}
                  <rect x="135" y="75" width="98" height="98" rx="6" fill="#111827" stroke="#94a3b8" strokeWidth="2" />
                  <circle cx="148" cy="88" r="5" fill="#ff7f41" />
                  <text x="184" y="120" fill="#f8fafc" fontSize="11" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                    U1: STM32F407
                  </text>
                  <text x="184" y="138" fill="#ff7f41" fontSize="9" textAnchor="middle" fontFamily="monospace">
                    PIN-1 DOT TOP-LEFT
                  </text>

                  {/* Optocouplers Bridging Isolation Barrier */}
                  <rect x="336" y="60" width="52" height="28" rx="4" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.5" />
                  <circle cx="344" cy="68" r="3" fill="#f59e0b" />
                  <text x="362" y="78" fill="#fde68a" fontSize="8" textAnchor="middle" fontFamily="monospace">
                    U2 PC817
                  </text>

                  {/* BT139 Triac + Mica Insulator */}
                  <rect x="415" y="45" width="108" height="62" rx="6" fill="#1f1414" stroke="#f97316" strokeWidth="2" />
                  <circle cx="469" cy="60" r="7" fill="#06070b" stroke="#fb923c" strokeWidth="2" />
                  <text x="469" y="84" fill="#fed7aa" fontSize="10" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                    Q1: BT139 / BTA16
                  </text>
                  <text x="469" y="98" fill="#fb923c" fontSize="8" textAnchor="middle" fontFamily="monospace">
                    MICA + 0.6 N·m TORQUE
                  </text>

                  {/* FR107 Diode Polarity Callout */}
                  <rect x="248" y="190" width="76" height="24" rx="4" fill="#111827" stroke="#38bdf8" strokeWidth="1.5" />
                  <rect x="252" y="190" width="9" height="24" fill="#e2e8f0" />
                  <text x="290" y="205" fill="#bae6fd" fontSize="9" textAnchor="middle" fontFamily="monospace">
                    D1 FR107 (K←)
                  </text>

                  {/* Connector Pinouts Dynamically Rendered */}
                  {activeSop.pinouts.map((p, idx) => {
                    const y = 38 + idx * 34;
                    return (
                      <g key={p.pin}>
                        <rect x="26" y={y} width="90" height="24" rx="5" fill="#0d1018" stroke={p.color} strokeWidth="1.5" />
                        <circle cx="38" cy={y + 12} r="4.5" fill={p.color} />
                        <text x="49" y={y + 15} fill="#f8fafc" fontSize="9" fontFamily="monospace">
                          {p.pin} {p.signal.slice(0, 8)}
                        </text>
                      </g>
                    );
                  })}

                  {/* AC Mains Terminal Block */}
                  <rect x="415" y="135" width="108" height="96" rx="6" fill="#18181b" stroke="#ef4444" strokeWidth="1.5" />
                  <text x="469" y="155" fill="#fca5a5" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                    TB1: 220VAC / 1500V HIPOT
                  </text>
                  <text x="469" y="176" fill="#e2e8f0" fontSize="8.5" textAnchor="middle" fontFamily="monospace">
                    L-IN | N-IN | HTR | PE
                  </text>
                  <text x="469" y="206" fill="#34d399" fontSize="8.5" textAnchor="middle" fontFamily="monospace">
                    I_leak &lt; 0.50 mA PASS
                  </text>
                </svg>
              </div>
            </div>

            {/* Pinout Table */}
            <div className="grid gap-2 sm:grid-cols-2">
              {activeSop.pinouts.map((p) => (
                <div
                  key={p.pin}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="font-mono font-bold text-white">{p.pin}</span>
                    <span className="font-mono text-[#ff7f41]">{p.signal}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">{p.note}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Step-by-Step Safety Checklist */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1018] p-4 lg:col-span-5">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-black text-white">
                {isFa ? 'چک‌لیست گام‌به‌گام ایمنی و مونتاژ' : 'Interactive Step-by-Step Assembly Checklist'}
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {Object.entries(activeSop.safetyParams).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-amber-400">{k}</div>
                  <div className="mt-0.5 font-mono text-xs font-black text-white">{v}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2.5">
              {activeSop.steps.map((st) => {
                const done = Boolean(checkedSteps[`${activeSop.id}-${st.step}`]);
                return (
                  <button
                    key={st.step}
                    type="button"
                    onClick={() => toggleStep(activeSop.id, st.step)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-start transition ${
                      done
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-white/10 bg-[#06070b] hover:border-[#ff7f41]/40'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-xs font-black ${
                        done ? 'bg-emerald-500 text-black' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {done ? '✓' : st.step}
                    </span>
                    <div className="flex-1">
                      <p className={`text-xs font-bold ${done ? 'text-emerald-200 line-through' : 'text-white'}`}>
                        {isFa ? st.titleFa : st.titleEn}
                      </p>
                      {st.critical && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-400">
                          <ShieldAlert className="h-3 w-3" />
                          {isFa ? 'الزام ایمنی / کنترل کیفیت حیاتی' : 'Critical Safety / QC Hold Point'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
