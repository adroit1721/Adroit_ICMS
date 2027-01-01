import crypto from 'node:crypto';
import { Db } from 'mongodb';
import { COLLECTIONS, bumpSyncVersion } from './mongodb';
import { MfsGatewayConfig, StudentInvoice } from '@/lib/types';
import { isSafeHttpsGatewayUrl } from './sms-gateway';
import { writeAuditLog } from './audit-log';
import { stripMongoDoc } from './erp-repository';
import { appendPaymentTransaction, getTodayDateBD } from './billing-ledger';
import {
  getPaymentProviderRegistry,
  getPaymentProxyStatus,
  initiateJanataPayCheckout,
  isJanataPayEnvConfigured,
  type PaymentProviderCapability,
} from './payment-adapters';
import type { PaymentChannelId } from '@/lib/types';

export interface ServerMfsCapabilities {
  bkashLive: boolean;
  nagadLive: boolean;
  rocketLive: boolean;
  janataPayLive: boolean;
  sslcommerzLive: boolean;
  smsLive: boolean;
  webhookSecretConfigured: boolean;
  proxyConfigured: boolean;
  proxyHostHint: string;
  inboundIpAllowlistConfigured: boolean;
  anyLiveGateway: boolean;
  providers: PaymentProviderCapability[];
}

export function getServerMfsCapabilities(): ServerMfsCapabilities {
  const bkashLive = Boolean(
    process.env.BKASH_APP_KEY?.trim() &&
      process.env.BKASH_APP_SECRET?.trim() &&
      process.env.BKASH_USERNAME?.trim() &&
      process.env.BKASH_PASSWORD?.trim()
  );
  const nagadLive = Boolean(
    process.env.NAGAD_MERCHANT_ID?.trim() && process.env.NAGAD_PRIVATE_KEY?.trim()
  );
  const rocketLive = Boolean(
    process.env.ROCKET_BILLER_ID?.trim() && process.env.ROCKET_API_SECRET?.trim()
  );
  const sslcommerzLive = Boolean(
    process.env.SSLCOMMERZ_STORE_ID?.trim() && process.env.SSLCOMMERZ_STORE_PASSWD?.trim()
  );
  const smsLive = Boolean(
    process.env.SMS_GATEWAY_API_KEY?.trim() ||
      (process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim())
  );
  const janataPayLive = isJanataPayEnvConfigured();
  const proxy = getPaymentProxyStatus();
  const providers = getPaymentProviderRegistry();
  const inboundIpAllowlistConfigured = providers.some((p) => p.inboundIpAllowlistConfigured);
  const webhookSecretConfigured = Boolean(process.env.PAYMENT_WEBHOOK_SECRET?.trim());

  return {
    bkashLive,
    nagadLive,
    rocketLive,
    janataPayLive,
    sslcommerzLive,
    smsLive,
    webhookSecretConfigured,
    proxyConfigured: proxy.configured,
    proxyHostHint: proxy.hostHint,
    inboundIpAllowlistConfigured,
    anyLiveGateway: bkashLive || nagadLive || rocketLive || janataPayLive || sslcommerzLive,
    providers,
  };
}

