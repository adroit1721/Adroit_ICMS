import crypto from 'node:crypto';
import type {
  BiometricPunchDirection,
  BiometricSettings,
  BiometricVendor,
} from '../types.ts';

export const DEFAULT_BIOMETRIC_SETTINGS: BiometricSettings = {
  enabled: false,
  gracePeriodMinutes: 15,
  absentCutoffTime: '11:00',
  morningStartTime: '08:00',
  dayStartTime: '12:00',
  staffStartTime: '08:30',
  minCheckoutGapMinutes: 5,
  respectManualOverrides: true,
  respectApprovedLeaves: true,
  autoSyncToAttendanceSheet: true,
};

export interface NormalizedPunchInput {
  deviceSerial: string;
  deviceUserId: string;
  punchedAt: string; // ISO string
  date: string; // YYYY-MM-DD in Asia/Dhaka
  time: string; // HH:mm:ss in Asia/Dhaka
  direction: BiometricPunchDirection;
  verifyMode?: string;
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim(), 'utf8').digest('hex');
}

export function generateDeviceToken(): { plaintext: string; hash: string; prefix: string } {
  const plaintext = `bio_${crypto.randomBytes(24).toString('base64url')}`;
  return {
    plaintext,
    hash: hashDeviceToken(plaintext),
    prefix: plaintext.slice(0, 10),
  };
}

export function verifyDeviceTokenHash(providedToken: string, storedHash: string): boolean {
  if (!providedToken || !storedHash) return false;
  const actualHex = hashDeviceToken(providedToken);
  const expectedHex = storedHash.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expectedHex) || actualHex.length !== expectedHex.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(actualHex, 'utf8'), Buffer.from(expectedHex, 'utf8'));
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Parses either an ISO timestamp (with timezone/Z) or a device-local "YYYY-MM-DD HH:mm:ss" string
 * (assumed Asia/Dhaka +06:00) into normalized ISO + BD date/time fields.
 */
