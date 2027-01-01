import crypto from 'node:crypto';
import type { MfsGatewayConfig, PaymentChannelId } from '@/lib/types';
import { isSafeHttpsGatewayUrl } from './sms-gateway';
import { isIpAllowed, parseAllowedIpList } from './ip-allowlist';

export interface PaymentProxyStatus {
  configured: boolean;
  hostHint: string;
}

export interface PaymentProviderCapability {
  id: PaymentChannelId;
  label: string;
  liveConfigured: boolean;
  inboundIpAllowlistConfigured: boolean;
  supportsApiCheckout: boolean;
}

export interface PaymentInitContext {
  channel: PaymentChannelId;
  amount: number;
  invoiceId: string;
  invoiceNo: string;
  customerName: string;
  customerPhone?: string;
  callbackBaseUrl: string;
}

export interface PaymentAdapterInitResult {
  ok: boolean;
  mode: 'gateway-api' | 'manual-trx';
  channel: PaymentChannelId;
  merchantNumber?: string;
  paymentId?: string;
  gatewayUrl?: string;
  message: string;
  error?: string;
}

export function getPaymentProxyStatus(): PaymentProxyStatus {
  const raw = process.env.PAYMENT_PROXY_URL?.trim() || '';
  if (!raw) return { configured: false, hostHint: '' };
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { configured: false, hostHint: '' };
    }
    return { configured: true, hostHint: parsed.host };
  } catch {
    return { configured: false, hostHint: '' };
  }
}

export function getInboundAllowlistForProvider(provider: string): string[] {
  const normalized = provider.trim().toLowerCase();
  const globalList = parseAllowedIpList(process.env.PAYMENT_WEBHOOK_ALLOWED_IPS);
  if (normalized === 'janatapay' || normalized === 'janata_pay' || normalized === 'janata-pay') {
    const specific = parseAllowedIpList(process.env.JANATA_PAY_ALLOWED_IPS);
    return specific.length > 0 ? specific : globalList;
  }
  if (normalized === 'sslcommerz') {
    const specific = parseAllowedIpList(process.env.SSLCOMMERZ_ALLOWED_IPS);
    return specific.length > 0 ? specific : globalList;
  }
  return globalList;
}

export function isWebhookRequestIpAllowed(clientIp: string, provider: string): boolean {
  const allowlist = getInboundAllowlistForProvider(provider);
  return isIpAllowed(clientIp, allowlist);
}

export function isJanataPayEnvConfigured(): boolean {
  return Boolean(
    process.env.JANATA_PAY_MERCHANT_ID?.trim() &&
      process.env.JANATA_PAY_API_KEY?.trim() &&
      process.env.JANATA_PAY_API_SECRET?.trim()
  );
}

/**
 * Verifies an HMAC-SHA256 webhook signature specifically for Janata Pay callbacks.
 */
