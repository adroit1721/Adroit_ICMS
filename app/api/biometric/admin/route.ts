import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import { SettingsDocument, ensureSettingsDoc, stripMongoDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  formatCurrentTimeBD,
  generateDeviceToken,
  isValidHHmm,
  parseBiometricCsv,
  parsePunchTimestampBD,
} from '@/lib/server/biometric-adapter';
import {
  StoredBiometricDevice,
  applyMappingToUnmappedPunches,
  ingestBiometricPunches,
  normalizeStaffCategory,
  resolveBiometricSettings,
  stripDeviceSecret,
} from '@/lib/server/biometric-service';
import type {
  BiometricDeviceScope,
  BiometricMapping,
  BiometricPunchEvent,
  BiometricSettings,
  BiometricVendor,
  ShiftType,
  Student,
  Teacher,
} from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_VENDORS = new Set<BiometricVendor>(['zkteco', 'hikvision', 'generic']);
const VALID_SCOPES = new Set<BiometricDeviceScope>(['staff', 'students', 'mixed']);
const VALID_SHIFTS = new Set<ShiftType>(['Morning', 'Day']);

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager'])) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  try {
    const db = await getDb();
    const settingsDoc = await ensureSettingsDoc(db);
    const settings = resolveBiometricSettings(settingsDoc.instituteRules?.biometricSettings);

    const [rawDevices, rawMappings, rawUnmapped, rawRecent, students, teachers] = await Promise.all([
      db.collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES).find({}).sort({ createdAt: -1 }).toArray(),
      db.collection<BiometricMapping>(COLLECTIONS.BIOMETRIC_MAPPINGS).find({}).sort({ updatedAt: -1 }).limit(300).toArray(),
      db.collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES).find({ status: 'unmapped' }).sort({ punchedAt: -1 }).limit(100).toArray(),
      db.collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES).find({}).sort({ punchedAt: -1 }).limit(50).toArray(),
      db.collection<Student>(COLLECTIONS.STUDENTS).find({ status: 'Active' }).project({ id: 1, fullName: 1, systemId: 1, rollNumber: 1, className: 1, sectionName: 1 }).limit(500).toArray(),
      db.collection<Teacher>(COLLECTIONS.TEACHERS).find({}).project({ id: 1, name: 1, employeeId: 1, designation: 1, staffCategory: 1, email: 1, attendanceStartTime: 1 }).limit(300).toArray(),
    ]);

    return NextResponse.json({
      ok: true,
      settings,
      devices: rawDevices.map(stripDeviceSecret),
      mappings: rawMappings.map((m) => stripMongoDoc(m as unknown as Record<string, unknown>)),
      unmappedPunches: rawUnmapped.map((p) => stripMongoDoc(p as unknown as Record<string, unknown>)),
      recentPunches: rawRecent.map((p) => stripMongoDoc(p as unknown as Record<string, unknown>)),
      directory: {
        students: students.map((s) => stripMongoDoc(s as unknown as Record<string, unknown>)),
        teachers: teachers.map((t) => {
          const clean = stripMongoDoc(t as unknown as Record<string, unknown>) as Record<string, unknown>;
          clean.staffCategory = normalizeStaffCategory(clean.staffCategory as string | undefined);
          return clean;
        }),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load biometric data.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!assertTrustedOrigin(req)) {
    return NextResponse.json({ error: 'Untrusted request origin.' }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  if (!hasAdminRole(session, ['Admin', 'Institute Manager'])) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as Record<string, unknown>;
    const action = String(body.action || '').trim();
    const db = await getDb();
    const now = new Date().toISOString();

    if (action === 'updateSettings') {
      const settingsDoc = await ensureSettingsDoc(db);
      const current = resolveBiometricSettings(settingsDoc.instituteRules?.biometricSettings);
      const updates = (body.settings || {}) as Partial<BiometricSettings>;
      const next: BiometricSettings = {
        enabled: updates.enabled !== undefined ? Boolean(updates.enabled) : current.enabled,
        gracePeriodMinutes:
          updates.gracePeriodMinutes !== undefined
            ? Math.min(120, Math.max(0, Number(updates.gracePeriodMinutes) || 0))
            : current.gracePeriodMinutes,
        absentCutoffTime:
          isValidHHmm(updates.absentCutoffTime)
            ? updates.absentCutoffTime
            : current.absentCutoffTime,
        morningStartTime: isValidHHmm(updates.morningStartTime)
          ? updates.morningStartTime
          : current.morningStartTime,
        dayStartTime: isValidHHmm(updates.dayStartTime)
          ? updates.dayStartTime
          : current.dayStartTime,
        staffStartTime: isValidHHmm(updates.staffStartTime)
          ? updates.staffStartTime
          : current.staffStartTime,
        minCheckoutGapMinutes:
          updates.minCheckoutGapMinutes !== undefined
            ? Math.min(180, Math.max(1, Number(updates.minCheckoutGapMinutes) || 5))
            : current.minCheckoutGapMinutes,
        respectManualOverrides:
          updates.respectManualOverrides !== undefined
            ? Boolean(updates.respectManualOverrides)
            : current.respectManualOverrides,
        respectApprovedLeaves:
          updates.respectApprovedLeaves !== undefined
            ? Boolean(updates.respectApprovedLeaves)
            : current.respectApprovedLeaves,
        autoSyncToAttendanceSheet:
          updates.autoSyncToAttendanceSheet !== undefined
            ? Boolean(updates.autoSyncToAttendanceSheet)
            : current.autoSyncToAttendanceSheet,
      };
      await db.collection<SettingsDocument>(COLLECTIONS.SETTINGS).updateOne(
        { _id: 'primary' },
        { $set: { 'instituteRules.biometricSettings': next, updatedAt: now } }
      );
      await bumpSyncVersion(db, 'settings');
      await writeAuditLog(db, {
        req,
        session,
        action: 'biometric.settings_updated',
        targetType: 'settings',
        targetId: 'biometric',
        summary: `Updated biometric settings (enabled: ${next.enabled})`,
      });
      return NextResponse.json({ ok: true, settings: next });
    }

    if (action === 'createDevice') {
      const name = String(body.name || '').trim();
      const serialNumber = String(body.serialNumber || '').trim().toUpperCase();
      const vendorRaw = String(body.vendor || 'zkteco').toLowerCase() as BiometricVendor;
      const scopeRaw = String(body.scope || 'mixed').toLowerCase() as BiometricDeviceScope;
      const shiftRaw = String(body.shift || 'Morning') as ShiftType;
      const shiftStartTime =
        typeof body.shiftStartTime === 'string' && /^\d{2}:\d{2}$/.test(body.shiftStartTime)
          ? body.shiftStartTime
          : '08:00';
      const location = String(body.location || '').trim();

      if (!name || !serialNumber) {
        return NextResponse.json(
          { error: 'Device name and serial number are required.' },
          { status: 400 }
        );
      }
      const existing = await db
        .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
        .findOne({ serialNumber });
      if (existing) {
        return NextResponse.json(
          { error: 'A device with this serial number already exists.' },
          { status: 409 }
        );
      }

      const tokenPair = generateDeviceToken();
      const doc: StoredBiometricDevice = {
        id: `dev-${crypto.randomUUID()}`,
        name,
        vendor: VALID_VENDORS.has(vendorRaw) ? vendorRaw : 'generic',
        serialNumber,
        scope: VALID_SCOPES.has(scopeRaw) ? scopeRaw : 'mixed',
        shift: VALID_SHIFTS.has(shiftRaw) ? shiftRaw : 'Morning',
        shiftStartTime,
        location: location || undefined,
        enabled: true,
        tokenPrefix: tokenPair.prefix,
        tokenHash: tokenPair.hash,
        lastPunchCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      await db.collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES).insertOne(doc);
      await writeAuditLog(db, {
        req,
        session,
        action: 'biometric.device_created',
        targetType: 'biometric_device',
        targetId: doc.id,
        summary: `Registered biometric device ${doc.name} (${doc.vendor}, SN: ${doc.serialNumber})`,
      });
      return NextResponse.json({
        ok: true,
        device: stripDeviceSecret(doc),
        // Shown strictly ONCE on creation — only SHA-256 hash is persisted
        oneTimeToken: tokenPair.plaintext,
      });
    }

    if (action === 'toggleDevice') {
      const id = String(body.id || '').trim();
      const enabled = Boolean(body.enabled);
      await db
        .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
        .updateOne({ id }, { $set: { enabled, updatedAt: now } });
      return NextResponse.json({ ok: true });
    }

    if (action === 'rotateDeviceToken') {
      const id = String(body.id || '').trim();
      const tokenPair = generateDeviceToken();
      const res = await db
        .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
        .updateOne(
          { id },
          {
            $set: {
              tokenHash: tokenPair.hash,
              tokenPrefix: tokenPair.prefix,
              updatedAt: now,
            },
          }
        );
      if (!res.matchedCount) {
        return NextResponse.json({ error: 'Device not found.' }, { status: 404 });
      }
      return NextResponse.json({ ok: true, oneTimeToken: tokenPair.plaintext, tokenPrefix: tokenPair.prefix });
    }

    if (action === 'deleteDevice') {
      const id = String(body.id || '').trim();
      await db.collection(COLLECTIONS.BIOMETRIC_DEVICES).deleteOne({ id });
      return NextResponse.json({ ok: true });
    }

    if (action === 'upsertMapping') {
      const deviceId = String(body.deviceId || 'ALL').trim() || 'ALL';
      const deviceUserId = String(body.deviceUserId || '').trim();
      const targetType = body.targetType === 'teacher' ? 'teacher' : 'student';
      const targetId = String(body.targetId || '').trim();
      if (!deviceUserId || !targetId) {
        return NextResponse.json(
          { error: 'Device User ID and target Student/Teacher are required.' },
          { status: 400 }
        );
      }

      let targetName = '';
      let codeOrRoll = '';
      if (targetType === 'student') {
        const s = await db.collection<Student>(COLLECTIONS.STUDENTS).findOne({ id: targetId });
        if (!s) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
        targetName = s.fullName;
        codeOrRoll = s.systemId || `Roll ${s.rollNumber}`;
      } else {
        const t = await db.collection<Teacher>(COLLECTIONS.TEACHERS).findOne({ id: targetId });
        if (!t) return NextResponse.json({ error: 'Teacher not found.' }, { status: 404 });
        targetName = t.name;
        codeOrRoll = t.employeeId || t.designation || '';
      }

      const mapping: BiometricMapping = {
        id: `bmap-${crypto.randomUUID()}`,
        deviceId,
        deviceUserId,
        targetType,
        targetId,
        targetName,
        codeOrRoll,
        createdAt: now,
        updatedAt: now,
      };
      await db.collection<BiometricMapping>(COLLECTIONS.BIOMETRIC_MAPPINGS).updateOne(
        { deviceId, deviceUserId },
        {
          $set: {
            targetType,
            targetId,
            targetName,
            codeOrRoll,
            updatedAt: now,
          },
          $setOnInsert: { id: mapping.id, createdAt: now },
        },
        { upsert: true }
      );

      // Apply retroactively to any waiting unmapped punches for this ID
      const retro = await applyMappingToUnmappedPunches(db, mapping);
      return NextResponse.json({ ok: true, mapping, ...retro });
    }

    if (action === 'bulkUpsertMappings') {
      const entries = Array.isArray(body.entries) ? body.entries : [];
      if (entries.length === 0) {
        return NextResponse.json({ error: 'Provide at least one mapping entry.' }, { status: 400 });
      }
      const capped = entries.slice(0, 500) as Array<Record<string, unknown>>;
      const [allStudents, allTeachers, allDevices] = await Promise.all([
        db.collection<Student>(COLLECTIONS.STUDENTS).find({}).project({ id: 1, fullName: 1, systemId: 1, rollNumber: 1 }).toArray(),
        db.collection<Teacher>(COLLECTIONS.TEACHERS).find({}).project({ id: 1, name: 1, employeeId: 1, designation: 1 }).toArray(),
        db.collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES).find({}).project({ id: 1, serialNumber: 1 }).toArray(),
      ]);
      const studentMap = new Map(allStudents.map((s) => [s.id, s]));
      const teacherMap = new Map(allTeachers.map((t) => [t.id, t]));
      const deviceBySerial = new Map(allDevices.map((d) => [d.serialNumber.toUpperCase(), d.id]));
      const deviceById = new Set(allDevices.map((d) => d.id));

      let linked = 0;
      let skipped = 0;
      let resolved = 0;
      let syncedSheets = 0;
      let syncedStaffRecords = 0;

      for (const item of capped) {
        const deviceUserId = String(item.deviceUserId || '').trim();
        const targetType = item.targetType === 'teacher' ? 'teacher' : 'student';
        const targetId = String(item.targetId || '').trim();
        const rawDev = String(item.deviceId || 'ALL').trim();
        const deviceId =
          rawDev === 'ALL' || deviceById.has(rawDev)
            ? rawDev
            : deviceBySerial.get(rawDev.toUpperCase()) || 'ALL';

        if (!deviceUserId || !targetId) {
          skipped += 1;
          continue;
        }
        let targetName = '';
        let codeOrRoll = '';
        if (targetType === 'student') {
          const s = studentMap.get(targetId);
          if (!s) {
            skipped += 1;
            continue;
          }
          targetName = s.fullName;
          codeOrRoll = s.systemId || `Roll ${s.rollNumber}`;
        } else {
          const t = teacherMap.get(targetId);
          if (!t) {
            skipped += 1;
            continue;
          }
          targetName = t.name;
          codeOrRoll = t.employeeId || t.designation || '';
        }

        const mapping: BiometricMapping = {
          id: `bmap-${crypto.randomUUID()}`,
          deviceId,
          deviceUserId,
          targetType,
          targetId,
          targetName,
          codeOrRoll,
          createdAt: now,
          updatedAt: now,
        };
        await db.collection<BiometricMapping>(COLLECTIONS.BIOMETRIC_MAPPINGS).updateOne(
          { deviceId, deviceUserId },
          {
            $set: { targetType, targetId, targetName, codeOrRoll, updatedAt: now },
            $setOnInsert: { id: mapping.id, createdAt: now },
          },
          { upsert: true }
        );
        linked += 1;
        const retro = await applyMappingToUnmappedPunches(db, mapping);
        resolved += retro.resolved;
        syncedSheets += retro.syncedSheets;
        syncedStaffRecords += retro.syncedStaffRecords;
      }

      await writeAuditLog(db, {
        req,
        session,
        action: 'biometric.bulk_mapping',
        targetType: 'biometric_mapping',
        targetId: 'bulk',
        summary: `Bulk linked ${linked} biometric user IDs (skipped ${skipped}, retroactively applied ${resolved} punches)`,
      });

      return NextResponse.json({
        ok: true,
        linked,
        skipped,
        resolved,
        syncedSheets,
        syncedStaffRecords,
      });
    }

    if (action === 'deleteMapping') {
      const id = String(body.id || '').trim();
      await db.collection(COLLECTIONS.BIOMETRIC_MAPPINGS).deleteOne({ id });
      return NextResponse.json({ ok: true });
    }

    if (action === 'simulatePunch') {
      const deviceId = String(body.deviceId || '').trim();
      const deviceUserId = String(body.deviceUserId || '').trim();
      const timestampRaw = String(body.timestamp || '').trim();
      const deviceDoc = await db
        .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
        .findOne({ id: deviceId });
      if (!deviceDoc) {
        return NextResponse.json({ error: 'Select a registered device first.' }, { status: 404 });
      }
      if (!deviceUserId) {
        return NextResponse.json({ error: 'Enter a Device User ID to simulate.' }, { status: 400 });
      }
      const parsed = timestampRaw ? parsePunchTimestampBD(timestampRaw) : null;
      const fallback = formatCurrentTimeBD();
      const date = parsed?.date || fallback.date;
      const time = parsed?.time || fallback.time;
      const iso = parsed?.iso || new Date().toISOString();

      const summary = await ingestBiometricPunches(
        db,
        stripDeviceSecret(deviceDoc),
        [
          {
            deviceSerial: deviceDoc.serialNumber,
            deviceUserId,
            punchedAt: iso,
            date,
            time,
            direction: 'in',
            verifyMode: 'simulator',
          },
        ],
        'simulator'
      );
      return NextResponse.json({ ok: true, ...summary, date, time });
    }

    if (action === 'importCsv') {
      const deviceId = String(body.deviceId || '').trim();
      const csvText = String(body.csvText || '');
      const deviceDoc = await db
        .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
        .findOne({ id: deviceId });
      if (!deviceDoc) {
        return NextResponse.json({ error: 'Select a registered device first.' }, { status: 404 });
      }
      const punches = parseBiometricCsv(csvText, deviceDoc.serialNumber);
      if (punches.length === 0) {
        return NextResponse.json(
          { error: 'No valid CSV rows found. Use: deviceUserId,YYYY-MM-DD HH:mm:ss' },
          { status: 400 }
        );
      }
      const summary = await ingestBiometricPunches(
        db,
        stripDeviceSecret(deviceDoc),
        punches.slice(0, 1000),
        'csv'
      );
      return NextResponse.json({ ok: true, ...summary });
    }

    return NextResponse.json({ error: 'Unsupported biometric admin action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Biometric admin operation failed.' },
      { status: 500 }
    );
  }
}
