import type { Router } from 'express';
import { db, insertAuditLog } from '../db.ts';
import { sanitizeHostHeader, sanitizeProtoHeader } from '../securityMiddleware.ts';
import type {
  AuthedRequest,
  RequireAuthMiddleware,
  RequirePermissionMiddleware,
} from './types.ts';

function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function isSafeMediaUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function mountCmsRoutes(
  router: Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // ------------------------------------------------------------------
  // PHASE 7: HEADLESS BILINGUAL CMS STUDIO & AUTO-SEO ENGINE
  // ------------------------------------------------------------------
  // Public endpoint for oxide-tech.com 3D Showcase, Blog & Specs (published only)
  router.get('/cms/public', (_req, res) => {
    const entries = db
      .prepare(
        `SELECT id, slug, entry_type AS entryType,
                title_fa AS titleFa, title_en AS titleEn,
                excerpt_fa AS excerptFa, excerpt_en AS excerptEn,
                body_fa AS bodyFa, body_en AS bodyEn,
                seo_title AS seoTitle, seo_description AS seoDescription,
                media_url AS mediaUrl, status, updated_by AS updatedBy, updated_at AS updatedAt
         FROM cms_entries
         WHERE status = 'published'
         ORDER BY updated_at DESC`
      )
      .all();

    res.json({ entries });
  });

  // Auto-generated XML Sitemap (SEO)
  router.get('/cms/sitemap.xml', (req, res) => {
    const host =
      sanitizeHostHeader(req.get('x-forwarded-host')) ||
      sanitizeHostHeader(req.get('host')) ||
      'oxide-tech.com';
    const proto = sanitizeProtoHeader(req.get('x-forwarded-proto') || req.protocol);
    const baseUrl = `${proto}://${host}`;
    const published = db
      .prepare("SELECT slug, entry_type, updated_at FROM cms_entries WHERE status = 'published' ORDER BY updated_at DESC")
      .all() as unknown as Array<{ slug: string; entry_type: string; updated_at: string }>;

    const urls = [
      { loc: `${baseUrl}/`, lastmod: new Date().toISOString().slice(0, 10), priority: '1.0' },
      ...published.map((item) => ({
        loc: `${baseUrl}/${item.entry_type === 'blog' ? 'blog/' : item.entry_type === 'product_spec' ? 'kits/' : ''}${encodeURIComponent(item.slug)}`,
        lastmod: (item.updated_at || new Date().toISOString()).slice(0, 10),
        priority: item.entry_type === 'product_spec' ? '0.9' : '0.8',
      })),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  // Authenticated CMS Studio CRUD (Operations + Super Admin)
  router.get('/cms/entries', requireAuth, requirePermission('ops:inventory'), (_req, res) => {
    const entries = db
      .prepare(
        `SELECT id, slug, entry_type AS entryType,
                title_fa AS titleFa, title_en AS titleEn,
                excerpt_fa AS excerptFa, excerpt_en AS excerptEn,
                body_fa AS bodyFa, body_en AS bodyEn,
                seo_title AS seoTitle, seo_description AS seoDescription,
                media_url AS mediaUrl, status, updated_by AS updatedBy, updated_at AS updatedAt
         FROM cms_entries
         ORDER BY updated_at DESC`
      )
      .all();

    res.json({ entries });
  });

  router.post(
    '/cms/entries',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const rawSlug = typeof req.body?.slug === 'string' ? req.body.slug : '';
      const entryType =
        req.body?.entryType === 'blog' || req.body?.entryType === 'product_spec'
          ? req.body.entryType
          : 'page';
      const titleFa = typeof req.body?.titleFa === 'string' ? req.body.titleFa.trim() : '';
      const titleEn = typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : '';
      const excerptFa = typeof req.body?.excerptFa === 'string' ? req.body.excerptFa.trim() : null;
      const excerptEn = typeof req.body?.excerptEn === 'string' ? req.body.excerptEn.trim() : null;
      const bodyFa = typeof req.body?.bodyFa === 'string' ? req.body.bodyFa.trim() : '';
      const bodyEn = typeof req.body?.bodyEn === 'string' ? req.body.bodyEn.trim() : '';
      const seoTitle = typeof req.body?.seoTitle === 'string' ? req.body.seoTitle.trim() : null;
      const seoDescription =
        typeof req.body?.seoDescription === 'string' ? req.body.seoDescription.trim() : null;
      const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
      const status = req.body?.status === 'draft' ? 'draft' : 'published';

      const slug = sanitizeSlug(rawSlug || titleEn || `entry-${Date.now()}`);
      if (!slug || (!titleFa && !titleEn) || (!bodyFa && !bodyEn)) {
        res.status(400).json({
          errorFa: 'اسلاگ، عنوان و متن محتوا الزامی است.',
          errorEn: 'Slug, title, and content body are required.',
        });
        return;
      }

      if (mediaUrl && !isSafeMediaUrl(mediaUrl)) {
        res.status(400).json({
          errorFa: 'آدرس تصویر باید مسیر محلی (/) یا https:// باشد.',
          errorEn: 'Media URL must be a relative path (/) or https:// URL.',
        });
        return;
      }

      const conflict = db.prepare('SELECT id FROM cms_entries WHERE slug = ?').get(slug);
      if (conflict) {
        res.status(409).json({ errorFa: 'این اسلاگ قبلاً ثبت شده است.', errorEn: 'Slug already exists.' });
        return;
      }

      const id = `CMS-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO cms_entries (
          id, slug, entry_type, title_fa, title_en, excerpt_fa, excerpt_en,
          body_fa, body_en, seo_title, seo_description, media_url, status, updated_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        slug,
        entryType,
        titleFa || titleEn,
        titleEn || titleFa,
        excerptFa,
        excerptEn,
        bodyFa || bodyEn,
        bodyEn || bodyFa,
        seoTitle || `${titleEn || titleFa} | Oxide Tech`,
        seoDescription || excerptEn || excerptFa,
        mediaUrl || null,
        status,
        auth.user.fullNameEn,
        now
      );

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ایجاد محتوای CMS دوزبانه (${slug} · ${status})`,
        actionEn: `Published bilingual CMS entry /${slug} (${entryType}, ${status})`,
        target: `cms/${slug}`,
        severity: 'info',
        ipAddress: req.ip,
      });

      res.status(201).json({ ok: true, id, slug });
    }
  );

  router.patch(
    '/cms/entries/:id',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const existing = db.prepare('SELECT * FROM cms_entries WHERE id = ?').get(id) as
        | Record<string, string | null>
        | undefined;
      if (!existing) {
        res.status(404).json({ errorFa: 'محتوا یافت نشد.', errorEn: 'CMS entry not found.' });
        return;
      }

      const mediaUrl =
        typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : existing.media_url || '';
      if (mediaUrl && !isSafeMediaUrl(mediaUrl)) {
        res.status(400).json({
          errorFa: 'آدرس تصویر نامعتبر است.',
          errorEn: 'Invalid media URL.',
        });
        return;
      }

      const status =
        req.body?.status === 'draft' || req.body?.status === 'published'
          ? req.body.status
          : existing.status;

      db.prepare(
        `UPDATE cms_entries
         SET title_fa = ?, title_en = ?, excerpt_fa = ?, excerpt_en = ?,
             body_fa = ?, body_en = ?, seo_title = ?, seo_description = ?,
             media_url = ?, status = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        typeof req.body?.titleFa === 'string' ? req.body.titleFa.trim() : existing.title_fa,
        typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : existing.title_en,
        typeof req.body?.excerptFa === 'string' ? req.body.excerptFa.trim() : existing.excerpt_fa,
        typeof req.body?.excerptEn === 'string' ? req.body.excerptEn.trim() : existing.excerpt_en,
        typeof req.body?.bodyFa === 'string' ? req.body.bodyFa.trim() : existing.body_fa,
        typeof req.body?.bodyEn === 'string' ? req.body.bodyEn.trim() : existing.body_en,
        typeof req.body?.seoTitle === 'string' ? req.body.seoTitle.trim() : existing.seo_title,
        typeof req.body?.seoDescription === 'string'
          ? req.body.seoDescription.trim()
          : existing.seo_description,
        mediaUrl || null,
        status,
        auth.user.fullNameEn,
        new Date().toISOString(),
        id
      );

      res.json({ ok: true });
    }
  );

  router.delete(
    '/cms/entries/:id',
    requireAuth,
    requirePermission('ops:inventory'),
    (req: AuthedRequest, res) => {
      const id = String(req.params.id);
      db.prepare('DELETE FROM cms_entries WHERE id = ?').run(id);
      res.json({ ok: true });
    }
  );
}
