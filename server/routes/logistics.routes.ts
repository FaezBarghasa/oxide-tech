import express from 'express';
import { db } from '../db.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { dispatchOmnichannelAlert } from '../sms.ts';
import { escapeSqlLike } from '../securityMiddleware.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

function isSafePhotoUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  const t = url.trim();
  if (!t) return true;
  if (t.startsWith('/')) return !t.startsWith('//');
  try {
    const parsed = new URL(t);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function mountLogisticsRoutes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // Staff see all shipments; VIP clients see only their own company shipments
  router.get('/logistics/shipments', requireAuth, (req: AuthedRequest, res) => {
    const role = req.auth!.effectiveRole;
    if (role === 'visitor') {
      res.status(403).json({ errorFa: 'دسترسی مجاز نیست.', errorEn: 'Access denied.' });
      return;
    }

    if (role === 'vip_client') {
      // Strict tenant isolation: match shipments linked to this VIP user's own production orders,
      // plus exact/escaped non-empty company name match (immune to % / _ LIKE wildcard injection)
      const rawKey = req.auth!.user.fullNameEn.split('(')[0].trim();
      const safeKey = rawKey.length >= 3 ? escapeSqlLike(rawKey) : '';
      const shipments = safeKey
        ? db
            .prepare(
              `SELECT DISTINCT s.*
               FROM shipments s
               LEFT JOIN production_orders o ON o.id = s.order_id
               WHERE o.client_user_id = ?
                  OR (o.client_user_id IS NULL AND s.client_name LIKE ? ESCAPE '\\')
               ORDER BY s.dispatched_at DESC`
            )
            .all(req.auth!.user.id, `%${safeKey}%`)
        : db
            .prepare(
              `SELECT DISTINCT s.*
               FROM shipments s
               JOIN production_orders o ON o.id = s.order_id
               WHERE o.client_user_id = ?
               ORDER BY s.dispatched_at DESC`
            )
            .all(req.auth!.user.id);
      res.json({ shipments });
      return;
    }

    const shipments = db.prepare('SELECT * FROM shipments ORDER BY dispatched_at DESC LIMIT 100').all();
    res.json({ shipments });
  });

  // Create waybill / shipment (Tipax, Chapar, Barbari Freight, Tehran Peyk) & trigger SMS alert
  router.post('/logistics/shipments', requirePermission('ops:inventory'), async (req: AuthedRequest, res) => {
    const { orderId, clientName, carrier, trackingCode, boxCount, destinationCity, notes, notifyRecipient } =
      (req.body || {}) as {
        orderId?: string;
        clientName?: string;
        carrier?: 'TIPAX' | 'CHAPAR' | 'BARBARI' | 'TEHRAN_PEYK';
        trackingCode?: string;
        boxCount?: number;
        destinationCity?: string;
        notes?: string;
        notifyRecipient?: string;
      };

    const validCarriers = ['TIPAX', 'CHAPAR', 'BARBARI', 'TEHRAN_PEYK'];
    if (
      !orderId?.trim() ||
      !clientName?.trim() ||
      !carrier ||
      !validCarriers.includes(carrier) ||
      !trackingCode?.trim() ||
      !destinationCity?.trim()
    ) {
      res.status(400).json({
        errorFa: 'شناسه سفارش، مشتری، باربری، کد رهگیری و شهر مقصد الزامی است.',
        errorEn: 'orderId, clientName, carrier, trackingCode, and destinationCity are required.',
      });
      return;
    }

    const boxes = Math.max(1, Math.min(500, Math.round(Number(boxCount) || 1)));
    const id = `SHP-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO shipments (
        id, order_id, client_name, carrier, tracking_code, box_count, destination_city,
        status, delivery_photo_url, notes, dispatched_at, delivered_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DISPATCHED', NULL, ?, ?, NULL, ?)`
    ).run(
      id,
      orderId.trim(),
      clientName.trim(),
      carrier,
      trackingCode.trim(),
      boxes,
      destinationCity.trim(),
      notes?.trim() || null,
      now,
      req.auth!.user.fullNameEn
    );

    const msgFa = `مرسوله ${orderId.trim()} با ${carrier} ارسال شد. کد رهگیری: ${trackingCode.trim()} (${boxes} کارتن به ${destinationCity.trim()})`;
    const msgEn = `Order ${orderId.trim()} dispatched via ${carrier}. Tracking: ${trackingCode.trim()} (${boxes} boxes to ${destinationCity.trim()}).`;

    const recipient = notifyRecipient?.trim() || clientName.trim();
    const smsRes = await dispatchOmnichannelAlert({
      channel: 'SMS',
      recipient,
      messageFa: msgFa,
      messageEn: msgEn,
      eventType: 'DISPATCHED_WAYBILL',
    });

    db.prepare(
      `INSERT INTO comms_notifications (
        id, channel, event_type, recipient, ref_entity_type, ref_entity_id,
        message_fa, message_en, delivery_status, provider_note, created_by, created_at
      ) VALUES (?, 'SMS', 'DISPATCHED_WAYBILL', ?, 'SALES_ORDER', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `MSG-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
      recipient,
      orderId.trim(),
      msgFa,
      msgEn,
      smsRes.delivered ? 'DELIVERED' : smsRes.sandboxMode ? 'SANDBOX' : 'FAILED',
      smsRes.providerMessage,
      req.auth!.user.fullNameEn,
      now
    );

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `ثبت بارنامه ${carrier} (${trackingCode.trim()}) برای سفارش ${orderId.trim()}`,
      actionEn: `Dispatched ${carrier} waybill ${trackingCode.trim()} for ${orderId.trim()}`,
      target: id,
      after: { orderId, carrier, trackingCode, boxes, destinationCity },
    });

    oxideEventBus.emit('order:shipped', {
      entityId: orderId.trim(),
      actor: req.auth!.user.fullNameEn,
      summary: `${carrier} #${trackingCode.trim()}`,
    });

    res.status(201).json({ id, status: 'DISPATCHED', smsSandbox: smsRes.sandboxMode });
  });

  // Update shipment status or attach delivery confirmation photo
  router.patch('/logistics/shipments/:id', requirePermission('ops:inventory'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM shipments WHERE id = ?').get(id) as
      | { id: string; status: string; delivery_photo_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ errorFa: 'مرسوله یافت نشد.', errorEn: 'Shipment not found.' });
      return;
    }

    const { status, deliveryPhotoUrl, notes } = (req.body || {}) as {
      status?: 'PACKING' | 'DISPATCHED' | 'IN_TRANSIT' | 'DELIVERED';
      deliveryPhotoUrl?: string;
      notes?: string;
    };

    const validStatuses = ['PACKING', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED'];
    const nextStatus = status && validStatuses.includes(status) ? status : existing.status;
    if (!isSafePhotoUrl(deliveryPhotoUrl)) {
      res.status(400).json({ errorFa: 'آدرس عکس تحویل نامعتبر است.', errorEn: 'Invalid delivery photo URL.' });
      return;
    }

    const deliveredAt = nextStatus === 'DELIVERED' ? new Date().toISOString() : null;
    db.prepare(
      `UPDATE shipments
       SET status = ?, delivery_photo_url = COALESCE(?, delivery_photo_url),
           notes = COALESCE(?, notes), delivered_at = COALESCE(?, delivered_at)
       WHERE id = ?`
    ).run(nextStatus, deliveryPhotoUrl?.trim() || null, notes?.trim() || null, deliveredAt, id);

    recordImmutableDiffAudit({
      actorName: req.auth!.user.fullNameEn,
      actorRole: req.auth!.effectiveRole,
      actionFa: `بروزرسانی وضعیت مرسوله ${id} به ${nextStatus}`,
      actionEn: `Updated shipment ${id} to ${nextStatus}`,
      target: id,
      before: { status: existing.status },
      after: { status: nextStatus, deliveryPhotoUrl: deliveryPhotoUrl || existing.delivery_photo_url },
    });

    res.json({ ok: true, id, status: nextStatus });
  });
}
