import type { UserRole } from '../../src/types/auth.ts';
import { insertAuditLog } from '../db.ts';

export function recordImmutableDiffAudit(params: {
  actorName: string;
  actorRole: UserRole;
  actionFa: string;
  actionEn: string;
  target: string;
  severity?: 'info' | 'warning' | 'critical';
  ipAddress?: string;
  before?: unknown;
  after?: unknown;
}) {
  let diffJson: string | undefined;
  if (params.before !== undefined || params.after !== undefined) {
    diffJson = JSON.stringify({
      before: params.before ?? null,
      after: params.after ?? null,
    });
  }

  return insertAuditLog({
    actorName: params.actorName,
    actorRole: params.actorRole,
    actionFa: params.actionFa,
    actionEn: params.actionEn,
    target: params.target,
    severity: params.severity ?? 'info',
    ipAddress: params.ipAddress,
    diffJson,
  });
}
