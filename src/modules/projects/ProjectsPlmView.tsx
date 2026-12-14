import React, { useState, useEffect, useCallback } from 'react';
import {
  FlaskConical,
  Plus,
  Rocket,
  CheckCircle2,
  Clock,
  Layers,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatMoney } from '../../../packages/shared/oxideMath';
import { AltiumImporter } from '../operations/AltiumImporter';
import type {
  BomRevision,
  IndustrialKit,
  RdProjectRecord,
  RdTaskRecord,
  StoresPart,
} from '../../types/auth';

interface ProjectsPlmViewProps {
  lang: 'fa' | 'en';
  kits: IndustrialKit[];
  storesParts: StoresPart[];
  bomRevisions: BomRevision[];
  onRefreshOps: () => Promise<void>;
}

export const ProjectsPlmView: React.FC<ProjectsPlmViewProps> = ({
  lang,
  kits,
  storesParts,
  bomRevisions,
  onRefreshOps,
}) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [projects, setProjects] = useState<RdProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [titleEn, setTitleEn] = useState('');
  const [titleFa, setTitleFa] = useState('');
  const [clientName, setClientName] = useState('Kermani Medical');
  const [budgetToman, setBudgetToman] = useState(65000000);
  const [notice, setNotice] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    const res = await apiRequest<{ projects: RdProjectRecord[] }>('/api/projects', {
      method: 'GET',
    });
    if (res.ok && res.data) {
      setProjects(res.data.projects);
    }
    setLoading(false);
  }, [apiRequest]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await apiRequest<{ ok: boolean; code: string }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        titleEn,
        titleFa: titleFa || titleEn,
        clientName,
        budgetIrr: budgetToman * 10,
      }),
    });
    if (res.ok && res.data) {
      setTitleEn('');
      setTitleFa('');
      setNotice(
        isRtl
          ? `پروژه ${res.data.code} با ۵ فاز استاندارد ایجاد و تسک‌ها در To-Do فائز، منیب و کارن تزریق شدند.`
          : `Spawned R&D project ${res.data.code} with 5 engineering phases & auto-injected To-Dos.`
      );
      await loadProjects();
    }
  };

  const handleTaskStatus = async (taskId: string, status: RdTaskRecord['status']) => {
    const res = await apiRequest(`/api/projects/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadProjects();
  };

  const handleGraduate = async (proj: RdProjectRecord) => {
    setNotice(null);
    const res = await apiRequest<{ ok: boolean; kitCode: string }>(
      `/api/projects/${proj.id}/graduate`,
      { method: 'POST' }
    );
    if (res.ok && res.data) {
      setNotice(
        isRtl
          ? `پروژه ${proj.code} با یک کلیک به کیت تولیدی فعال ${res.data.kitCode} تبدیل شد!`
          : `1-Click Graduated ${proj.code} into active Production Kit ${res.data.kitCode}!`
      );
      await Promise.all([loadProjects(), onRefreshOps()]);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header & New R&D Project Spawner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateProject}
          className="lg:col-span-4 p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#ff7f41]" />
            <h2 className="font-display text-base font-bold text-[#fbfbfb]">
              {isRtl ? 'شروع پروژه جدید R&D (قالب ۵-فازه)' : 'Launch 5-Phase R&D Project'}
            </h2>
          </div>
          <p className="text-[11px] text-[#8f7e74]">
            {isRtl
              ? 'فازهای فریز مشخصات، شماتیک آلتیوم، PCB استاندارد IEC 61010-1، نمونه‌سازی و فریمور خودکار ساخته می‌شوند.'
              : 'Auto-creates Spec Freeze, Schematic, IEC 61010-1 PCB, Prototype & Firmware tasks and syncs To-Dos.'}
          </p>

          <div>
            <label className="block text-[11px] text-[#c8bcb4] mb-1">
              {isRtl ? 'عنوان انگلیسی پروژه' : 'Project Title (EN)'}
            </label>
            <input
              type="text"
              required
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder="e.g. Dual-Channel Refrigerated Centrifuge Controller"
              className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#c8bcb4] mb-1">
              {isRtl ? 'عنوان فارسی (اختیاری)' : 'Persian Title (Optional)'}
            </label>
            <input
              type="text"
              value={titleFa}
              onChange={(e) => setTitleFa(e.target.value)}
              placeholder="کنترلر سانتریفیوژ یخچال‌دار..."
              className="w-full bg-[#06070b] border border-white/15 rounded-sm px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'مشتری OEM' : 'VIP Client'}</label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#c8bcb4] mb-1">{isRtl ? 'بودجه (تومان)' : 'Budget (Toman)'}</label>
              <input
                type="number"
                min={5000000}
                step={5000000}
                value={budgetToman}
                onChange={(e) => setBudgetToman(Math.max(5000000, Number(e.target.value) || 5000000))}
                className="w-full bg-[#06070b] border border-white/15 rounded-sm px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isRtl ? 'ایجاد پروژه و تزریق تسک‌ها' : 'Spawn Project & Sync Tasks'}</span>
          </button>

          {notice && (
            <div className="p-3 rounded-sm bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
        </form>

        {/* Active R&D Projects & True Cost Rollup */}
        <div className="lg:col-span-8 space-y-4">
          {loading ? (
            <div className="p-6 text-center text-xs text-[#8f7e74]">Loading R&D PLM...</div>
          ) : (
            projects.map((proj) => {
              const totalSpentIrr = proj.partsConsumedIrr + proj.laborLoggedIrr;
              const burnPct = Math.min(100, Math.round((totalSpentIrr / Math.max(1, proj.budgetIrr)) * 100));
              return (
                <div
                  key={proj.id}
                  className="p-5 rounded-sm bg-[#0d0f16] border border-white/10 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#ff7f41]">{proj.code}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded-xs bg-purple-500/15 text-purple-300">
                          {proj.stage}
                        </span>
                        <span className="text-xs text-[#8f7e74]">· {proj.clientName}</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#fbfbfb] mt-1">
                        {isRtl ? proj.titleFa : proj.titleEn}
                      </h3>
                    </div>

                    {!proj.graduatedKitId ? (
                      <button
                        type="button"
                        onClick={() => handleGraduate(proj)}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'انتقال تک‌کلیکی به خط تولید' : '1-Click Graduate to Production'}</span>
                      </button>
                    ) : (
                      <span className="font-mono text-xs px-2.5 py-1 rounded-xs bg-emerald-500/15 text-emerald-300">
                        GRADUATED → {proj.graduatedKitId}
                      </span>
                    )}
                  </div>

                  {/* True R&D Cost Rollup Bar */}
                  <div className="p-3 rounded-sm bg-[#080a0f] border border-white/8 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-[#c8bcb4]">
                        {isRtl ? 'قطعات R&D:' : 'R&D Parts:'} {formatMoney(proj.partsConsumedIrr, 'TOMAN')} ·{' '}
                        {isRtl ? 'زمان مهندسی:' : 'Eng. Labor:'} {formatMoney(proj.laborLoggedIrr, 'TOMAN')}
                      </span>
                      <span className="text-[#ff7f41] font-bold">
                        {formatMoney(totalSpentIrr, 'TOMAN')} / {formatMoney(proj.budgetIrr, 'TOMAN')} ({burnPct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#121622] rounded-full overflow-hidden">
                      <div
                        className={`h-full ${burnPct > 85 ? 'bg-red-500' : 'bg-[#ff7f41]'}`}
                        style={{ width: `${burnPct}%` }}
                      />
                    </div>
                  </div>

                  {/* 5-Phase Kanban/Timeline Tasks */}
                  <div className="space-y-2">
                    {proj.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="p-2.5 rounded-xs bg-[#080a0f] border border-white/6 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-[#38bdf8]">{task.phase}</span>
                            <span className="font-semibold text-[#fbfbfb]">{task.title}</span>
                          </div>
                          <div className="text-[11px] text-[#8f7e74] flex items-center gap-2 mt-0.5 font-mono">
                            <span>{task.assigneeName}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {task.loggedHours}h / {task.estimatedHours}h
                            </span>
                          </div>
                        </div>
                        <select
                          value={task.status}
                          onChange={(e) =>
                            handleTaskStatus(task.id, e.target.value as RdTaskRecord['status'])
                          }
                          className="bg-[#121622] border border-white/12 rounded-xs px-2 py-1 text-[11px] font-mono text-white"
                        >
                          <option value="TODO">TODO</option>
                          <option value="IN_PROGRESS">IN_PROGRESS</option>
                          <option value="REVIEW">REVIEW</option>
                          <option value="DONE">DONE</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Embedded Altium CSV BOM Importer & Engineering Change Order (ECO) Archive */}
      <div className="pt-4 border-t border-white/10 space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#ff7f41]" />
          <h3 className="font-display text-base font-bold text-[#fbfbfb]">
            {isRtl ? 'ایمپورتر BOM آلتیوم و آرشیو نسخه‌های مهندسی (ECO)' : 'Altium Designer CSV BOM Importer & ECO Revision Archive'}
          </h3>
        </div>
        <AltiumImporter
          lang={lang}
          kits={kits}
          storesParts={storesParts}
          bomRevisions={bomRevisions}
          onImported={onRefreshOps}
        />
      </div>
    </div>
  );
};
