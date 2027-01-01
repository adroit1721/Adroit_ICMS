import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  executeBkashPayment,
  settleVerifiedInvoicePayment,
  validateSslCommerzTransaction,
  verifyPaymentWebhookSignature,
} from '@/lib/server/payment-gateway';
import {
  isWebhookRequestIpAllowed,
  verifyJanataPaySignature,
} from '@/lib/server/payment-adapters';
import { getClientIp } from '@/lib/server/rate-limit';
import { StudentInvoice } from '@/lib/types';

function redirectToPortal(req: NextRequest, status: 'success' | 'failed' | 'cancelled', reason?: string) {
  const base =
    process.env.APP_URL?.trim() ||
    `${req.headers.get('x-forwarded-proto') || 'https'}://${
      req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000'
    }`;
  const url = new URL('/student/portal', base);
  url.searchParams.set('payment', status);
  if (reason) url.searchParams.set('reason', reason.slice(0, 120));
  return NextResponse.redirect(url);
}

/**
 * Browser return callback handler for bKash Tokenized Checkout & SSLCommerz redirects.
 * Never trusts query-string status alone; always confirms payment server-to-server.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const provider = (sp.get('provider') || '').toLowerCase();
  const status = (sp.get('status') || '').toLowerCase();
  const invoiceId = (sp.get('invoiceId') || '').trim();

  if (status === 'cancel' || status === 'cancelled') {
    return redirectToPortal(req, 'cancelled');
  }

  try {
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);

    if (provider === 'bkash') {
      const paymentID = (sp.get('paymentID') || '').trim();
      if (!paymentID || !invoiceId || status !== 'success') {
        return redirectToPortal(req, 'failed', 'Payment was not completed');
      }
      const exec = await executeBkashPayment(settings.mfsConfig, paymentID);
      if (!exec.ok || !exec.trxID || !exec.amount) {
        return redirectToPortal(req, 'failed', exec.error || 'bKash verification failed');
      }
      const settled = await settleVerifiedInvoicePayment(db, {
        invoiceId,
        amount: exec.amount,
        method: 'bKash',
        transactionId: exec.trxID,
        verifiedBy: 'bKash Gateway',
      });
      if (!settled.ok) {
        return redirectToPortal(req, 'failed', settled.error || 'Invoice settlement failed');
      }
      return redirectToPortal(req, 'success');
    }

    return redirectToPortal(req, 'failed', 'Unsupported payment callback provider');
  } catch {
    return redirectToPortal(req, 'failed', 'Payment verification error');
  }
}

/**
 * Server-to-server webhook & IPN endpoint:
 * - SSLCommerz IPN (form-encoded containing val_id -> verified via SSLCommerz validation API)
 * - Generic signed JSON webhook (requires valid x-webhook-signature HMAC-SHA256)
 */