export function verifyJanataPaySignature(rawBody: string, signatureHeader?: string | null): boolean {
  const secret =
    process.env.JANATA_PAY_API_SECRET?.trim() || process.env.PAYMENT_WEBHOOK_SECRET?.trim() || '';
  if (!secret || !signatureHeader) return false;
  const provided = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function listEnabledPaymentChannels(config: MfsGatewayConfig): PaymentChannelId[] {
  const list: PaymentChannelId[] = [];
  if (config.bkash?.enabled) list.push('bKash');
  if (config.nagad?.enabled) list.push('Nagad');
  if (config.rocket?.enabled) list.push('Rocket');
  if (config.janataPay?.enabled) list.push('JanataPay');
  if (config.sslcommerz?.enabled) list.push('SSLCommerz');
  if (config.bankSlip?.enabled) list.push('Bank');
  if (config.cashCounter?.enabled) list.push('Cash');
  return list;
}

export function getPaymentProviderRegistry(): PaymentProviderCapability[] {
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
  const janataPayLive = isJanataPayEnvConfigured();
  const globalAllowlist = parseAllowedIpList(process.env.PAYMENT_WEBHOOK_ALLOWED_IPS).length > 0;

  return [
    {
      id: 'bKash',
      label: 'bKash Merchant',
      liveConfigured: bkashLive,
      inboundIpAllowlistConfigured: globalAllowlist,
      supportsApiCheckout: true,
    },
    {
      id: 'Nagad',
      label: 'Nagad Merchant',
      liveConfigured: nagadLive,
      inboundIpAllowlistConfigured: globalAllowlist,
      supportsApiCheckout: true,
    },
    {
      id: 'Rocket',
      label: 'DBBL Rocket Biller',
      liveConfigured: rocketLive,
      inboundIpAllowlistConfigured: globalAllowlist,
      supportsApiCheckout: true,
    },
    {
      id: 'JanataPay',
      label: 'Janata Pay (Bank)',
      liveConfigured: janataPayLive,
      inboundIpAllowlistConfigured:
        parseAllowedIpList(process.env.JANATA_PAY_ALLOWED_IPS).length > 0 || globalAllowlist,
      supportsApiCheckout: true,
    },
    {
      id: 'SSLCommerz',
      label: 'SSLCommerz Aggregator',
      liveConfigured: sslcommerzLive,
      inboundIpAllowlistConfigured:
        parseAllowedIpList(process.env.SSLCOMMERZ_ALLOWED_IPS).length > 0 || globalAllowlist,
      supportsApiCheckout: true,
    },
    {
      id: 'Bank',
      label: 'Bank Deposit Slip',
      liveConfigured: false,
      inboundIpAllowlistConfigured: false,
      supportsApiCheckout: false,
    },
    {
      id: 'Cash',
      label: 'Accounts Cash Counter',
      liveConfigured: false,
      inboundIpAllowlistConfigured: false,
      supportsApiCheckout: false,
    },
  ];
}

/**
 * Initiates a Janata Pay checkout session when server credentials & safe HTTPS base URL are set.
 * Falls back cleanly to manual bank-slip / TrxID instructions when credentials aren't configured yet.
 */
export async function initiateJanataPayCheckout(
  config: MfsGatewayConfig,
  params: PaymentInitContext
): Promise<PaymentAdapterInitResult> {
  const merchantAccount = config.janataPay?.accountNumber || config.janataPay?.merchantId || '';
  const baseUrlRaw = process.env.JANATA_PAY_BASE_URL?.trim() || '';

  if (!isJanataPayEnvConfigured() || !baseUrlRaw || !isSafeHttpsGatewayUrl(baseUrlRaw)) {
    return {
      ok: true,
      mode: 'manual-trx',
      channel: 'JanataPay',
      merchantNumber: merchantAccount,
      message: merchantAccount
        ? `Pay via Janata Pay (${merchantAccount}) and submit the transaction reference for accounts verification.`
        : 'Janata Pay live API credentials are not configured yet. Submit your deposit reference for manual verification.',
    };
  }

  const baseUrl = baseUrlRaw.replace(/\/+$/, '');
  const safeCallbackBase = params.callbackBaseUrl.replace(/\/+$/, '');
  const payload = {
    merchantId: process.env.JANATA_PAY_MERCHANT_ID?.trim() || '',
    invoiceId: params.invoiceId,
    invoiceNo: params.invoiceNo,
    amount: Number(params.amount.toFixed(2)),
    currency: 'BDT',
    customerName: params.customerName || 'Student',
    customerPhone: params.customerPhone || '',
    callbackUrl: `${safeCallbackBase}/api/payments/callback?provider=janatapay&invoiceId=${encodeURIComponent(
      params.invoiceId
    )}`,
  };
  const bodyStr = JSON.stringify(payload);
  const signature = crypto
    .createHmac('sha256', process.env.JANATA_PAY_API_SECRET?.trim() || '')
    .update(bodyStr, 'utf8')
    .digest('hex');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${baseUrl}/api/v1/checkout/init`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': process.env.JANATA_PAY_API_KEY?.trim() || '',
        'X-Signature': `sha256=${signature}`,
      },
      body: bodyStr,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const checkoutUrl = typeof data.checkoutUrl === 'string' ? data.checkoutUrl : '';
    const paymentId = typeof data.paymentId === 'string' ? data.paymentId : '';
    if (!res.ok || !checkoutUrl || !isSafeHttpsGatewayUrl(checkoutUrl)) {
      const errMsg =
        (typeof data.message === 'string' && data.message) ||
        `Janata Pay session initiation failed (HTTP ${res.status}).`;
      return { ok: false, mode: 'gateway-api', channel: 'JanataPay', message: errMsg, error: errMsg };
    }
    return {
      ok: true,
      mode: 'gateway-api',
      channel: 'JanataPay',
      paymentId,
      gatewayUrl: checkoutUrl,
      message: 'Redirecting to Janata Pay checkout.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Janata Pay request timed out.';
    return { ok: false, mode: 'gateway-api', channel: 'JanataPay', message: msg, error: msg };
  } finally {
    clearTimeout(timer);
  }
}
