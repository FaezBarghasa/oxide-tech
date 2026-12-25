import { EventEmitter } from 'node:events';
import { broadcastRealtimeEvent } from '../realtime.ts';
import {
  isSurrealReady,
  onSurrealLiveEvent,
  surrealPublishEvent,
  type SurrealLiveEventMessage,
} from '../db/surreal.ts';

export type OxideEventName =
  | 'todo:created'
  | 'todo:updated'
  | 'timer:started'
  | 'timer:stopped'
  | 'stock:moved'
  | 'stock:low_threshold'
  | 'order:created'
  | 'order:sla_warning'
  | 'order:sla_enforced'
  | 'order:shipped'
  | 'pricing:proposal_created'
  | 'pricing:approved'
  | 'rma:logged'
  | 'rfq:submitted'
  | 'calibration:due'
  | 'test_jig:logged'
  | 'iot:alert'
  | 'comms:sent'
  | 'thread:comment'
  | 'system:settings_updated'
  | 'accounting:check_updated'
  | 'crm:quote_converted'
  | 'mes:lot_created'
  | 'mes:step_advanced'
  | 'mes:andon_triggered';

export interface OxideEventPayload {
  entityId?: string;
  actor?: string;
  summary?: string;
  meta?: Record<string, unknown>;
  timestamp?: string;
}

/**
 * Oxide-OS Real-Time Event Bus backed by SurrealDB Live Queries (`LIVE SELECT` on `oxide_events`).
 * Replaces Redis Pub/Sub: events persist in SurrealDB and fan out via Live Queries to connected
 * SSE streams and internal listeners across both embedded SurrealKV and multi-node SurrealDB clusters.
 */
class OxideEventBus {
  private emitter = new EventEmitter();
  private bridgedLive = false;

  constructor() {
    this.emitter.setMaxListeners(50);
    this.attachSurrealLiveBridge();
  }

  private attachSurrealLiveBridge() {
    if (this.bridgedLive) return;
    this.bridgedLive = true;
    onSurrealLiveEvent((msg: SurrealLiveEventMessage) => {
      const eventName = msg.event as OxideEventName;
      const payload: OxideEventPayload & { event: string; recordId?: string } = {
        event: msg.event,
        entityId: msg.entityId,
        actor: msg.actor,
        summary: msg.summary,
        meta: msg.meta,
        timestamp: msg.timestamp,
        recordId: msg.recordId,
      };
      this.emitter.emit(eventName, payload);
      broadcastRealtimeEvent(msg.event.replace(':', '_'), payload);
    });
  }

  emit(event: OxideEventName, payload: OxideEventPayload) {
    const enriched = {
      ...payload,
      event,
      timestamp: payload.timestamp || new Date().toISOString(),
    };

    if (isSurrealReady()) {
      // Publish into SurrealDB `oxide_events` -> triggers Live Query fan-out (replaces Redis PUBLISH)
      void surrealPublishEvent(event, enriched).catch((err) => {
        console.error('[SurrealDB EventBus Publish Error]', err);
        this.emitter.emit(event, enriched);
        broadcastRealtimeEvent(event.replace(':', '_'), enriched);
      });
      return;
    }

    // Immediate local fallback only before SurrealDB engine finishes boot handshake
    this.emitter.emit(event, enriched);
    broadcastRealtimeEvent(event.replace(':', '_'), enriched);
  }

  on(event: OxideEventName, listener: (payload: OxideEventPayload) => void) {
    this.emitter.on(event, listener);
  }
}

export const oxideEventBus = new OxideEventBus();
