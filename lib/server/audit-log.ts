import crypto from 'node:crypto';
import { Db } from 'mongodb';
import { NextRequest } from 'next/server';
import { COLLECTIONS } from './mongodb';
import { getClientIp } from './rate-limit';
import { VerifiedSession } from './security';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorPortal: 'admin' | 'teacher' | 'student' | 'anonymous';
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType?: string;
  targetId?: string;
  summary: string;
  ip: string;
  metadata?: Record<string, string | number | boolean | null>;
}

const SENSITIVE_META_KEY_PATTERN = /(pass|pin|secret|token|hash|key|credential|signature)/i;

function sanitizeMetadata(
  raw?: Record<string, unknown>
): Record<string, string | number | boolean | null> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SENSITIVE_META_KEY_PATTERN.test(k)) continue;
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = typeof v === 'string' ? v.slice(0, 240) : v;
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export async function writeAuditLog(
  db: Db,
  params: {
    req?: NextRequest;
    session?: VerifiedSession | null;
    action: string;
    targetType?: string;
    targetId?: string;
    summary: string;
    actorOverride?: {
      portal: 'admin' | 'teacher' | 'student' | 'anonymous';
      id: string;
      name: string;
      role: string;
    };
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    const actorPortal = params.actorOverride?.portal ?? params.session?.portal ?? 'anonymous';
    const actorId = params.actorOverride?.id ?? params.session?.userId ?? 'anonymous';
    const actorName = params.actorOverride?.name ?? params.session?.username ?? 'Anonymous';
    const actorRole = params.actorOverride?.role ?? params.session?.role ?? 'Guest';

    const doc: AuditLogEntry = {
      id: `aud-${crypto.randomBytes(8).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actorPortal,
      actorId,
      actorName,
      actorRole,
      action: params.action,
      ...(params.targetType ? { targetType: params.targetType } : {}),
      ...(params.targetId ? { targetId: params.targetId } : {}),
      summary: params.summary.slice(0, 400),
      ip: params.req ? getClientIp(params.req) : 'server',
      ...(params.metadata ? { metadata: sanitizeMetadata(params.metadata) } : {}),
    };

    // Append-only write: audit entries are never updated or deleted through application routes.
    await db.collection<AuditLogEntry>(COLLECTIONS.AUDIT_LOGS).insertOne(doc);
  } catch (err) {
    console.error('[audit-log] Failed to record audit entry:', err);
  }
}
