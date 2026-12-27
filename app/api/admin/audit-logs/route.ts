import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { getSessionFromRequest, hasAdminRole } from '@/lib/server/security';
import { AuditLogEntry } from '@/lib/server/audit-log';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin'])) {
    return NextResponse.json(
      { error: 'Only Super Admin accounts can view audit logs.' },
      { status: 403 }
    );
  }

  try {
    const url = req.nextUrl;
    const rawLimit = parseInt(url.searchParams.get('limit') || '100', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 100;
    const actionFilter = (url.searchParams.get('action') || '').trim();
    const actorFilter = (url.searchParams.get('actorId') || '').trim();

    const query: Record<string, string> = {};
    if (actionFilter) query.action = actionFilter;
    if (actorFilter) query.actorId = actorFilter;

    const db = await getDb();
    const docs = await db
      .collection<AuditLogEntry>(COLLECTIONS.AUDIT_LOGS)
      .find(query, { projection: { _id: 0 } })
      .sort({ timestamp: -1 })
      .limit(limit)
      .toArray();

    return NextResponse.json({
      ok: true,
      count: docs.length,
      logs: docs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load audit logs.' },
      { status: 500 }
    );
  }
}