export function verifyPaymentWebhookSignature(rawBody: string, signatureHeader?: string | null): boolean {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (!secret || !signatureHeader) return false;
  const provided = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8000
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function getBkashBaseUrl(mode?: 'Sandbox' | 'Live'): string {
  const override = process.env.BKASH_BASE_URL?.trim();
  if (override && isSafeHttpsGatewayUrl(override)) {
    return override.replace(/\/+$/, '');
  }
  return mode === 'Live'
    ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
    : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta';
}

function getSslCommerzBaseUrl(): string {
  const isLive = process.env.SSLCOMMERZ_IS_LIVE?.trim().toLowerCase() === 'true';
  return isLive ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
}

async function getBkashToken(mode?: 'Sandbox' | 'Live'): Promise<{ token?: string; error?: string }> {
  const baseUrl = getBkashBaseUrl(mode);
  const { ok, status, data } = await fetchJsonWithTimeout(`${baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      username: process.env.BKASH_USERNAME?.trim() || '',
      password: process.env.BKASH_PASSWORD?.trim() || '',
    },
    body: JSON.stringify({
      app_key: process.env.BKASH_APP_KEY?.trim() || '',
      app_secret: process.env.BKASH_APP_SECRET?.trim() || '',
    }),
  });
  const idToken = typeof data.id_token === 'string' ? data.id_token : '';
  if (!ok || !idToken) {
    return {
      error:
        (typeof data.statusMessage === 'string' && data.statusMessage) ||
        `bKash token grant failed (HTTP ${status}).`,
    };
  }
  return { token: idToken };
}

export interface GatewayInitResult {
  ok: boolean;
  mode: 'gateway-api' | 'manual-trx';
  channel: string;
  merchantNumber?: string;
  paymentId?: string;
  gatewayUrl?: string;
  message: string;
  error?: string;
}

export async function initiateGatewayCheckout(
  config: MfsGatewayConfig,
  params: {
    channel: PaymentChannelId;
    amount: number;
    invoiceId: string;
    invoiceNo: string;
    customerName: string;
    customerPhone?: string;
    callbackBaseUrl: string;
  }
): Promise<GatewayInitResult> {
  const caps = getServerMfsCapabilities();
  const safeBase = params.callbackBaseUrl.replace(/\/+$/, '');
  const ch = params.channel;

  if (ch === 'JanataPay') {
    return initiateJanataPayCheckout(config, params);
  }

  if (ch === 'bKash' && caps.bkashLive) {
    const tokenRes = await getBkashToken(config.bkash.mode);
    if (!tokenRes.token) {
      return {
        ok: false,
        mode: 'gateway-api',
        channel: ch,
        message: tokenRes.error || 'Unable to authenticate with bKash.',
        error: tokenRes.error || 'Unable to authenticate with bKash.',
      };
    }
    const baseUrl = getBkashBaseUrl(config.bkash.mode);
    const callbackURL = `${safeBase}/api/payments/callback?provider=bkash&invoiceId=${encodeURIComponent(
      params.invoiceId
    )}`;
    const { ok, status, data } = await fetchJsonWithTimeout(`${baseUrl}/tokenized/checkout/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: tokenRes.token,
        'X-APP-Key': process.env.BKASH_APP_KEY?.trim() || '',
      },
      body: JSON.stringify({
        mode: '0011',
        payerReference: params.customerPhone || params.invoiceNo,
        callbackURL,
        amount: params.amount.toFixed(2),
        currency: 'BDT',
        intent: 'sale',
        merchantInvoiceNumber: params.invoiceNo,
      }),
    });
    const bkashURL = typeof data.bkashURL === 'string' ? data.bkashURL : '';
    const paymentID = typeof data.paymentID === 'string' ? data.paymentID : '';
    if (!ok || !bkashURL || !paymentID) {
      const msg =
        (typeof data.statusMessage === 'string' && data.statusMessage) ||
        `bKash checkout creation failed (HTTP ${status}).`;
      return { ok: false, mode: 'gateway-api', channel: ch, message: msg, error: msg };
    }
    return {
      ok: true,
      mode: 'gateway-api',
      channel: ch,
      paymentId: paymentID,
      gatewayUrl: bkashURL,
      message: 'Redirecting to bKash checkout.',
    };
  }

  if (ch === 'SSLCommerz' && caps.sslcommerzLive) {
    const baseUrl = getSslCommerzBaseUrl();
    const form = new URLSearchParams({
      store_id: process.env.SSLCOMMERZ_STORE_ID?.trim() || '',
      store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD?.trim() || '',
      total_amount: params.amount.toFixed(2),
      currency: 'BDT',
      tran_id: `${params.invoiceNo}-${Date.now().toString(36).toUpperCase()}`,
      success_url: `${safeBase}/api/payments/callback?provider=sslcommerz&status=success&invoiceId=${encodeURIComponent(params.invoiceId)}`,
      fail_url: `${safeBase}/api/payments/callback?provider=sslcommerz&status=fail&invoiceId=${encodeURIComponent(params.invoiceId)}`,
      cancel_url: `${safeBase}/api/payments/callback?provider=sslcommerz&status=cancel&invoiceId=${encodeURIComponent(params.invoiceId)}`,
      ipn_url: `${safeBase}/api/payments/callback`,
      cus_name: params.customerName || 'Student',
      cus_email: 'accounts@institute.local',
      cus_add1: 'Bangladesh',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: params.customerPhone || '01700000000',
      product_name: 'School Tuition / Admission Fee',
      product_category: 'Education',
      product_profile: 'non-physical-goods',
      shipping_method: 'NO',
      value_a: params.invoiceId,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const gatewayUrl = typeof data.GatewayPageURL === 'string' ? data.GatewayPageURL : '';
      const sessionkey = typeof data.sessionkey === 'string' ? data.sessionkey : '';
      if (!res.ok || data.status !== 'SUCCESS' || !gatewayUrl) {
        const msg =
          (typeof data.failedreason === 'string' && data.failedreason) ||
          `SSLCommerz session initiation failed (HTTP ${res.status}).`;
        return { ok: false, mode: 'gateway-api', channel: ch, message: msg, error: msg };
      }
      return {
        ok: true,
        mode: 'gateway-api',
        channel: ch,
        paymentId: sessionkey,
        gatewayUrl,
        message: 'Redirecting to SSLCommerz payment page.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback to honest manual TrxID instructions when live gateway keys or adapter aren't configured
  const merchantNumber =
    ch === 'bKash'
      ? config.bkash.merchantNumber
      : ch === 'Nagad'
      ? config.nagad.merchantNumber
      : ch === 'Rocket'
      ? config.rocket.merchantNumber
      : '';

  return {
    ok: true,
    mode: 'manual-trx',
    channel: ch,
    merchantNumber,
    message: `Automated ${ch} checkout is not configured yet. Send the exact fee to ${
      merchantNumber || 'the institute merchant wallet'
    } and submit the Transaction ID (TrxID) for Accounts Office verification.`,
  };
}

export async function executeBkashPayment(
  config: MfsGatewayConfig,
  paymentID: string
): Promise<{ ok: boolean; trxID?: string; amount?: number; error?: string }> {
  const tokenRes = await getBkashToken(config.bkash.mode);
  if (!tokenRes.token) return { ok: false, error: tokenRes.error };

  const baseUrl = getBkashBaseUrl(config.bkash.mode);
  const { ok, status, data } = await fetchJsonWithTimeout(`${baseUrl}/tokenized/checkout/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: tokenRes.token,
      'X-APP-Key': process.env.BKASH_APP_KEY?.trim() || '',
    },
    body: JSON.stringify({ paymentID }),
  });

  if (!ok || data.transactionStatus !== 'Completed') {
    return {
      ok: false,
      error:
        (typeof data.statusMessage === 'string' && data.statusMessage) ||
        `bKash execution not completed (HTTP ${status}).`,
    };
  }
  return {
    ok: true,
    trxID: typeof data.trxID === 'string' ? data.trxID : paymentID,
    amount: Number(data.amount || 0),
  };
}

export async function validateSslCommerzTransaction(
  valId: string
): Promise<{ ok: boolean; invoiceId?: string; tranId?: string; amount?: number; error?: string }> {
  const storeId = process.env.SSLCOMMERZ_STORE_ID?.trim() || '';
  const storePass = process.env.SSLCOMMERZ_STORE_PASSWD?.trim() || '';
  if (!storeId || !storePass) {
    return { ok: false, error: 'SSLCommerz credentials are not configured on the server.' };
  }
  const baseUrl = getSslCommerzBaseUrl();
  const url = `${baseUrl}/validator/api/validationserverAPI.php?val_id=${encodeURIComponent(
    valId
  )}&store_id=${encodeURIComponent(storeId)}&store_passwd=${encodeURIComponent(
    storePass
  )}&format=json`;
  const { ok, status, data } = await fetchJsonWithTimeout(url, { method: 'GET' });
  const txStatus = typeof data.status === 'string' ? data.status.toUpperCase() : '';
  if (!ok || (txStatus !== 'VALID' && txStatus !== 'VALIDATED')) {
    return { ok: false, error: `SSLCommerz validation failed (status=${txStatus || status}).` };
  }
  return {
    ok: true,
    invoiceId: typeof data.value_a === 'string' ? data.value_a : undefined,
    tranId: typeof data.bank_tran_id === 'string' ? data.bank_tran_id : typeof data.tran_id === 'string' ? data.tran_id : valId,
    amount: Number(data.amount || 0),
  };
}

export async function settleVerifiedInvoicePayment(
  db: Db,
  params: {
    invoiceId: string;
    amount: number;
    method: NonNullable<StudentInvoice['paymentMethod']>;
    transactionId: string;
    verifiedBy: string;
  }
): Promise<{ ok: boolean; alreadySettled?: boolean; invoice?: StudentInvoice; error?: string }> {
  if (!params.invoiceId || !params.transactionId || !Number.isFinite(params.amount) || params.amount <= 0) {
    return { ok: false, error: 'Invalid settlement parameters.' };
  }

  const invoicesCol = db.collection<StudentInvoice>(COLLECTIONS.INVOICES);
  const existing = await invoicesCol.findOne({ id: params.invoiceId });
  if (!existing) {
    return { ok: false, error: 'Invoice not found.' };
  }

  const clean = stripMongoDoc(existing as unknown as Record<string, unknown>) as unknown as StudentInvoice;

  // Idempotency guard: duplicate gateway callbacks must never double-credit an invoice
  if (clean.status === 'Paid' && clean.transactionId === params.transactionId) {
    return { ok: true, alreadySettled: true, invoice: clean };
  }
  const dup = await invoicesCol.findOne({
    id: { $ne: params.invoiceId },
    transactionId: params.transactionId,
    status: 'Paid',
  });
  if (dup) {
    return { ok: false, error: 'Transaction ID already applied to another invoice.' };
  }

  const nextPaid = Math.min(clean.totalPayable, (clean.paidAmount || 0) + params.amount);
  const nowIso = new Date().toISOString();
  const updated: StudentInvoice = {
    ...clean,
    paidAmount: nextPaid,
    status: nextPaid >= clean.totalPayable ? 'Paid' : 'Partial',
    paymentMethod: params.method,
    transactionId: params.transactionId,
    paymentDate: nowIso.split('T')[0],
    verifiedBy: params.verifiedBy,
    verifiedAt: nowIso,
  };

  await invoicesCol.updateOne({ id: params.invoiceId }, { $set: updated });
  await appendPaymentTransaction(db, {
    invoice: updated,
    kind: 'payment',
    amount: Math.min(params.amount, Math.max(0, clean.totalPayable - (clean.paidAmount || 0)) || params.amount),
    method: params.method,
    transactionId: params.transactionId,
    recordedBy: params.verifiedBy,
    recordedByRole: 'Gateway',
    recordedDate: getTodayDateBD(),
    reason: `Automated gateway verification (${params.method})`,
  });
  await bumpSyncVersion(db, 'invoices');
  await bumpSyncVersion(db, 'billing');
  await writeAuditLog(db, {
    action: 'payment.gateway_settled',
    targetType: 'invoice',
    targetId: params.invoiceId,
    summary: `Gateway verified BDT ${params.amount} (${params.method}) for ${clean.invoiceNo}`,
    actorOverride: { portal: 'admin', id: 'payment-webhook', name: params.verifiedBy, role: 'System' },
    metadata: { invoiceNo: clean.invoiceNo, amount: params.amount, method: params.method, transactionId: params.transactionId },
  });

  return { ok: true, invoice: updated };
}
