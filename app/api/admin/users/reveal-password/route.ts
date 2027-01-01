import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import {
  assertTrustedOrigin,
  decryptAdminSecret,
  getSessionFromRequest,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { enrichAdminSessionFromDb, StoredAdminUser } from '@/lib/server/erp-repository';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { writeAuditLog } from '@/lib/server/audit-log';

export const dynamic = 'force-dynamic';

/**
 * Super-Admin-only on-demand endpoint to reveal an administrative account's
 * encrypted vault password. Never returned in bulk list endpoints.
 */
export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin.' }, { status: 403 });
  }

  const session = getSessionFromRequest(req);
  if (!session || session.portal !== 'admin') {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const rl = await checkRateLimitDistributed(`admin-reveal-pw:${session.userId}:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSeconds, 'Too many password reveal requests.');
  }

  try {
    const raw = await req.json().catch(() => null);
    const body = sanitizeMongoInput(raw || {}) as { userId?: unknown };
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!userId) {
      return NextResponse.json({ error: 'Account ID is required.' }, { status: 400 });
    }

    const db = await getDb();
    const liveSession = await enrichAdminSessionFromDb(db, session);
    if (!liveSession || liveSession.role !== 'Admin') {
      return NextResponse.json(
        { error: 'Only the Super Admin can view staff passwords.' },
        { status: 403 }
      );
    }

    const target = await db
      .collection<StoredAdminUser>(COLLECTIONS.ADMIN_USERS)
      .findOne({ id: userId });
    if (!target) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    const plainPassword = decryptAdminSecret(target.passwordEnc);
    if (!plainPassword) {
      return NextResponse.json(
        {
          error:
            'No viewable password saved yet for this account. Update or reset the password once (or sign in once) to enable reveal.',
        },
        { status: 404 }
      );
    }

    await writeAuditLog(db, {
      req,
      session: liveSession,
      action: 'admin_user.password_revealed',
      targetType: 'admin_user',
      targetId: target.id,
      summary: `Super Admin "${liveSession.username}" viewed password for "${target.username}"`,
    });

    return NextResponse.json(
      { ok: true, password: plainPassword },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not retrieve password.' },
      { status: 500 }
    );
  }
}