export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';
  const db = await getDb();
  const clientIp = getClientIp(req);
  const queryProvider = (req.nextUrl.searchParams.get('provider') || '').trim().toLowerCase();

  try {
    // SSLCommerz IPN / success POST
    if (contentType.includes('application/x-www-form-urlencoded')) {
      if (!isWebhookRequestIpAllowed(clientIp, 'sslcommerz')) {
        await writeAuditLog(db, {
          req,
          action: 'payment.webhook_rejected',
          targetType: 'payment_webhook',
          targetId: 'sslcommerz-ip',
          summary: `Rejected SSLCommerz IPN from non-allowlisted IP: ${clientIp}`,
        });
        return NextResponse.json({ error: 'IP address not allowlisted.' }, { status: 403 });
      }
      const rawText = await req.text();
      const params = new URLSearchParams(rawText);
      const valId = (params.get('val_id') || '').trim();
      const status = (params.get('status') || '').toUpperCase();
      if (status === 'CANCELLED') {
        return redirectToPortal(req, 'cancelled');
      }
      if (!valId) {
        return NextResponse.json({ error: 'Missing SSLCommerz val_id.' }, { status: 400 });
      }
      const check = await validateSslCommerzTransaction(valId);
      if (!check.ok || !check.invoiceId || !check.tranId || !check.amount) {
        await writeAuditLog(db, {
          req,
          action: 'payment.webhook_rejected',
          targetType: 'payment_webhook',
          targetId: valId,
          summary: `Rejected SSLCommerz callback: ${check.error || 'invalid transaction'}`,
        });
        return NextResponse.json({ error: check.error || 'Invalid transaction.' }, { status: 400 });
      }
      const settled = await settleVerifiedInvoicePayment(db, {
        invoiceId: check.invoiceId,
        amount: check.amount,
        method: 'Bank',
        transactionId: check.tranId,
        verifiedBy: 'SSLCommerz Gateway',
      });
      if (!settled.ok) {
        return NextResponse.json({ error: settled.error || 'Settlement failed.' }, { status: 400 });
      }
      const spStatus = (req.nextUrl.searchParams.get('status') || '').toLowerCase();
      if (spStatus === 'success') {
        return redirectToPortal(req, 'success');
      }
      return NextResponse.json({ ok: true, alreadySettled: Boolean(settled.alreadySettled) });
    }

    // Signed JSON webhook (HMAC-SHA256 verification required + optional inbound IP allowlist)
    const effectiveProvider = queryProvider || 'generic';
    if (!isWebhookRequestIpAllowed(clientIp, effectiveProvider)) {
      await writeAuditLog(db, {
        req,
        action: 'payment.webhook_rejected',
        targetType: 'payment_webhook',
        targetId: `${effectiveProvider}-ip`,
        summary: `Rejected ${effectiveProvider} webhook from non-allowlisted IP: ${clientIp}`,
      });
      return NextResponse.json({ error: 'IP address not allowlisted.' }, { status: 403 });
    }

    const rawBody = await req.text();
    const signature = req.headers.get('x-webhook-signature') || req.headers.get('x-signature');
    const isValidSig =
      effectiveProvider === 'janatapay' || effectiveProvider === 'janata_pay'
        ? verifyJanataPaySignature(rawBody, signature)
        : verifyPaymentWebhookSignature(rawBody, signature);
    if (!isValidSig) {
      await writeAuditLog(db, {
        req,
        action: 'payment.webhook_rejected',
        targetType: 'payment_webhook',
        targetId: 'signed-json',
        summary: 'Rejected payment webhook with missing or invalid signature',
      });
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as {
      invoiceId?: string;
      amount?: number;
      method?: NonNullable<StudentInvoice['paymentMethod']>;
      transactionId?: string;
      provider?: string;
    };

    const allowedMethods = new Set<NonNullable<StudentInvoice['paymentMethod']>>([
      'bKash',
      'Nagad',
      'Rocket',
      'Bank',
      'Cash',
    ]);
    const fallbackMethod: NonNullable<StudentInvoice['paymentMethod']> =
      effectiveProvider === 'janatapay' || effectiveProvider === 'janata_pay' ? 'Bank' : 'bKash';
    const method: NonNullable<StudentInvoice['paymentMethod']> =
      payload.method && allowedMethods.has(payload.method) ? payload.method : fallbackMethod;

    const settled = await settleVerifiedInvoicePayment(db, {
      invoiceId: String(payload.invoiceId || '').trim(),
      amount: Number(payload.amount || 0),
      method,
      transactionId: String(payload.transactionId || '').trim(),
      verifiedBy: String(payload.provider || 'Verified Webhook'),
    });

    if (!settled.ok) {
      return NextResponse.json({ error: settled.error || 'Settlement failed.' }, { status: 400 });
    }

    return NextResponse.json({ ok: true, alreadySettled: Boolean(settled.alreadySettled) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Callback verification failed.' },
      { status: 500 }
    );
  }
}
