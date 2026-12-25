import express from 'express';
import { db } from '../db.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

export function mountSopRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // List interactive Visual SOPs & PCB pinout diagrams (all authenticated internal staff)
  router.get('/sops', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'visitor' || req.auth!.effectiveRole === 'vip_client') {
      res.status(403).json({ errorFa: 'دسترسی به مستندات خط تولید مجاز نیست.', errorEn: 'SOP access restricted to internal staff.' });
      return;
    }

    const rows = db.prepare('SELECT * FROM visual_sops ORDER BY code ASC').all() as unknown as Array<{
      id: string;
      code: string;
      station: string;
      target_roles_json: string;
      title_fa: string;
      title_en: string;
      summary_fa: string;
      summary_en: string;
      steps_json: string;
      pinouts_json: string;
      safety_params_json: string;
      updated_by: string;
      updated_at: string;
    }>;

    const sops = rows.map((r) => ({
      id: r.id,
      code: r.code,
      station: r.station,
      targetRoles: JSON.parse(r.target_roles_json || '[]'),
      titleFa: r.title_fa,
      titleEn: r.title_en,
      summaryFa: r.summary_fa,
      summaryEn: r.summary_en,
      steps: JSON.parse(r.steps_json || '[]'),
      pinouts: JSON.parse(r.pinouts_json || '[]'),
      safetyParams: JSON.parse(r.safety_params_json || '{}'),
      updatedBy: r.updated_by,
      updatedAt: r.updated_at,
    }));

    res.json({ sops });
  });

  // Create or update a Visual SOP guide (Operations / Admin)
  router.post('/sops', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const { code, station, targetRoles, titleFa, titleEn, summaryFa, summaryEn, steps, pinouts, safetyParams } =
      (req.body || {}) as {
        code?: string;
        station?: string;
        targetRoles?: string[];
        titleFa?: string;
        titleEn?: string;
        summaryFa?: string;
        summaryEn?: string;
        steps?: Array<{ step: number; titleFa: string; titleEn: string; critical: boolean }>;
        pinouts?: Array<{ pin: string; signal: string; color: string; note: string }>;
        safetyParams?: Record<string, string>;
      };

    if (!code?.trim() || !titleFa?.trim() || !titleEn?.trim()) {
      res.status(400).json({
        errorFa: 'کد SOP و عنوان فارسی/انگلیسی الزامی است.',
        errorEn: 'SOP code and bilingual titles are required.',
      });
      return;
    }

    const now = new Date().toISOString();
    const id = `SOP-${Date.now().toString().slice(-5)}`;
    db.prepare(
      `INSERT INTO visual_sops (
        id, code, station, target_roles_json, title_fa, title_en, summary_fa, summary_en,
        steps_json, pinouts_json, safety_params_json, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        station = excluded.station,
        target_roles_json = excluded.target_roles_json,
        title_fa = excluded.title_fa,
        title_en = excluded.title_en,
        summary_fa = excluded.summary_fa,
        summary_en = excluded.summary_en,
        steps_json = excluded.steps_json,
        pinouts_json = excluded.pinouts_json,
        safety_params_json = excluded.safety_params_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at`
    ).run(
      id,
      code.trim().toUpperCase(),
      station?.trim() || 'WS-PICK-PLACE',
      JSON.stringify(Array.isArray(targetRoles) ? targetRoles : ['Fatemeh', 'Marjan']),
      titleFa.trim(),
      titleEn.trim(),
      summaryFa?.trim() || titleFa.trim(),
      summaryEn?.trim() || titleEn.trim(),
      JSON.stringify(Array.isArray(steps) ? steps : []),
      JSON.stringify(Array.isArray(pinouts) ? pinouts : []),
      JSON.stringify(safetyParams || {}),
      req.auth!.user.fullNameEn,
      now
    );

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `انتشار دستورالعمل تصویری ${code.trim().toUpperCase()}`,
      actionEn: `Published Visual SOP ${code.trim().toUpperCase()}`,
      target: code.trim().toUpperCase(),
    });

    res.status(201).json({ ok: true, code: code.trim().toUpperCase() });
  });
}
