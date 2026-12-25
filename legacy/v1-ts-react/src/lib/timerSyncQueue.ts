export interface QueuedTimerEvent {
  clientEventId: string;
  workOrderId: string;
  action: 'start' | 'pause' | 'complete' | 'scrap';
  durationSec: number;
  unitsCompleted: number;
  notes?: string;
  queuedAt: string;
}

const TIMER_QUEUE_KEY = 'oxide_workshop_timer_queue_v1';

export function getQueuedTimerEvents(): QueuedTimerEvent[] {
  try {
    const raw = localStorage.getItem(TIMER_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueTimerEvent(event: QueuedTimerEvent): QueuedTimerEvent[] {
  const existing = getQueuedTimerEvents();
  const next = [...existing, event];
  try {
    localStorage.setItem(TIMER_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage limits
  }
  return next;
}

export function clearSyncedTimerEvents(syncedIds: string[]): QueuedTimerEvent[] {
  const idSet = new Set(syncedIds);
  const remaining = getQueuedTimerEvents().filter((ev) => !idSet.has(ev.clientEventId));
  try {
    localStorage.setItem(TIMER_QUEUE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
  return remaining;
}
