import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Archive,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { BomRevision, IndustrialKit, StoresPart } from '../../types/auth';

interface AltiumImporterProps {
  lang: 'fa' | 'en';
  kits: IndustrialKit[];
  storesParts: StoresPart[];
  bomRevisions: BomRevision[];
  onImported: () => Promise<void>;
}

interface ParsedBomRow {
  comment: string;
  designator: string;
  footprint: string;
  quantity: number;
  matchedPartCode: string | null;
  storesStock: number | null;
}

const SAMPLE_ALTIUM_CSV = `Comment,Designator,Footprint,Quantity
STM32H743VIT6,"U1",LQFP-100,1
BT139-800,"Q1,Q2,Q3",TO-220,3
SHT45-AD1B,"U4",DFN-4,1
RES_10K_1%,"R1,R4,R7,R9",0805,4
CAP_100nF_50V,"C1,C2,C5,C8,C10,C11",0805,6
MEANWELL_IRMP20,"PS1",DIP-MODULE,1`;

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const AltiumImporter: React.FC<AltiumImporterProps> = ({
  lang,
  kits,
  storesParts,
  bomRevisions,
  onImported,
}) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [selectedKitId, setSelectedKitId] = useState<string>(kits[0]?.id || 'kit-laminar-01');
  const [revision, setRevision] = useState('Rev 5.0');
  const [firmwareNotes, setFirmwareNotes] = useState(
    'Rust no_std Embassy v0.6 · DMA SPI3 enabled · Watchdog 500ms'
  );
  const [parsedRows, setParsedRows] = useState<ParsedBomRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const matchStoresPart = (comment: string): StoresPart | undefined => {
    const norm = comment.trim().toUpperCase();
    return storesParts.find(
      (p) =>
        p.partCode.toUpperCase() === norm ||
        norm.includes(p.partCode.toUpperCase()) ||
        p.partCode.toUpperCase().includes(norm)
    );
  };

  const parseCsvText = (csvText: string, sourceName: string) => {
    setStatusMsg(null);
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      setStatusMsg({
        ok: false,
        text: isRtl ? 'فایل CSV معتبر نیست یا سطر داده ندارد.' : 'CSV file has no BOM rows.',
      });
      return;
    }

    const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idxComment = headers.findIndex((h) => h.includes('comment') || h.includes('part'));
    const idxDesignator = headers.findIndex((h) => h.includes('designator'));
    const idxFootprint = headers.findIndex((h) => h.includes('footprint'));
    const idxQty = headers.findIndex((h) => h.includes('qty') || h.includes('quantity'));

    const rows: ParsedBomRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      const comment = cols[idxComment >= 0 ? idxComment : 0] || '';
      if (!comment) continue;
      const designator = cols[idxDesignator >= 0 ? idxDesignator : 1] || `U${i}`;
      const footprint = cols[idxFootprint >= 0 ? idxFootprint : 2] || 'SMD';
      const qtyRaw = Number(cols[idxQty >= 0 ? idxQty : 3]);
      const quantity = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;

      const matched = matchStoresPart(comment);
      rows.push({
        comment,
        designator,
        footprint,
        quantity,
        matchedPartCode: matched ? matched.partCode : null,
        storesStock: matched ? matched.stockQty : null,
      });
    }

    setParsedRows(rows);
    setFileName(sourceName);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    parseCsvText(text, file.name);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedRows.length === 0) return;

    setSubmitting(true);
    setStatusMsg(null);
    const res = await apiRequest<{ ok: boolean; revisionId: string; matchedCount: number }>(
      '/api/ops/bom/import',
      {
        method: 'POST',
        body: JSON.stringify({
          kitId: selectedKitId,
          revision,
          firmwareNotes,
          items: parsedRows.map((r) => ({
            comment: r.comment,
            designator: r.designator,
            footprint: r.footprint,
            quantity: r.quantity,
          })),
        }),
      }
    );
    setSubmitting(false);

    if (!res.ok || !res.data) {
      setStatusMsg({
        ok: false,
        text: isRtl ? res.errorFa || 'خطا در ثبت BOM' : res.errorEn || 'BOM import failed',
      });
      return;
    }

    setStatusMsg({
      ok: true,
      text: isRtl
        ? `نسخه ${revision} فعال شد (${res.data.matchedCount} قطعه با انبار Stores تطبیق یافت و نسخه قبلی بایگانی شد).`
        : `Activated ${revision} (${res.data.matchedCount} parts matched in Stores; previous revision archived read-only).`,
    });
    setParsedRows([]);
    setFileName(null);
    await onImported();
  };

  return (
    <div className="space-y-6">
      {/* 1-Click Dropzone + Form */}
      <form
        onSubmit={handleImportSubmit}
        className="p-5 rounded-sm bg-[#0d0f16] border border-[#ff7f41]/30 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#ff7f41]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#fbfbfb]">
                {isRtl
                  ? 'ایمپورتر تک‌کلیکی BOM آلتیوم دیزاینر (CSV)'
                  : '1-Click Altium Designer CSV BOM Importer'}
              </h2>
              <p className="text-xs text-[#8f7e74]">
                {isRtl
                  ? 'فایل .csv خروجی Altium را رها کنید تا Comment، Designator، Footprint و تعداد با انبار Stores تطبیق یابد.'
                  : 'Drop an Altium BOM .csv file to parse Comment, Designator, Footprint & Quantity and archive prior PCB revisions.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => parseCsvText(SAMPLE_ALTIUM_CSV, 'Laminar_Main_Rev5.csv')}
            className="px-3 py-1.5 bg-[#151924] hover:bg-[#1d2232] border border-[#ff7f41]/35 text-[#ff7f41] text-xs font-semibold rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isRtl ? 'بارگذاری نمونه Altium CSV' : 'Load Sample Altium CSV'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
              {isRtl ? 'کیت / برد هدف' : 'Target Hardware Kit'}
            </label>
            <select
              value={selectedKitId}
              onChange={(e) => setSelectedKitId(e.target.value)}
              className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
            >
              {kits.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.code} — {isRtl ? k.nameFa : k.nameEn} ({k.bomRevision})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
              {isRtl ? 'برچسب نسخه PCB جدید' : 'New BOM Revision Label'}
            </label>
            <input
              type="text"
              required
              value={revision}
              onChange={(e) => setRevision(e.target.value)}
              dir="ltr"
              className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs font-mono text-white focus:outline-none dir-ltr"
              placeholder="Rev 5.0"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#c8bcb4] mb-1">
              {isRtl ? 'یادداشت متنی فریمور (Firmware Notes)' : 'Firmware Description Note'}
            </label>
            <input
              type="text"
              value={firmwareNotes}
              onChange={(e) => setFirmwareNotes(e.target.value)}
              className="w-full bg-[#06070b] border border-white/15 focus:border-[#ff7f41] rounded-sm px-3 py-2 text-xs text-white focus:outline-none"
              placeholder="Rust no_std notes..."
            />
          </div>
        </div>

        {/* Drag & Drop Target */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0] || null;
            void handleFileChange(dropped);
          }}
          className={`block border-2 border-dashed rounded-sm p-6 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-[#ff7f41] bg-[#c1552c]/10'
              : 'border-white/15 hover:border-[#ff7f41]/60 bg-[#080a0f]'
          }`}
        >
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
          />
          <Upload className="w-7 h-7 text-[#ff7f41] mx-auto mb-2" />
          <div className="text-xs font-semibold text-[#fbfbfb]">
            {fileName
              ? `${fileName} (${parsedRows.length} rows parsed)`
              : isRtl
              ? 'فایل Altium BOM (.csv) را اینجا بکشید و رها کنید یا کلیک نمایید'
              : 'Drag & drop Altium Designer BOM .csv here, or click to browse'}
          </div>
          <div className="text-[11px] font-mono text-[#8f7e74] mt-1">
            Columns: Comment, Designator (R1, C4, U1), Footprint (0805, TO-220), Quantity
          </div>
        </label>

        {statusMsg && (
          <div
            className={`p-3 rounded-sm text-xs flex items-start gap-2 border ${
              statusMsg.ok
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                : 'bg-red-500/12 border-red-500/35 text-red-300'
            }`}
          >
            {statusMsg.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Parsed Preview Table */}
        {parsedRows.length > 0 && (
          <div className="space-y-3">
            <div className="overflow-x-auto border border-white/10 rounded-sm">
              <table className="w-full text-xs">
                <thead className="bg-[#11141e] text-[#8f7e74]">
                  <tr>
                    <th className="py-2 px-3 text-start">Comment</th>
                    <th className="py-2 px-3 text-start">Designator</th>
                    <th className="py-2 px-3 text-start">Footprint</th>
                    <th className="py-2 px-3 text-start">Qty</th>
                    <th className="py-2 px-3 text-start">
                      {isRtl ? 'تطبیق انبار Stores' : 'Stores Match'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6 bg-[#06070b]">
                  {parsedRows.map((row, idx) => (
                    <tr key={`${row.comment}-${idx}`}>
                      <td className="py-2 px-3 font-mono text-[#fbfbfb]">{row.comment}</td>
                      <td className="py-2 px-3 font-mono text-[#c8bcb4]">{row.designator}</td>
                      <td className="py-2 px-3 font-mono text-[#8f7e74]">{row.footprint}</td>
                      <td className="py-2 px-3 font-mono text-[#ff7f41]">{row.quantity}</td>
                      <td className="py-2 px-3 font-mono">
                        {row.matchedPartCode ? (
                          <span className="text-emerald-400">
                            ✓ {row.matchedPartCode} ({row.storesStock} pcs)
                          </span>
                        ) : (
                          <span className="text-amber-400">
                            {isRtl ? 'قطعه جدید (بدون رکورد انبار)' : 'Unmatched (new store item)'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-[#c1552c] hover:bg-[#d9531e] text-white text-xs font-bold rounded-sm cursor-pointer"
            >
              {submitting
                ? isRtl
                  ? 'در حال فعال‌سازی BOM...'
                  : 'Activating BOM...'
                : isRtl
                ? `تایید و فعال‌سازی ${revision} (بایگانی نسخه قبل)`
                : `Activate ${revision} & Archive Previous BOM`}
            </button>
          </div>
        )}
      </form>

      {/* Active & Read-Only Archived BOM Revisions */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#fbfbfb]">
          <Archive className="w-4 h-4 text-[#ff7f41]" />
          <span>
            {isRtl ? 'نسخه‌های BOM فعال و آرشیوهای خواندنی قبلی' : 'Active & Archived Read-Only BOM Revisions'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {bomRevisions.map((rev) => (
            <div
              key={rev.id}
              className={`p-4 rounded-sm border space-y-3 ${
                rev.isActive
                  ? 'bg-[#0d1018] border-emerald-500/40'
                  : 'bg-[#090b10] border-white/8 opacity-85'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-bold text-[#ff7f41]">
                    {rev.kitNameEn} · {rev.revision}
                  </div>
                  <div className="text-[11px] text-[#8f7e74]">
                    {rev.importedBy} · {new Date(rev.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-xs font-mono text-[10px] font-bold ${
                    rev.isActive
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-white/10 text-[#8f7e74]'
                  }`}
                >
                  {rev.isActive ? 'ACTIVE BOM' : 'READ-ONLY ARCHIVE'}
                </span>
              </div>

              <div className="p-2.5 rounded-xs bg-[#06070b] border border-white/6 text-[11px] text-[#c8bcb4] font-mono">
                {rev.firmwareNotes}
              </div>

              <div className="space-y-1 max-h-40 overflow-y-auto text-[11px] font-mono">
                {rev.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-1 border-b border-white/5 last:border-none"
                  >
                    <span className="text-[#fbfbfb] truncate">
                      {item.comment} <span className="text-[#8f7e74]">({item.designator})</span>
                    </span>
                    <span className="text-[#ff7f41] shrink-0">
                      ×{item.quantity} · {item.footprint}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
