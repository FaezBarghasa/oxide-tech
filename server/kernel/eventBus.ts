import { EventEmitter } from 'node:events';
import { broadcastRealtimeEvent } from '../realtime.ts';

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

class OxideEventBus {
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  emit(event: OxideEventName, payload: OxideEventPayload) {
    const enriched = {
      ...payload,
      event,
      timestamp: payload.timestamp || new Date().toISOString(),
    };
    this.emitter.emit(event, enriched);
    // Bridge to SSE live stream so connected clients update in real time
    broadcastRealtimeEvent(event.replace(':', '_'), enriched);
  }

  on(event: OxideEventName, listener: (payload: OxideEventPayload) => void) {
    this.emitter.on(event, listener);
  }
}

export const oxideEventBus = new OxideEventBus();
