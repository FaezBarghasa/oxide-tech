import { db } from './connection.ts';
import type { AuditLogEntry } from '../../src/types/auth.ts';

export function insertAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): AuditLogEntry {
  const record: AuditLogEntry = {
    ...entry,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action_fa, action_en, target, severity, ip_address, diff_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.id,
    record.timestamp,
    record.actorName,
    record.actorRole,
    record.actionFa,
    record.actionEn,
    record.target,
    record.severity,
    record.ipAddress ?? null,
    record.diffJson ?? null
  );

  return record;
}
