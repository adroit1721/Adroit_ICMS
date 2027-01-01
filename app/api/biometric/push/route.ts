import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import {
  normalizeBiometricPayload,
  verifyDeviceTokenHash,
} from '@/lib/server/biometric-adapter';
import {
  StoredBiometricDevice,
  ingestBiometricPunches,
  resolveBiometricSettings,
  stripDeviceSecret,
} from '@/lib/server/biometric-service';

export const dynamic = 'force-dynamic';

function extractDeviceToken(req: NextRequest): string {
  const headerToken = req.headers.get('x-device-token')?.trim();
  if (headerToken) return headerToken;
  const auth = req.headers.get('authorization')?.trim() || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return req.nextUrl.searchParams.get('token')?.trim() || '';
}

/**
 * ZKTeco ADMS handshake endpoint (GET /api/biometric/push?SN=...&token=...).
 */
export async function GET(req: NextRequest) {
  const sn = (req.nextUrl.searchParams.get('SN') || req.nextUrl.searchParams.get('sn') || '').trim().toUpperCase();
  const rl = await checkRateLimitDistributed(`bio-handshake:${getClientIp(req)}`, 60, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const token = extractDeviceToken(req);
  if (!sn || !token) {
    return new NextResponse('Missing serial or token', { status: 401 });
  }

  const db = await getDb();
  const settings = await ensureSettingsDoc(db);
  const bioSettings = resolveBiometricSettings(settings.instituteRules?.biometricSettings);
  if (!bioSettings.enabled) {
    return new NextResponse('Biometric module disabled', { status: 403 });
  }

  const device = await db
    .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
    .findOne({ serialNumber: sn, enabled: true });
  if (!device || !verifyDeviceTokenHash(token, device.tokenHash)) {
    return new NextResponse('Unauthorized device', { status: 401 });
  }

  return new NextResponse('OK\n', {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/**
 * Device Cloud Push Endpoint for ZKTeco (ADMS text), Hikvision (ISAPI JSON/XML),
 * and generic local relay agents (JSON). Requires a valid per-device secret token.
 */
export async function POST(req: NextRequest) {
  const rl = await checkRateLimitDistributed(`bio-push:${getClientIp(req)}`, 120, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  const token = extractDeviceToken(req);
  const snParam = (
    req.nextUrl.searchParams.get('SN') ||
    req.nextUrl.searchParams.get('sn') ||
    req.headers.get('x-device-serial') ||
    ''
  ).trim();

  if (!token) {
    return NextResponse.json({ error: 'Missing device token.' }, { status: 401 });
  }

  try {
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    const bioSettings = resolveBiometricSettings(settings.instituteRules?.biometricSettings);
    if (!bioSettings.enabled) {
      return NextResponse.json(
        { error: 'Optional biometric attendance module is currently disabled.' },
        { status: 403 }
      );
    }

    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    const isJson = contentType.includes('application/json');
    const rawText = await req.text();
    let parsedBody: unknown = rawText;
    let bodySerial = snParam;

    if (isJson && rawText.trim()) {
      try {
        const json = JSON.parse(rawText) as Record<string, unknown>;
        parsedBody = json;
        if (!bodySerial) {
          bodySerial = String(json.deviceSerial || json.serialNumber || json.deviceID || '').trim();
        }
      } catch {
        return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
      }
    }

    if (!bodySerial) {
      return NextResponse.json({ error: 'Missing device serial number.' }, { status: 400 });
    }

    const deviceDoc = await db
      .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
      .findOne({ serialNumber: bodySerial.toUpperCase(), enabled: true });

    if (!deviceDoc || !verifyDeviceTokenHash(token, deviceDoc.tokenHash)) {
      return NextResponse.json({ error: 'Invalid device credentials.' }, { status: 401 });
    }

    const device = stripDeviceSecret(deviceDoc);
    const punches = normalizeBiometricPayload(device.vendor, parsedBody, device.serialNumber);
    if (punches.length === 0) {
      return NextResponse.json({ ok: true, accepted: 0, message: 'No punch records detected.' });
    }

    const summary = await ingestBiometricPunches(db, device, punches.slice(0, 500), 'push');

    // ZKTeco ADMS devices expect plain "OK" to clear their upload queue
    if (device.vendor === 'zkteco' && !isJson) {
      return new NextResponse(`OK: ${summary.total}\n`, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Biometric ingestion error' },
      { status: 500 }
    );
  }
}
