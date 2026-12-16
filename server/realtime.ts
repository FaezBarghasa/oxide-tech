import crypto from 'node:crypto';
import type { Response } from 'express';

interface SseClient {
  id: string;
  userId: string;
  res: Response;
}

const MAX_CONNECTIONS_PER_USER = 5;
const clients = new Map<string, SseClient>();

export function registerSseClient(userId: string, res: Response): string {
  // Enforce per-user SSE connection cap to prevent connection exhaustion
  const userClients = Array.from(clients.values()).filter((c) => c.userId === userId);
  while (userClients.length >= MAX_CONNECTIONS_PER_USER) {
    const oldest = userClients.shift();
    if (oldest) {
      clients.delete(oldest.id);
      try {
        oldest.res.end();
      } catch {
        // ignore closed stream
      }
    }
  }

  const id = `sse-${crypto.randomBytes(12).toString('hex')}`;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.set(id, { id, userId, res });
  res.write(`event: connected\ndata: ${JSON.stringify({ id, ts: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
      clients.delete(id);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(id);
  });

  return id;
}

export function broadcastRealtimeEvent(event: string, payload: unknown) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [id, client] of clients.entries()) {
    try {
      client.res.write(data);
    } catch {
      clients.delete(id);
    }
  }
}
