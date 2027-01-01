import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isIpAllowed,
  matchesIpOrCidr,
  parseAllowedIpList,
} from '../lib/server/ip-allowlist.ts';
import {
  classifyPunchStatus,
  computeLateMinutes,
  computePunchDedupKey,
  generateDeviceToken,
  normalizeHikvisionIsapiPayload,
  normalizeZktecoAdmsPayload,
  parseBiometricCsv,
  parseBulkMappingCsv,
  resolveExpectedStartTime,
  summarizeDailyPunches,
  verifyDeviceTokenHash,
} from '../lib/server/biometric-adapter.ts';

test('IP allowlist permits everything when unconfigured and enforces exact/CIDR when set', () => {
  assert.equal(isIpAllowed('203.0.113.10', []), true);
  const rules = parseAllowedIpList('103.48.16.5, 203.0.113.0/24; 198.51.100.12');
  assert.equal(rules.length, 3);
  assert.equal(isIpAllowed('103.48.16.5', rules), true);
  assert.equal(isIpAllowed('::ffff:103.48.16.5', rules), true);
  assert.equal(isIpAllowed('203.0.113.42', rules), true);
  assert.equal(isIpAllowed('203.0.114.1', rules), false);
  assert.equal(matchesIpOrCidr('10.0.0.5', '10.0.0.0/8'), true);
});

test('ZKTeco ADMS ATTLOG parser extracts punches and skips header lines', () => {
  const sample = [
    'table=ATTLOG',
    '1042\t2026-01-15 08:12:34\t0\t15',
    '1043\t2026-01-15 08:25:00\t1\t1',
  ].join('\n');
  const parsed = normalizeZktecoAdmsPayload(sample, 'ZK-GATE-01');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].deviceUserId, '1042');
  assert.equal(parsed[0].date, '2026-01-15');
  assert.equal(parsed[0].time, '08:12:34');
  assert.equal(parsed[0].direction, 'in');
  assert.equal(parsed[1].direction, 'out');
});

test('Hikvision ISAPI parser handles both JSON and XML event payloads', () => {
  const fromJson = normalizeHikvisionIsapiPayload(
    {
      deviceID: 'HIK-01',
      dateTime: '2026-01-15T08:09:00+06:00',
      AccessControllerEvent: {
        employeeNoString: '2001',
        currentVerifyMode: 'faceOrCard',
        attendanceStatus: 'checkIn',
      },
    },
    'FALLBACK'
  );
  assert.equal(fromJson.length, 1);
  assert.equal(fromJson[0].deviceSerial, 'HIK-01');
  assert.equal(fromJson[0].deviceUserId, '2001');
  assert.equal(fromJson[0].time, '08:09:00');

  const xml =
    '<EventNotificationAlert><dateTime>2026-01-15T08:14:00+06:00</dateTime><AccessControllerEvent><employeeNoString>2002</employeeNoString><serialNo>HIK-XML</serialNo></AccessControllerEvent></EventNotificationAlert>';
  const fromXml = normalizeHikvisionIsapiPayload(xml, 'FALLBACK');
  assert.equal(fromXml.length, 1);
  assert.equal(fromXml[0].deviceUserId, '2002');
  assert.equal(fromXml[0].deviceSerial, 'HIK-XML');
});

test('CSV parser skips optional header row and deduplication collapses same-minute scans', () => {
  const csv = 'deviceUserId,timestamp\n1042,2026-01-15 08:12:10\n1042,2026-01-15 08:12:49';
  const rows = parseBiometricCsv(csv, 'ZK-CSV');
  assert.equal(rows.length, 2);
  const k1 = computePunchDedupKey('ZK-CSV', rows[0].deviceUserId, rows[0].date, rows[0].time);
  const k2 = computePunchDedupKey('ZK-CSV', rows[1].deviceUserId, rows[1].date, rows[1].time);
  assert.equal(k1, k2);
});

test('Shift grace classifier marks Present vs Late accurately and device token hash verifies cleanly', () => {
  assert.equal(classifyPunchStatus('08:15', '08:00', 15), 'P');
  assert.equal(classifyPunchStatus('08:16', '08:00', 15), 'L');
  const pair = generateDeviceToken();
  assert.equal(verifyDeviceTokenHash(pair.plaintext, pair.hash), true);
  assert.equal(verifyDeviceTokenHash('wrong_token', pair.hash), false);
});

test('Shift start priority chain resolves person → role/shift → device fallback', () => {
  assert.equal(
    resolveExpectedStartTime({
      personStartTime: '09:15',
      roleShiftStartTime: '08:30',
      deviceStartTime: '08:00',
    }),
    '09:15'
  );
  assert.equal(
    resolveExpectedStartTime({
      personStartTime: '',
      roleShiftStartTime: '12:00',
      deviceStartTime: '08:00',
    }),
    '12:00'
  );
  assert.equal(
    resolveExpectedStartTime({
      personStartTime: null,
      roleShiftStartTime: 'invalid',
      deviceStartTime: '07:45',
    }),
    '07:45'
  );
  assert.equal(resolveExpectedStartTime({}), '08:00');
});

test('Cross-device First-In / Last-Out handles out-of-order punches and checkout cooldown', () => {
  const merged = summarizeDailyPunches(
    [
      { deviceId: 'dev-office', deviceName: 'Admin Room', time: '16:10:00' },
      { deviceId: 'dev-gate', deviceName: 'Main Gate', time: '08:50:00' },
      { deviceId: 'dev-gate', deviceName: 'Main Gate', time: '12:30:00' },
    ],
    { expectedStartTime: '08:30', gracePeriodMinutes: 15, minCheckoutGapMinutes: 5 }
  );
  assert.ok(merged);
  assert.equal(merged.checkIn, '08:50:00');
  assert.equal(merged.checkOut, '16:10:00');
  assert.equal(merged.status, 'L');
  assert.equal(merged.lateMinutes, 20);
  assert.equal(merged.workedMinutes, 440);
  assert.equal(merged.punchCount, 3);
  assert.equal(merged.deviceTrail[0].deviceName, 'Main Gate');
  assert.equal(merged.deviceTrail[2].deviceName, 'Admin Room');

  // Double-tap 2 minutes apart should NOT count as checkOut
  const doubleTap = summarizeDailyPunches(
    [
      { deviceId: 'dev-gate', deviceName: 'Main Gate', time: '08:05:00' },
      { deviceId: 'dev-gate', deviceName: 'Main Gate', time: '08:07:00' },
    ],
    { expectedStartTime: '08:00', gracePeriodMinutes: 15, minCheckoutGapMinutes: 5 }
  );
  assert.ok(doubleTap);
  assert.equal(doubleTap.status, 'P');
  assert.equal(doubleTap.lateMinutes, 0);
  assert.equal(doubleTap.checkOut, undefined);
  assert.equal(doubleTap.workedMinutes, 0);
  assert.equal(computeLateMinutes('08:15', '08:00', 15), 0);
  assert.equal(computeLateMinutes('08:22', '08:00', 15), 22);
});

test('Bulk mapping CSV parser skips header and uppercases device serial scope', () => {
  const rows = parseBulkMappingCsv(
    'deviceUserId,identifier,deviceSerial\n101,EMP-001,zk-staff\n1001,BHS-2026-0001'
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    deviceUserId: '101',
    identifier: 'EMP-001',
    deviceScope: 'ZK-STAFF',
  });
  assert.deepEqual(rows[1], {
    deviceUserId: '1001',
    identifier: 'BHS-2026-0001',
    deviceScope: 'ALL',
  });
});
