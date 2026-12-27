import { SmsGatewayConfig, SmsLog } from '@/lib/types';
import { normalizeBdMobileInput } from '@/lib/student-schema';

export interface SmsGatewayStatus {
  provider: SmsGatewayConfig['provider'];
  liveConfigured: boolean;
  mode: 'live' | 'not-configured';
  missingEnvVars: string[];
  senderIdConfigured: boolean;
  endpointValid: boolean;
}

export interface SmsBatchResult {
  status: SmsLog['status'];
  provider: SmsGatewayConfig['provider'];
  attemptedCount: number;
  deliveredCount: number;
  failedCount: number;
  errorSummary?: string;
}

const DEFAULT_ENDPOINTS: Record<SmsGatewayConfig['provider'], string> = {
  BulkSMSBD: 'https://bulksmsbd.net/api/smsapi',
  SSLWireless: 'https://smsplus.sslwireless.com/api/v3/send-sms',
  Twilio: '',
  CustomHTTP: '',
};

/**
 * Blocks non-HTTPS URLs and private/loopback/link-local hosts so configured
 * gateway endpoints cannot reach internal server resources.
 */
export function isSafeHttpsGatewayUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^0\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return false;
  }
  return true;
}

export function formatBdPhoneForGateway(raw?: string | null): string {
  const norm = raw ? normalizeBdMobileInput(String(raw)) : '';
  if (!norm) return '';
  if (/^01[3-9]\d{8}$/.test(norm)) return `88${norm}`;
  if (/^8801[3-9]\d{8}$/.test(norm)) return norm;
  return '';
}

export function getSmsGatewayStatus(config: SmsGatewayConfig): SmsGatewayStatus {
  const provider = config.provider;
  const missingEnvVars: string[] = [];

  if (provider === 'Twilio') {
    if (!process.env.TWILIO_ACCOUNT_SID?.trim()) missingEnvVars.push('TWILIO_ACCOUNT_SID');
    if (!process.env.TWILIO_AUTH_TOKEN?.trim()) missingEnvVars.push('TWILIO_AUTH_TOKEN');
    if (!process.env.TWILIO_FROM_NUMBER?.trim()) missingEnvVars.push('TWILIO_FROM_NUMBER');
    return {
      provider,
      liveConfigured: missingEnvVars.length === 0,
      mode: missingEnvVars.length === 0 ? 'live' : 'not-configured',
      missingEnvVars,
      senderIdConfigured: Boolean(process.env.TWILIO_FROM_NUMBER?.trim() || config.senderId?.trim()),
      endpointValid: true,
    };
  }

  const apiKey = process.env.SMS_GATEWAY_API_KEY?.trim();
  if (!apiKey) missingEnvVars.push('SMS_GATEWAY_API_KEY');
  if (provider === 'SSLWireless' && !process.env.SSL_WIRELESS_SID?.trim() && !config.senderId?.trim()) {
    missingEnvVars.push('SSL_WIRELESS_SID');
  }

  const effectiveUrl = (config.endpointUrl || '').trim() || DEFAULT_ENDPOINTS[provider];
  const endpointValid = Boolean(effectiveUrl && isSafeHttpsGatewayUrl(effectiveUrl));
  if (!endpointValid && provider === 'CustomHTTP') {
    missingEnvVars.push('HTTPS_ENDPOINT_URL');
  }

  const liveConfigured = missingEnvVars.length === 0 && endpointValid;
  return {
    provider,
    liveConfigured,
    mode: liveConfigured ? 'live' : 'not-configured',
    missingEnvVars,
    senderIdConfigured: Boolean(config.senderId?.trim() || process.env.SSL_WIRELESS_SID?.trim()),
    endpointValid,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendSingleChunk(
  config: SmsGatewayConfig,
  phones: string[],
  message: string
): Promise<{ ok: number; failed: number; error?: string }> {
  const provider = config.provider;
  const senderId = (config.senderId || '').trim();
  const apiKey = process.env.SMS_GATEWAY_API_KEY?.trim() || '';
  const effectiveUrl = (config.endpointUrl || '').trim() || DEFAULT_ENDPOINTS[provider];

  if (provider === 'Twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
    const token = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
    const from = process.env.TWILIO_FROM_NUMBER?.trim() || senderId;
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    let ok = 0;
    let failed = 0;
    let lastError = '';

    for (const phone of phones) {
      try {
        const body = new URLSearchParams({
          To: phone.startsWith('+') ? phone : `+${phone}`,
          From: from,
          Body: message,
        });
        const res = await fetchWithTimeout(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
          }
        );
        if (res.ok) {
          ok += 1;
        } else {
          failed += 1;
          lastError = `Twilio HTTP ${res.status}`;
        }
      } catch (err) {
        failed += 1;
        lastError = err instanceof Error ? err.message : 'Twilio request failed';
      }
    }
    return { ok, failed, ...(lastError ? { error: lastError } : {}) };
  }

  if (!isSafeHttpsGatewayUrl(effectiveUrl)) {
    return { ok: 0, failed: phones.length, error: 'Invalid or unsafe HTTPS SMS endpoint URL.' };
  }

  try {
    if (provider === 'BulkSMSBD') {
      const res = await fetchWithTimeout(effectiveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          senderid: senderId,
          number: phones.join(','),
          message,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        response_code?: number | string;
        error_message?: string;
        success_message?: string;
      };
      const code = Number(data.response_code);
      if (res.ok && (!Number.isFinite(code) || code === 202 || code === 200)) {
        return { ok: phones.length, failed: 0 };
      }
      return {
        ok: 0,
        failed: phones.length,
        error: data.error_message || `BulkSMSBD HTTP ${res.status}${code ? ` (code ${code})` : ''}`,
      };
    }

    if (provider === 'SSLWireless') {
      const sid = process.env.SSL_WIRELESS_SID?.trim() || senderId;
      const res = await fetchWithTimeout(effectiveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_token: apiKey,
          sid,
          msisdn: phones.join(','),
          sms: message,
          csms_id: `ERP${Date.now()}`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        error_message?: string;
      };
      if (res.ok && (!data.status || data.status.toUpperCase() === 'SUCCESS')) {
        return { ok: phones.length, failed: 0 };
      }
      return {
        ok: 0,
        failed: phones.length,
        error: data.error_message || `SSL Wireless HTTP ${res.status}`,
      };
    }

    // CustomHTTP generic adapter
    const res = await fetchWithTimeout(effectiveUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        senderId,
        to: phones.length === 1 ? phones[0] : phones,
        message,
      }),
    });
    if (res.ok) {
      return { ok: phones.length, failed: 0 };
    }
    return { ok: 0, failed: phones.length, error: `Gateway HTTP ${res.status}` };
  } catch (err) {
    return {
      ok: 0,
      failed: phones.length,
      error: err instanceof Error ? err.message : 'SMS gateway request failed',
    };
  }
}

