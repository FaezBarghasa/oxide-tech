import express from 'express';
import { db, getRuntimeIntegrationConfig } from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { dispatchOmnichannelAlert, type OmnichannelType } from '../sms.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

function isSafeImageUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function mountCommsRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // List recent omnichannel notifications + channel configuration readiness (no secrets exposed)
  router.get('/comms/notifications', requirePermission('ops:inventory'), (_req, res) => {
    const notifications = db
      .prepare('SELECT * FROM comms_notifications ORDER BY created_at DESC LIMIT 60')
      .all();

    const cfg = getRuntimeIntegrationConfig();
    res.json({
      notifications,
      channels: {
        SMS: Boolean(cfg.smsProviderUrl && cfg.smsApiKey),
        BALE: Boolean(cfg.baleWebhookUrl),
        TELEGRAM: Boolean(cfg.telegramBotToken && cfg.telegramChatId),
        WHATSAPP: Boolean(cfg.whatsappWebhookUrl),
      },
    });
  });

  // Trigger an omnichannel notification (Order Accepted, Day-4 Deposit Warning, Day-8 Balance, Dispatched)
  router.post('/comms/notify', requirePermission('ops:inventory'), async (req: AuthedRequest, res) => {
    const { channel, eventType, recipient, refEntityType, refEntityId, messageFa, messageEn } =
      (req.body || {}) as {
        channel?: OmnichannelType;
        eventType?: string;
        recipient?: string;
        refEntityType?: string;
        refEntityId?: string;
        messageFa?: string;
        messageEn?: string;
      };

    const validChannels: OmnichannelType[] = ['SMS', 'BALE', 'TELEGRAM', 'WHATSAPP'];
    if (!channel || !validChannels.includes(channel)) {
      res.status(400).json({ errorFa: 'کانال ارسال نامعتبر است.', errorEn: 'Invalid channel.' });
      return;
    }
    if (!recipient?.trim() || !messageFa?.trim() || !messageEn?.trim()) {
      res.status(400).json({
        errorFa: 'گیرنده و متن پیام (فارسی و انگلیسی) الزامی است.',
        errorEn: 'Recipient and bilingual message are required.',
      });
      return;
    }

    const result = await dispatchOmnichannelAlert({
      channel,
      recipient: recipient.trim(),
      messageFa: messageFa.trim(),
      messageEn: messageEn.trim(),
      eventType: (eventType || 'CUSTOM_ALERT').trim(),
    });

    const id = `MSG-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    const now = new Date().toISOString();
    const deliveryStatus = result.delivered ? 'DELIVERED' : result.sandboxMode ? 'SANDBOX' : 'FAILED';

    db.prepare(
      `INSERT INTO comms_notifications (
        id, channel, event_type, recipient, ref_entity_type, ref_entity_id,
        message_fa, message_en, delivery_status, provider_note, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      channel,
      (eventType || 'CUSTOM_ALERT').trim(),
      recipient.trim(),
      refEntityType?.trim() || null,
      refEntityId?.trim() || null,
      messageFa.trim(),
      messageEn.trim(),
      deliveryStatus,
      result.providerMessage,
      req.auth!.user.fullNameEn,
      now
    );

    oxideEventBus.emit('comms:sent', {
      entityId: id,
      actor: req.auth!.user.fullNameEn,
      summary: `${channel} -> ${recipient.trim()} (${deliveryStatus})`,
    });

    res.status(201).json({
      id,
      deliveryStatus,
      sandboxMode: result.sandboxMode,
      providerMessage: result.providerMessage,
    });
  });

  // List internal @mention comment & photo threads (Sales Orders, Work Orders, RMA tickets)
  router.get('/comms/threads', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'vip_client' || req.auth!.effectiveRole === 'visitor') {
      res.status(403).json({
        errorFa: 'دسترسی به گفتگوهای داخلی کارگاه مجاز نیست.',
        errorEn: 'Internal factory threads are restricted to staff.',
      });
      return;
    }

    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : null;
    const entityId = typeof req.query.entityId === 'string' ? req.query.entityId : null;

    let rows;
    if (entityType && entityId) {
      rows = db
        .prepare(
          'SELECT * FROM entity_threads WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT 80'
        )
        .all(entityType, entityId);
    } else if (entityType) {
      rows = db
        .prepare('SELECT * FROM entity_threads WHERE entity_type = ? ORDER BY created_at DESC LIMIT 80')
        .all(entityType);
    } else {
      rows = db.prepare('SELECT * FROM entity_threads ORDER BY created_at DESC LIMIT 80').all();
    }

    res.json({ threads: rows });
  });

  // Post internal @mention comment with optional burnt-board / QC photo URL
  router.post('/comms/threads', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.effectiveRole === 'vip_client' || req.auth!.effectiveRole === 'visitor') {
      res.status(403).json({ errorFa: 'مجاز نیست.', errorEn: 'Staff access required.' });
      return;
    }

    const { entityType, entityId, body, photoUrl } = (req.body || {}) as {
      entityType?: 'SALES_ORDER' | 'WORK_ORDER' | 'RMA';
      entityId?: string;
      body?: string;
      photoUrl?: string;
    };

    if (!entityType || !['SALES_ORDER', 'WORK_ORDER', 'RMA'].includes(entityType) || !entityId?.trim() || !body?.trim()) {
      res.status(400).json({
        errorFa: 'نوع پرونده، شناسه و متن یادداشت الزامی است.',
        errorEn: 'entityType, entityId, and comment body are required.',
      });
      return;
    }
    if (!isSafeImageUrl(photoUrl)) {
      res.status(400).json({
        errorFa: 'آدرس تصویر معتبر نیست (فقط HTTP/HTTPS یا مسیر نسبی).',
        errorEn: 'Invalid photo URL (only http/https or relative path allowed).',
      });
      return;
    }

    const mentionMatches = body.match(/@[a-zA-Z0-9_]+/g) || [];
    const mentions = Array.from(new Set(mentionMatches.map((m) => m.toLowerCase())));
    const id = `THR-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO entity_threads (id, entity_type, entity_id, author_id, author_name, mentions_json, body, photo_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      entityType,
      entityId.trim(),
      req.auth!.user.id,
      req.auth!.user.fullNameEn,
      JSON.stringify(mentions),
      body.trim(),
      photoUrl?.trim() || null,
      now
    );

    // Auto-inject To-Do for mentioned internal staff members
    for (const m of mentions) {
      const uname = m.slice(1);
      const targetUser = db
        .prepare('SELECT id FROM users WHERE lower(username) = ?')
        .get(uname) as { id: string } | undefined;
      if (targetUser && targetUser.id !== req.auth!.user.id) {
        db.prepare(
          `INSERT INTO todos (id, user_id, title, description, source_type, source_ref_id, priority, status, due_date, created_at)
           VALUES (?, ?, ?, ?, 'MENTION', ?, 'HIGH', 'TODO', ?, ?)`
        ).run(
          `TD-MNT-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
          targetUser.id,
          `Mention on ${entityType} #${entityId.trim()} by ${req.auth!.user.fullNameEn}`,
          body.trim().slice(0, 180),
          entityId.trim(),
          now,
          now
        );
      }
    }

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `ثبت یادداشت داخلی روی ${entityType} ${entityId.trim()}`,
      actionEn: `Posted internal thread comment on ${entityType} ${entityId.trim()}`,
      target: entityId.trim(),
      after: { id, mentions, hasPhoto: Boolean(photoUrl) },
    });

    oxideEventBus.emit('thread:comment', {
      entityId: entityId.trim(),
      actor: req.auth!.user.fullNameEn,
      summary: body.trim().slice(0, 80),
    });

    res.status(201).json({ id, mentions, createdAt: now });
  });
}
