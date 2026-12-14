import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Globe,
  Plus,
  Trash2,
  CheckCircle2,
  Eye,
  Code2,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { CmsEntryRecord } from '../../types/auth';

interface CmsStudioViewProps {
  lang: 'fa' | 'en';
}

export const CmsStudioView: React.FC<CmsStudioViewProps> = ({ lang }) => {
  const isRtl = lang === 'fa';
  const { apiRequest } = useAuth();

  const [entries, setEntries] = useState<CmsEntryRecord[]>([]);
  const [selected, setSelected] = useState<CmsEntryRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [slug, setSlug] = useState('');
  const [entryType, setEntryType] = useState<'page' | 'blog' | 'product_spec'>('blog');
  const [titleFa, setTitleFa] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [excerptFa, setExcerptFa] = useState('');
  const [excerptEn, setExcerptEn] = useState('');
  const [bodyFa, setBodyFa] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [status, setStatus] = useState<'published' | 'draft'>('published');

  const loadEntries = useCallback(async () => {
    const res = await apiRequest<{ entries: CmsEntryRecord[] }>('/api/cms/entries', { method: 'GET' });
    if (res.ok && res.data) {
      setEntries(res.data.entries);
    } else if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در دریافت محتوا' : res.errorEn || 'Failed to load CMS entries.');
    }
  }, [apiRequest, isRtl]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const populateForm = (entry: CmsEntryRecord | null) => {
    setSelected(entry);
    setCreating(!entry);
    if (entry) {
      setSlug(entry.slug);
      setEntryType(entry.entryType);
      setTitleFa(entry.titleFa);
      setTitleEn(entry.titleEn);
      setExcerptFa(entry.excerptFa || '');
      setExcerptEn(entry.excerptEn || '');
      setBodyFa(entry.bodyFa);
      setBodyEn(entry.bodyEn);
      setSeoTitle(entry.seoTitle || '');
      setSeoDescription(entry.seoDescription || '');
      setMediaUrl(entry.mediaUrl || '');
      setStatus(entry.status);
    } else {
      setSlug('');
      setEntryType('blog');
      setTitleFa('');
      setTitleEn('');
      setExcerptFa('');
      setExcerptEn('');
      setBodyFa('');
      setBodyEn('');
      setSeoTitle('');
      setSeoDescription('');
      setMediaUrl('');
      setStatus('published');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (selected && !creating) {
      const res = await apiRequest(`/api/cms/entries/${encodeURIComponent(selected.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          titleFa,
          titleEn,
          excerptFa,
          excerptEn,
          bodyFa,
          bodyEn,
          seoTitle,
          seoDescription,
          mediaUrl,
          status,
        }),
      });
      if (!res.ok) {
        setError(isRtl ? res.errorFa || 'خطا در ذخیره محتوا' : res.errorEn || 'Failed to save CMS entry.');
        return;
      }
      setFeedback(
        isRtl
          ? `محتوای /${selected.slug} بروزرسانی و در نقشه سایت SEO همگام‌سازی شد.`
          : `Updated /${selected.slug} and synced with /api/cms/sitemap.xml.`
      );
    } else {
      const res = await apiRequest<{ ok: boolean; slug: string }>('/api/cms/entries', {
        method: 'POST',
        body: JSON.stringify({
          slug,
          entryType,
          titleFa,
          titleEn,
          excerptFa,
          excerptEn,
          bodyFa,
          bodyEn,
          seoTitle,
          seoDescription,
          mediaUrl,
          status,
        }),
      });
      if (!res.ok || !res.data) {
        setError(isRtl ? res.errorFa || 'خطا در ثبت محتوا' : res.errorEn || 'Failed to create CMS entry.');
        return;
      }
      setFeedback(
        isRtl
          ? `محتوای جدید /${res.data.slug} منتشر شد.`
          : `Created bilingual CMS entry /${res.data.slug}.`
      );
    }
    setCreating(false);
    await loadEntries();
  };

  const handleDelete = async (id: string) => {
    setError(null);
    const res = await apiRequest(`/api/cms/entries/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) {
      setError(isRtl ? res.errorFa || 'خطا در حذف' : res.errorEn || 'Delete failed.');
      return;
    }
    if (selected?.id === id) setSelected(null);
    await loadEntries();
  };

  const jsonLdPreview = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@type': entryType === 'product_spec' ? 'Product' : 'TechArticle',
      name: seoTitle || titleEn || titleFa || 'Oxide Tech Industrial Controller',
      description: seoDescription || excerptEn || excerptFa || '',
      inLanguage: ['fa-IR', 'en-US'],
      publisher: { '@type': 'Organization', name: 'Oxide Tech Engineering' },
    },
    null,
    2
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0c0e14] p-4">
        <div>
          <div className="flex items-center gap-2 text-[#ff7f41] font-mono text-xs uppercase tracking-wider">
            <Globe className="w-4 h-4" />
            <span>PHASE 7 · HEADLESS BILINGUAL CMS & AUTO-SEO STUDIO</span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            {isRtl
              ? 'استودیو مدیریت محتوای دوزبانه (FA/EN)، مقالات مهندسی و SEO خودکار'
              : 'Headless Bilingual CMS (FA/EN), 3D Specs & Auto-SEO Studio'}
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-0.5">
            Public Feed: /api/cms/public · Auto Sitemap: /api/cms/sitemap.xml
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/cms/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-mono text-slate-200 hover:bg-white/10"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#ff7f41]" />
            <span>sitemap.xml</span>
          </a>
          <button
            type="button"
            onClick={() => populateForm(null)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isRtl ? 'محتوای دوزبانه جدید' : 'New CMS Entry'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-2.5">
          {entries.map((entry) => (
            <div
              key={entry.id}
              onClick={() => populateForm(entry)}
              className={`cursor-pointer rounded-xl border p-3.5 transition ${
                selected?.id === entry.id && !creating
                  ? 'border-[#ff7f41] bg-[#ff7f41]/10'
                  : 'border-white/10 bg-[#0c0e14] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#ff7f41]">
                  {entry.entryType.toUpperCase()}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    entry.status === 'published'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {entry.status.toUpperCase()}
                </span>
              </div>
              <div className="mt-1.5 text-sm font-bold text-white">
                {isRtl ? entry.titleFa : entry.titleEn}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">/{entry.slug}</div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                <span>{entry.updatedBy}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDelete(entry.id);
                  }}
                  className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#0c0e14] p-4">
          {!selected && !creating ? (
            <div className="py-16 text-center text-slate-400 space-y-2">
              <FileText className="w-8 h-8 mx-auto text-slate-600" />
              <p className="text-sm">
                {isRtl
                  ? 'یک صفحه یا مقاله را از لیست انتخاب کنید یا محتوای دوزبانه جدید بسازید.'
                  : 'Select a CMS entry from the list or create a new bilingual page/blog post.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="text-xs text-slate-300">
                  Slug (URL)
                  <input
                    type="text"
                    required
                    disabled={Boolean(selected && !creating)}
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="iec-61010-creepage-guide"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white disabled:opacity-60"
                  />
                </label>
                <label className="text-xs text-slate-300">
                  {isRtl ? 'نوع محتوا' : 'Entry Type'}
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as 'page' | 'blog' | 'product_spec')}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                  >
                    <option value="blog">Engineering Blog</option>
                    <option value="product_spec">3D Product Spec</option>
                    <option value="page">Showcase Page</option>
                  </select>
                </label>
                <label className="text-xs text-slate-300">
                  {isRtl ? 'وضعیت انتشار' : 'Publish Status'}
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'published' | 'draft')}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                  >
                    <option value="published">Published (Live in SEO Sitemap)</option>
                    <option value="draft">Draft (Internal Preview Only)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="text-xs text-slate-300">
                  عنوان فارسی (FA Title)
                  <input
                    type="text"
                    required
                    dir="rtl"
                    value={titleFa}
                    onChange={(e) => setTitleFa(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="text-xs text-slate-300">
                  English Title (EN Title)
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="text-xs text-slate-300">
                  متن فارسی (FA Body)
                  <textarea
                    rows={4}
                    required
                    dir="rtl"
                    value={bodyFa}
                    onChange={(e) => setBodyFa(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] p-2.5 text-xs text-white"
                  />
                </label>
                <label className="text-xs text-slate-300">
                  English Body (EN Body)
                  <textarea
                    rows={4}
                    required
                    dir="ltr"
                    value={bodyEn}
                    onChange={(e) => setBodyEn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] p-2.5 text-xs text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="text-xs text-slate-300">
                  SEO Title
                  <input
                    type="text"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="text-xs text-slate-300">
                  SEO Meta Description
                  <input
                    type="text"
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="text-xs text-slate-300">
                  Media URL (/... or https://)
                  <input
                    type="text"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="/pwa-512x512.png"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#06070b] px-3 py-2 text-xs font-mono text-white"
                  />
                </label>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#06070b] p-3">
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#ff7f41] mb-1.5">
                  <Code2 className="w-3.5 h-3.5" />
                  <span>AUTO-SEO SCHEMA.ORG JSON-LD PREVIEW</span>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                  {jsonLdPreview}
                </pre>
              </div>

              <div className="flex items-center justify-end gap-2">
                <a
                  href="/api/cms/public"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:text-white"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>JSON Feed</span>
                </a>
                <button
                  type="submit"
                  className="rounded-lg bg-[#c1552c] hover:bg-[#ff7f41] px-5 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  {isRtl ? 'ذخیره و انتشار در وب‌سایت' : 'Save & Sync to Public Showcase'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
