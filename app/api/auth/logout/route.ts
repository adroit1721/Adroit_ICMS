import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/server/mongodb';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  assertTrustedOrigin,
  clearSessionCookie,
  getSessionFromRequest,
} from '@/lib/server/security';

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (session) {
    try {
      const db = await getDb();
      await writeAuditLog(db, {
        req,
        session,
        action: 'auth.logout',
        targetType: session.portal,
        targetId: session.userId,
        summary: `${session.role} "${session.username}" signed out`,
      });
    } catch {
      // Logout must still succeed even if audit logging is unavailable
    }
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