export async function sendSmsBatch(
  config: SmsGatewayConfig,
  rawPhones: string[],
  message: string
): Promise<SmsBatchResult> {
  const uniquePhones = Array.from(
    new Set(rawPhones.map((p) => formatBdPhoneForGateway(p)).filter(Boolean))
  );

  if (uniquePhones.length === 0) {
    return {
      status: 'Failed',
      provider: config.provider,
      attemptedCount: 0,
      deliveredCount: 0,
      failedCount: 0,
      errorSummary: 'No valid Bangladesh mobile numbers (01XXXXXXXXX) found.',
    };
  }

  const gatewayStatus = getSmsGatewayStatus(config);
  if (!gatewayStatus.liveConfigured) {
    return {
      status: 'Not Configured',
      provider: config.provider,
      attemptedCount: uniquePhones.length,
      deliveredCount: 0,
      failedCount: 0,
      errorSummary: `Missing server setup: ${gatewayStatus.missingEnvVars.join(', ') || 'valid HTTPS endpoint'}`,
    };
  }

  const CHUNK_SIZE = config.provider === 'Twilio' ? 10 : 50;
  let deliveredCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (let i = 0; i < uniquePhones.length; i += CHUNK_SIZE) {
    const chunk = uniquePhones.slice(i, i + CHUNK_SIZE);
    const res = await sendSingleChunk(config, chunk, message);
    deliveredCount += res.ok;
    failedCount += res.failed;
    if (res.error) errors.push(res.error);
  }

  const status: SmsLog['status'] =
    deliveredCount === uniquePhones.length
      ? 'Delivered'
      : deliveredCount > 0
      ? 'Partial'
      : 'Failed';

  return {
    status,
    provider: config.provider,
    attemptedCount: uniquePhones.length,
    deliveredCount,
    failedCount,
    ...(errors.length > 0 ? { errorSummary: Array.from(new Set(errors)).join('; ').slice(0, 240) } : {}),
  };
}
