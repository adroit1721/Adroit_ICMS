import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import { StoredStudent, ensureSettingsDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { writeAuditLog } from '@/lib/server/audit-log';
import { getSmsGatewayStatus, sendSmsBatch } from '@/lib/server/sms-gateway';
import { SmsLog, StudentInvoice } from '@/lib/types';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager'])) {
    return NextResponse.json(
      { error: 'Admin or Institute Manager authorization required.' },
      { status: 403 }
    );
  }
  try {
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    return NextResponse.json({
      ok: true,
      gateway: getSmsGatewayStatus(settings.smsConfig),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to inspect SMS gateway status.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager'])) {
    return NextResponse.json(
      { error: 'Admin or Institute Manager authorization required.' },
      { status: 403 }
    );
  }

  const rl = await checkRateLimitDistributed(`sms-send:${getClientIp(req)}:${session?.userId}`, 15, 10 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSeconds);
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      action?: 'test' | 'broadcast';
      phone?: string;
      targetGroup?: string;
      message?: string;
    };

    const message = String(body.message || '').trim();
    if (!message || message.length > 640) {
      return NextResponse.json(
        { error: 'SMS message body is required (max 640 characters).' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    const nowIso = new Date().toISOString();

    if (body.action === 'test') {
      const phone = String(body.phone || '').trim();
      if (!phone) {
        return NextResponse.json({ error: 'Test mobile number is required.' }, { status: 400 });
      }
      const result = await sendSmsBatch(settings.smsConfig, [phone], message);
      const log: SmsLog = {
        id: `sms-${crypto.randomBytes(6).toString('hex')}`,
        recipientGroup: `Test SMS (${phone})`,
        recipientCount: result.attemptedCount || 1,
        message,
        sentAt: nowIso.replace('T', ' ').slice(0, 16),
        status: result.status,
        provider: result.provider,
        deliveredCount: result.deliveredCount,
        failedCount: result.failedCount,
        ...(result.errorSummary ? { errorSummary: result.errorSummary } : {}),
      };
      await db.collection<SmsLog>(COLLECTIONS.SMS_LOGS).insertOne(log);
      await writeAuditLog(db, {
        req,
        session,
        action: 'sms.test_send',
        targetType: 'sms_log',
        targetId: log.id,
        summary: `Sent test SMS via ${result.provider} (${result.status})`,
        metadata: { provider: result.provider, status: result.status },
      });
      const syncVersion = await bumpSyncVersion(db, 'sms_logs');
      return NextResponse.json({ ok: true, log, result, syncVersion });
    }

    // Broadcast mode: resolve real deduplicated recipient mobile numbers on the server
    const targetGroup = String(body.targetGroup || 'ALL_GUARDIANS').trim();
    const studentsCol = db.collection<StoredStudent>(COLLECTIONS.STUDENTS);
    let label = 'All Active Student Guardians';
    let targetStudents: StoredStudent[] = [];

    if (targetGroup === 'ALL_GUARDIANS') {
      targetStudents = await studentsCol
        .find({ status: 'Active' }, { projection: { phone: 1, fatherPhone: 1, guardianPhone: 1 } })
        .toArray();
    } else if (targetGroup === 'UNPAID_FEES') {
      label = 'Unpaid Fee Defaulters';
      const unpaidInvoices = await db
        .collection<StudentInvoice>(COLLECTIONS.INVOICES)
        .find({ status: { $ne: 'Paid' } }, { projection: { studentId: 1 } })
        .toArray();
      const ids = Array.from(new Set(unpaidInvoices.map((i) => i.studentId).filter(Boolean)));
      targetStudents =
        ids.length > 0
          ? await studentsCol
              .find(
                { id: { $in: ids } },
                { projection: { phone: 1, fatherPhone: 1, guardianPhone: 1 } }
              )
              .toArray()
          : [];
    } else {
      label = `${targetGroup} Guardians`;
      targetStudents = await studentsCol
        .find(
          { status: 'Active', className: targetGroup },
          { projection: { phone: 1, fatherPhone: 1, guardianPhone: 1 } }
        )
        .toArray();
    }

    const phones = targetStudents
      .map((s) => s.guardianPhone || s.fatherPhone || s.phone || '')
      .filter(Boolean);

    const result = await sendSmsBatch(settings.smsConfig, phones, message);
    const log: SmsLog = {
      id: `sms-${crypto.randomBytes(6).toString('hex')}`,
      recipientGroup: label,
      recipientCount: result.attemptedCount || phones.length,
      message,
      sentAt: nowIso.replace('T', ' ').slice(0, 16),
      status: result.status,
      provider: result.provider,
      deliveredCount: result.deliveredCount,
      failedCount: result.failedCount,
      ...(result.errorSummary ? { errorSummary: result.errorSummary } : {}),
    };

    await db.collection<SmsLog>(COLLECTIONS.SMS_LOGS).insertOne(log);
    await writeAuditLog(db, {
      req,
      session,
      action: 'sms.broadcast',
      targetType: 'sms_log',
      targetId: log.id,
      summary: `SMS broadcast to "${label}" (${result.deliveredCount}/${result.attemptedCount} delivered, status: ${result.status})`,
      metadata: {
        targetGroup: label,
        provider: result.provider,
        status: result.status,
        attemptedCount: result.attemptedCount,
        deliveredCount: result.deliveredCount,
        failedCount: result.failedCount,
      },
    });
    const syncVersion = await bumpSyncVersion(db, 'sms_logs');

    return NextResponse.json({ ok: true, log, result, syncVersion });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'SMS dispatch failed.' },
      { status: 500 }
    );
  }
}
