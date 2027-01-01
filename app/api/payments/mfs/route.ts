import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc, stripMongoDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  getServerMfsCapabilities,
  initiateGatewayCheckout,
} from '@/lib/server/payment-gateway';
import { finalizeAdmissionOrReAdmission } from '@/lib/server/admission-billing-service';
import { StudentInvoice } from '@/lib/types';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    const isStaff = hasAdminRole(session, ['Admin', 'Accountant', 'Institute Manager']);
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    const capabilities = getServerMfsCapabilities();

    if (!isStaff) {
      // Public/student view: expose only capabilities and public merchant wallet numbers
      return NextResponse.json({
        ok: true,
        capabilities,
        mfsConfig: {
          defaultMonthlyFee: settings.mfsConfig.defaultMonthlyFee,
          onlineCheckoutMode: settings.mfsConfig.onlineCheckoutMode,
          bkash: {
            enabled: settings.mfsConfig.bkash.enabled,
            merchantNumber: settings.mfsConfig.bkash.merchantNumber,
            mode: settings.mfsConfig.bkash.mode,
          },
          nagad: {
            enabled: settings.mfsConfig.nagad.enabled,
            merchantNumber: settings.mfsConfig.nagad.merchantNumber,
            mode: settings.mfsConfig.nagad.mode,
          },
          rocket: {
            enabled: settings.mfsConfig.rocket.enabled,
            merchantNumber: settings.mfsConfig.rocket.merchantNumber,
            mode: settings.mfsConfig.rocket.mode,
          },
        },
        autoFeeReceiptSms: settings.smsConfig.autoFeeReceiptSms,
      });
    }

    return NextResponse.json({
      ok: true,
      capabilities,
      mfsConfig: settings.mfsConfig,
      autoFeeReceiptSms: settings.smsConfig.autoFeeReceiptSms,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to inspect MFS capabilities' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  }

  const rl = await checkRateLimitDistributed(`mfs-api:${getClientIp(req)}`, 25, 10 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSeconds);
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as {
      action?: string;
      channel?: 'bKash' | 'Nagad' | 'Rocket' | 'SSLCommerz' | 'Cash';
      applicationId?: string;
      invoiceId?: string;
      trxId?: string;
      amount?: number;
    };

    const capabilities = getServerMfsCapabilities();
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);

    if (body.action === 'capabilities') {
      return NextResponse.json({ ok: true, capabilities });
    }

    if (body.action === 'initiate') {
      const ch = body.channel || 'bKash';
      const session = getSessionFromRequest(req);
      const isFinanceStaff = hasAdminRole(session, ['Admin', 'Accountant']);

      let invoiceDoc: StudentInvoice | null = null;
      if (body.invoiceId) {
        const rawInv = await db
          .collection<StudentInvoice>(COLLECTIONS.INVOICES)
          .findOne({ id: String(body.invoiceId) });
        if (!rawInv) {
          return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 });
        }
        invoiceDoc = stripMongoDoc(rawInv as unknown as Record<string, unknown>) as unknown as StudentInvoice;
        const ownsInvoice = session?.portal === 'student' && session.userId === invoiceDoc.studentId;
        if (!isFinanceStaff && !ownsInvoice) {
          return NextResponse.json({ error: 'Not authorized for this invoice.' }, { status: 403 });
        }
      }

      const dueAmount = invoiceDoc
        ? Math.max(0, invoiceDoc.totalPayable - (invoiceDoc.paidAmount || 0))
        : Number(body.amount || 0);

      if (invoiceDoc && (!Number.isFinite(dueAmount) || dueAmount <= 0)) {
        return NextResponse.json({ error: 'This invoice is already paid.' }, { status: 409 });
      }

      const origin =
        process.env.APP_URL?.trim() ||
        `${req.headers.get('x-forwarded-proto') || 'https'}://${
          req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000'
        }`;

      const initRes = await initiateGatewayCheckout(settings.mfsConfig, {
        channel: ch,
        amount: dueAmount > 0 ? dueAmount : settings.mfsConfig.defaultMonthlyFee || 0,
        invoiceId: invoiceDoc?.id || String(body.applicationId || ''),
        invoiceNo: invoiceDoc?.invoiceNo || String(body.applicationId || `FEE-${Date.now()}`),
        customerName: invoiceDoc?.studentName || 'Student',
        callbackBaseUrl: origin,
      });

      if (!initRes.ok) {
        return NextResponse.json(
          { ok: false, mode: initRes.mode, error: initRes.error || initRes.message },
          { status: 502 }
        );
      }

      return NextResponse.json(initRes);
    }

    if (body.action === 'verify-and-settle') {
      const session = getSessionFromRequest(req);
      if (!hasAdminRole(session, ['Admin', 'Accountant'])) {
        return NextResponse.json(
          { error: 'Admin or Accountant verification required.' },
          { status: 403 }
        );
      }
      if (!body.applicationId) {
        return NextResponse.json({ error: 'applicationId is required.' }, { status: 400 });
      }
      const res = await finalizeAdmissionOrReAdmission(db, {
        applicationId: body.applicationId,
        verifiedBy: session?.username || 'Admin',
        markPaid: true,
        paymentChannel: body.channel === 'SSLCommerz' ? 'bKash' : body.channel,
        trxId: body.trxId,
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error || 'Failed to settle payment.' },
          { status: res.status || 400 }
        );
      }
      await writeAuditLog(db, {
        req,
        session,
        action: 'admission.verify_payment',
        targetType: 'admission',
        targetId: body.applicationId,
        summary: `Verified admission fee payment via ${body.channel || 'manual'} for application ${body.applicationId}`,
        metadata: { channel: body.channel || 'manual', trxId: body.trxId || '' },
      });
      return NextResponse.json(res);
    }

    return NextResponse.json({ error: 'Unsupported MFS action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'MFS adapter error' },
      { status: 500 }
    );
  }
}