export function parsePunchTimestampBD(raw?: string | null): {
  iso: string;
  date: string;
  time: string;
} | null {
  const input = String(raw || '').trim();
  if (!input) return null;

  let dt: Date;
  const localMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss = '00'] = localMatch;
    dt = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}+06:00`);
  } else {
    dt = new Date(input);
  }
  if (Number.isNaN(dt.getTime())) return null;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(dt);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const time = `${get('hour')}:${get('minute')}:${get('second')}`;
  return { iso: dt.toISOString(), date, time };
}

function timeToMinutes(hhmm: string): number {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return 8 * 60;
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return hh * 60 + mm;
}

export function isValidHHmm(value?: string | null): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

/**
 * Resolves expected start time with strict priority:
 * Person's assigned time → Role/Shift institute default → Device default → '08:00'.
 */
export function resolveExpectedStartTime(opts: {
  personStartTime?: string | null;
  roleShiftStartTime?: string | null;
  deviceStartTime?: string | null;
}): string {
  if (isValidHHmm(opts.personStartTime)) return opts.personStartTime.trim();
  if (isValidHHmm(opts.roleShiftStartTime)) return opts.roleShiftStartTime.trim();
  if (isValidHHmm(opts.deviceStartTime)) return opts.deviceStartTime.trim();
  return '08:00';
}

export function computeLateMinutes(
  punchTimeHHmm: string,
  expectedStartHHmm = '08:00',
  gracePeriodMinutes = 15
): number {
  const punchMins = timeToMinutes(punchTimeHHmm);
  const startMins = timeToMinutes(expectedStartHHmm);
  const grace = Number.isFinite(gracePeriodMinutes) ? Math.max(0, gracePeriodMinutes) : 15;
  const threshold = startMins + grace;
  return punchMins > threshold ? punchMins - startMins : 0;
}

export function computeWorkedMinutes(
  checkInTime?: string | null,
  checkOutTime?: string | null,
  minCheckoutGapMinutes = 5
): number {
  if (!checkInTime || !checkOutTime) return 0;
  const diff = timeToMinutes(checkOutTime) - timeToMinutes(checkInTime);
  const minGap = Number.isFinite(minCheckoutGapMinutes) ? Math.max(1, minCheckoutGapMinutes) : 5;
  return diff >= minGap ? diff : 0;
}

export interface DailyPunchPoint {
  deviceId: string;
  deviceName: string;
  time: string; // HH:mm:ss
}

export interface DailyPunchRollupResult {
  checkIn: string;
  checkOut?: string;
  status: 'P' | 'L';
  lateMinutes: number;
  workedMinutes: number;
  punchCount: number;
  deviceTrail: DailyPunchPoint[];
}

/**
 * Merges punches from one or multiple devices for the same person on one date
 * using First-In / Last-Out order and a minimum cooldown gap between check-in & check-out.
 */
export function summarizeDailyPunches(
  punches: DailyPunchPoint[],
  opts: {
    expectedStartTime: string;
    gracePeriodMinutes: number;
    minCheckoutGapMinutes?: number;
  }
): DailyPunchRollupResult | null {
  if (!punches || punches.length === 0) return null;
  const sorted = [...punches]
    .filter((p) => p && typeof p.time === 'string' && p.time.trim().length >= 5)
    .sort((a, b) => a.time.localeCompare(b.time));
  if (sorted.length === 0) return null;

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const minGap = Number.isFinite(opts.minCheckoutGapMinutes)
    ? Math.max(1, Number(opts.minCheckoutGapMinutes))
    : 5;
  const gapMinutes = timeToMinutes(last.time) - timeToMinutes(first.time);
  const hasCheckout = sorted.length > 1 && gapMinutes >= minGap;

  const status = classifyPunchStatus(
    first.time.slice(0, 5),
    opts.expectedStartTime,
    opts.gracePeriodMinutes
  );
  const lateMinutes =
    status === 'L'
      ? computeLateMinutes(first.time.slice(0, 5), opts.expectedStartTime, opts.gracePeriodMinutes)
      : 0;

  return {
    checkIn: first.time,
    checkOut: hasCheckout ? last.time : undefined,
    status,
    lateMinutes,
    workedMinutes: hasCheckout ? gapMinutes : 0,
    punchCount: sorted.length,
    deviceTrail: sorted.slice(0, 10),
  };
}

/**
 * Classifies a punch time as Present ('P') or Late ('L') against shift start + grace minutes.
 */
export function classifyPunchStatus(
  punchTimeHHmm: string,
  shiftStartHHmm = '08:00',
  gracePeriodMinutes = 15
): 'P' | 'L' {
  const punchMins = timeToMinutes(punchTimeHHmm);
  const startMins = timeToMinutes(shiftStartHHmm);
  const grace = Number.isFinite(gracePeriodMinutes) ? Math.max(0, gracePeriodMinutes) : 15;
  return punchMins <= startMins + grace ? 'P' : 'L';
}

/**
 * Deduplication key bucketed to the minute so accidental rapid double-scans collapse cleanly.
 */
export function computePunchDedupKey(
  deviceSerial: string,
  deviceUserId: string,
  dateBD: string,
  timeBD: string
): string {
  const hhmm = timeBD.slice(0, 5);
  const raw = `${deviceSerial.trim().toUpperCase()}|${deviceUserId.trim()}|${dateBD}|${hhmm}`;
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 32);
}

function normalizeDirection(raw?: string | number | null): BiometricPunchDirection {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === '0' || s === 'in' || s === 'checkin' || s === 'check-in' || s === 'entry') return 'in';
  if (s === '1' || s === 'out' || s === 'checkout' || s === 'check-out' || s === 'exit') return 'out';
  return 'unknown';
}

/**
 * Parses standard ZKTeco ADMS/Push ATTLOG tab-separated lines:
 *   USERID\tYYYY-MM-DD HH:mm:ss\tSTATUS\tVERIFY\t...
 */
export function normalizeZktecoAdmsPayload(
  rawText: string,
  deviceSerial: string
): NormalizedPunchInput[] {
  const results: NormalizedPunchInput[] = [];
  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip ADMS header/comment lines
    if (/^(table=|options=|stamp=|opstamp=)/i.test(line)) continue;
    const cols = line.split('\t');
    if (cols.length < 2) continue;
    const userId = cols[0].trim();
    const parsedTs = parsePunchTimestampBD(cols[1]);
    if (!userId || !parsedTs) continue;
    results.push({
      deviceSerial: deviceSerial.trim(),
      deviceUserId: userId,
      punchedAt: parsedTs.iso,
      date: parsedTs.date,
      time: parsedTs.time,
      direction: normalizeDirection(cols[2]),
      verifyMode: cols[3]?.trim() || 'zkteco',
    });
  }
  return results;
}

/**
 * Parses Hikvision ISAPI HTTP Event Listener JSON or simple XML payload.
 */
export function normalizeHikvisionIsapiPayload(
  body: unknown,
  deviceSerial: string
): NormalizedPunchInput[] {
  if (typeof body === 'string') {
    const userMatch = body.match(/<employeeNoString>([^<]+)<\/employeeNoString>/i);
    const timeMatch = body.match(/<dateTime>([^<]+)<\/dateTime>/i);
    const snMatch = body.match(/<serialNo>([^<]+)<\/serialNo>/i);
    const modeMatch = body.match(/<currentVerifyMode>([^<]+)<\/currentVerifyMode>/i);
    if (userMatch?.[1] && timeMatch?.[1]) {
      const parsedTs = parsePunchTimestampBD(timeMatch[1]);
      if (parsedTs) {
        return [
          {
            deviceSerial: (snMatch?.[1] || deviceSerial).trim(),
            deviceUserId: userMatch[1].trim(),
            punchedAt: parsedTs.iso,
            date: parsedTs.date,
            time: parsedTs.time,
            direction: 'in',
            verifyMode: modeMatch?.[1]?.trim() || 'hikvision',
          },
        ];
      }
    }
    return [];
  }

  if (!body || typeof body !== 'object') return [];
  const rec = body as Record<string, unknown>;
  const eventObj =
    rec.AccessControllerEvent && typeof rec.AccessControllerEvent === 'object'
      ? (rec.AccessControllerEvent as Record<string, unknown>)
      : rec;

  const employeeNo = String(
    eventObj.employeeNoString || eventObj.employeeNo || eventObj.cardNo || eventObj.userId || ''
  ).trim();
  const timeRaw = String(rec.dateTime || eventObj.dateTime || eventObj.time || '').trim();
  const sn = String(rec.deviceID || eventObj.serialNo || deviceSerial || '').trim();
  const parsedTs = parsePunchTimestampBD(timeRaw);
  if (!employeeNo || !parsedTs) return [];

  return [
    {
      deviceSerial: sn || deviceSerial,
      deviceUserId: employeeNo,
      punchedAt: parsedTs.iso,
      date: parsedTs.date,
      time: parsedTs.time,
      direction: normalizeDirection(eventObj.attendanceStatus as string),
      verifyMode: String(eventObj.currentVerifyMode || 'hikvision'),
    },
  ];
}

/**
 * Parses generic JSON payload (single punch or `{ punches: [...] }` or array) used by relay agents and simulator.
 */
export function normalizeGenericPunchPayload(
  body: unknown,
  defaultSerial: string
): NormalizedPunchInput[] {
  const list: unknown[] = Array.isArray(body)
    ? body
    : body && typeof body === 'object' && Array.isArray((body as { punches?: unknown[] }).punches)
      ? (body as { punches: unknown[] }).punches
      : body && typeof body === 'object'
        ? [body]
        : [];

  const results: NormalizedPunchInput[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const userId = String(rec.deviceUserId || rec.userId || rec.employeeNo || '').trim();
    const parsedTs = parsePunchTimestampBD(
      String(rec.punchedAt || rec.timestamp || rec.time || '')
    );
    if (!userId || !parsedTs) continue;
    const sn = String(rec.deviceSerial || rec.serialNumber || defaultSerial || '').trim();
    results.push({
      deviceSerial: sn || defaultSerial,
      deviceUserId: userId,
      punchedAt: parsedTs.iso,
      date: parsedTs.date,
      time: parsedTs.time,
      direction: normalizeDirection(rec.direction as string),
      verifyMode: String(rec.verifyMode || 'generic'),
    });
  }
  return results;
}

export function normalizeBiometricPayload(
  vendor: BiometricVendor,
  body: unknown,
  deviceSerial: string
): NormalizedPunchInput[] {
  if (vendor === 'zkteco' && typeof body === 'string') {
    return normalizeZktecoAdmsPayload(body, deviceSerial);
  }
  if (vendor === 'hikvision') {
    const parsed = normalizeHikvisionIsapiPayload(body, deviceSerial);
    if (parsed.length > 0) return parsed;
  }
  return normalizeGenericPunchPayload(body, deviceSerial);
}

/**
 * Parses CSV lines into normalized punches:
 * Supports columns: deviceUserId,timestamp[,deviceSerial[,direction]] (optional header row).
 */
export function parseBiometricCsv(csvText: string, defaultSerial: string): NormalizedPunchInput[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const results: NormalizedPunchInput[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;
    if (i === 0 && /user|id|employee|pin/i.test(cols[0]) && /time|date|punch/i.test(cols[1])) {
      continue;
    }
    const userId = cols[0];
    const parsedTs = parsePunchTimestampBD(cols[1]);
    if (!userId || !parsedTs) continue;
    results.push({
      deviceSerial: cols[2] || defaultSerial,
      deviceUserId: userId,
      punchedAt: parsedTs.iso,
      date: parsedTs.date,
      time: parsedTs.time,
      direction: normalizeDirection(cols[3]),
      verifyMode: 'csv',
    });
  }
  return results;
}

export interface BulkMappingCsvRow {
  deviceUserId: string;
  identifier: string; // systemId, employeeId, rollNumber, email, or name
  deviceScope: string; // 'ALL' or device serialNumber
}

/**
 * Parses bulk User-ID mapping CSV lines:
 *   deviceUserId,identifier[,deviceSerialOrAll]
 */
export function parseBulkMappingCsv(csvText: string): BulkMappingCsvRow[] {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: BulkMappingCsvRow[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;
    if (
      i === 0 &&
      /user|device|pin|id/i.test(cols[0]) &&
      /name|code|emp|roll|system|email|identif|target|match/i.test(cols[1])
    ) {
      continue;
    }
    const deviceUserId = cols[0];
    const identifier = cols[1];
    const deviceScope = cols[2] ? cols[2].toUpperCase() : 'ALL';
    if (!deviceUserId || !identifier) continue;
    rows.push({ deviceUserId, identifier, deviceScope });
  }
  return rows;
}

export function formatCurrentTimeBD(): { date: string; time: string } {
  const now = new Date();
  const parsed = parsePunchTimestampBD(now.toISOString());
  if (parsed) return { date: parsed.date, time: parsed.time };
  return {
    date: `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`,
    time: `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`,
  };
}
