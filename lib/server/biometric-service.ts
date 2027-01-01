import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import { COLLECTIONS, bumpSyncVersion } from './mongodb';
import { ensureSettingsDoc, stripMongoDoc } from './erp-repository';
import {
  AttendanceEntry,
  AttendanceRecord,
  BiometricDevice,
  BiometricMapping,
  BiometricPunchEvent,
  BiometricPunchSource,
  BiometricSettings,
  LeaveRequest,
  StaffAttendanceRecord,
  Student,
  Teacher,
} from '@/lib/types';
import {
  DEFAULT_BIOMETRIC_SETTINGS,
  NormalizedPunchInput,
  classifyPunchStatus,
  computePunchDedupKey,
  isValidHHmm,
  resolveExpectedStartTime,
  summarizeDailyPunches,
} from './biometric-adapter';
import {
  normalizeGroupKey,
  normalizeSectionKey,
  normalizeShift,
} from './attendance-policy';

export interface StoredBiometricDevice extends BiometricDevice {
  tokenHash: string;
}

export function stripDeviceSecret(doc: StoredBiometricDevice): BiometricDevice {
  const clean = stripMongoDoc(doc as unknown as Record<string, unknown>) as Record<string, unknown>;
  delete clean.tokenHash;
  return clean as unknown as BiometricDevice;
}

export function normalizeStaffCategory(raw?: string | null): 'Teacher' | 'Staff' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'staff' || s === 'administration' || s === 'support') return 'Staff';
  return 'Teacher';
}

export function resolveBiometricSettings(raw?: Partial<BiometricSettings>): BiometricSettings {
  const graceRaw = Number(raw?.gracePeriodMinutes);
  const gapRaw = Number(raw?.minCheckoutGapMinutes);
  return {
    ...DEFAULT_BIOMETRIC_SETTINGS,
    ...(raw || {}),
    enabled: Boolean(raw?.enabled ?? false),
    gracePeriodMinutes: Number.isFinite(graceRaw)
      ? Math.min(120, Math.max(0, Math.round(graceRaw)))
      : DEFAULT_BIOMETRIC_SETTINGS.gracePeriodMinutes,
    morningStartTime: isValidHHmm(raw?.morningStartTime)
      ? raw.morningStartTime.trim()
      : DEFAULT_BIOMETRIC_SETTINGS.morningStartTime,
    dayStartTime: isValidHHmm(raw?.dayStartTime)
      ? raw.dayStartTime.trim()
      : DEFAULT_BIOMETRIC_SETTINGS.dayStartTime,
    staffStartTime: isValidHHmm(raw?.staffStartTime)
      ? raw.staffStartTime.trim()
      : DEFAULT_BIOMETRIC_SETTINGS.staffStartTime,
    minCheckoutGapMinutes: Number.isFinite(gapRaw)
      ? Math.min(180, Math.max(1, Math.round(gapRaw)))
      : DEFAULT_BIOMETRIC_SETTINGS.minCheckoutGapMinutes,
  };
}

export interface IngestPunchesSummary {
  total: number;
  applied: number;
  unmapped: number;
  duplicate: number;
  ignored: number;
  syncedSheets: number;
  syncedStaffRecords: number;
}

async function buildDeviceNameMap(db: Db): Promise<Map<string, string>> {
  const devices = await db
    .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
    .find({})
    .project({ id: 1, name: 1, location: 1 })
    .toArray();
  const map = new Map<string, string>();
  for (const d of devices) {
    const label = d.location ? `${d.name} (${d.location})` : d.name;
    map.set(d.id, label || d.id);
  }
  return map;
}

async function buildDeviceStartTimeMap(db: Db): Promise<Map<string, string>> {
  const devices = await db
    .collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES)
    .find({})
    .project({ id: 1, shiftStartTime: 1 })
    .toArray();
  const map = new Map<string, string>();
  for (const d of devices) {
    if (isValidHHmm(d.shiftStartTime)) map.set(d.id, d.shiftStartTime);
  }
  return map;
}

/**
 * Ingests normalized punches into biometric_punches with deduplication, maps them against
 * biometric_mappings (never losing unmapped IDs), and runs cross-device First-In / Last-Out
 * rollups into BOTH student AttendanceRecord sheets and staff_attendance_records.
 */
export async function ingestBiometricPunches(
  db: Db,
  device: BiometricDevice,
  punches: NormalizedPunchInput[],
  source: BiometricPunchSource
): Promise<IngestPunchesSummary> {
  const settingsDoc = await ensureSettingsDoc(db);
  const bioSettings = resolveBiometricSettings(settingsDoc.instituteRules?.biometricSettings);
  const now = new Date().toISOString();

  const summary: IngestPunchesSummary = {
    total: punches.length,
    applied: 0,
    unmapped: 0,
    duplicate: 0,
    ignored: 0,
    syncedSheets: 0,
    syncedStaffRecords: 0,
  };

  if (punches.length === 0) return summary;

  // Preload mappings matching this device or global ('ALL')
  const rawMappings = await db
    .collection<BiometricMapping>(COLLECTIONS.BIOMETRIC_MAPPINGS)
    .find({ deviceId: { $in: [device.id, 'ALL'] } })
    .toArray();
  const mappingMap = new Map<string, BiometricMapping>();
  for (const m of rawMappings) {
    // Device-specific mapping overrides 'ALL'
    if (m.deviceId === 'ALL' && !mappingMap.has(m.deviceUserId)) {
      mappingMap.set(m.deviceUserId, m);
    } else if (m.deviceId === device.id) {
      mappingMap.set(m.deviceUserId, m);
    }
  }

  const affectedStudentsByDate = new Map<string, Set<string>>();
  const affectedStaffByDate = new Map<string, Set<string>>();

  for (const p of punches) {
    const dedupKey = computePunchDedupKey(device.serialNumber, p.deviceUserId, p.date, p.time);
    const existing = await db
      .collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES)
      .findOne({ dedupKey });
    if (existing) {
      summary.duplicate += 1;
      continue;
    }

    const mapping = mappingMap.get(p.deviceUserId);
    const initialClassified = classifyPunchStatus(
      p.time.slice(0, 5),
      device.shiftStartTime || '08:00',
      bioSettings.gracePeriodMinutes
    );

    let status: BiometricPunchEvent['status'] = 'unmapped';
    let note: string | undefined;

    if (mapping) {
      if (device.scope === 'staff' && mapping.targetType !== 'teacher') {
        status = 'ignored';
        note = 'Ignored: student ID scanned on staff-only device.';
        summary.ignored += 1;
      } else if (device.scope === 'students' && mapping.targetType !== 'student') {
        status = 'ignored';
        note = 'Ignored: teacher/staff ID scanned on student-only device.';
        summary.ignored += 1;
      } else {
        status = 'applied';
        summary.applied += 1;
        if (mapping.targetType === 'student') {
          let set = affectedStudentsByDate.get(p.date);
          if (!set) {
            set = new Set();
            affectedStudentsByDate.set(p.date, set);
          }
          set.add(mapping.targetId);
        } else {
          let set = affectedStaffByDate.get(p.date);
          if (!set) {
            set = new Set();
            affectedStaffByDate.set(p.date, set);
          }
          set.add(mapping.targetId);
        }
      }
    } else {
      summary.unmapped += 1;
      note = 'Waiting in Unmapped Queue for Admin ID link.';
    }

    const eventDoc: BiometricPunchEvent = {
      id: `bp-${crypto.randomUUID()}`,
      dedupKey,
      deviceId: device.id,
      deviceSerial: device.serialNumber,
      vendor: device.vendor,
      deviceUserId: p.deviceUserId,
      punchedAt: p.punchedAt,
      date: p.date,
      time: p.time,
      direction: p.direction,
      verifyMode: p.verifyMode,
      source,
      mappedTargetType: mapping?.targetType,
      mappedTargetId: mapping?.targetId,
      mappedTargetName: mapping?.targetName,
      status,
      classifiedStatus: mapping ? initialClassified : undefined,
      note,
      createdAt: now,
    };

    try {
      await db.collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES).insertOne(eventDoc);
    } catch {
      summary.duplicate += 1;
    }
  }

  // Update device heartbeat metadata
  await db.collection<StoredBiometricDevice>(COLLECTIONS.BIOMETRIC_DEVICES).updateOne(
    { id: device.id },
    {
      $set: { lastSeenAt: now, updatedAt: now },
      $inc: { lastPunchCount: summary.applied + summary.unmapped },
    }
  );

  // Recompute cross-device First-In / Last-Out summaries for affected students and staff
  if (bioSettings.autoSyncToAttendanceSheet) {
    if (affectedStudentsByDate.size > 0) {
      summary.syncedSheets = await recomputeStudentPunchesAcrossDevices(
        db,
        affectedStudentsByDate,
        bioSettings,
        device.name
      );
    }
    if (affectedStaffByDate.size > 0) {
      summary.syncedStaffRecords = await recomputeStaffPunchesAcrossDevices(
        db,
        affectedStaffByDate,
        bioSettings
      );
    }
  }

  await bumpSyncVersion(db, 'attendance');
  return summary;
}

/**
 * Recomputes student status ('P' | 'L') from ALL applied punches across ALL devices for each
 * affected (date, studentId), using person shift default → device fallback priority.
 */
export async function recomputeStudentPunchesAcrossDevices(
  db: Db,
  affectedByDate: Map<string, Set<string>>,
  bioSettings: BiometricSettings,
  sourceLabel = 'Biometric Sync'
): Promise<number> {
  const deviceStartMap = await buildDeviceStartTimeMap(db);
  const updatesByDate = new Map<string, Map<string, 'P' | 'L'>>();

  for (const [date, studentIdSet] of affectedByDate.entries()) {
    const studentIds = Array.from(studentIdSet);
    if (studentIds.length === 0) continue;

    const [students, punches] = await Promise.all([
      db
        .collection<Student>(COLLECTIONS.STUDENTS)
        .find({ id: { $in: studentIds }, status: 'Active' })
        .toArray(),
      db
        .collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES)
        .find({
          date,
          status: 'applied',
          mappedTargetType: 'student',
          mappedTargetId: { $in: studentIds },
        })
        .toArray(),
    ]);

    const studentMap = new Map(students.map((s) => [s.id, s]));
    const punchesByStudent = new Map<string, BiometricPunchEvent[]>();
    for (const ev of punches) {
      if (!ev.mappedTargetId) continue;
      const list = punchesByStudent.get(ev.mappedTargetId) || [];
      list.push(ev);
      punchesByStudent.set(ev.mappedTargetId, list);
    }

    const statusMap = new Map<string, 'P' | 'L'>();
    for (const [studentId, list] of punchesByStudent.entries()) {
      const stu = studentMap.get(studentId);
      if (!stu || list.length === 0) continue;
      const sorted = [...list].sort((a, b) => a.time.localeCompare(b.time));
      const first = sorted[0];
      const shift = normalizeShift(stu.shift);
      const roleShiftStart =
        shift === 'Day' ? bioSettings.dayStartTime : bioSettings.morningStartTime;
      const expectedStart = resolveExpectedStartTime({
        roleShiftStartTime: roleShiftStart,
        deviceStartTime: deviceStartMap.get(first.deviceId),
      });
      const rollup = summarizeDailyPunches(
        sorted.map((p) => ({ deviceId: p.deviceId, deviceName: p.deviceSerial, time: p.time })),
        {
          expectedStartTime: expectedStart,
          gracePeriodMinutes: bioSettings.gracePeriodMinutes,
          minCheckoutGapMinutes: bioSettings.minCheckoutGapMinutes,
        }
      );
      if (rollup) {
        statusMap.set(studentId, rollup.status);
      }
    }

    if (statusMap.size > 0) {
      updatesByDate.set(date, statusMap);
    }
  }

  if (updatesByDate.size === 0) return 0;
  return syncStudentPunchesToSheets(db, updatesByDate, bioSettings, sourceLabel);
}

/**
 * Recomputes Teacher & Staff daily attendance records across ALL devices using
 * First-In / Last-Out and strict start-time priority (person → role/shift → device fallback).
 * Never overwrites manual adjustments or approved leave entries.
 */
export async function recomputeStaffPunchesAcrossDevices(
  db: Db,
  affectedByDate: Map<string, Set<string>>,
  bioSettings: BiometricSettings
): Promise<number> {
  const [deviceNameMap, deviceStartMap] = await Promise.all([
    buildDeviceNameMap(db),
    buildDeviceStartTimeMap(db),
  ]);
  const now = new Date().toISOString();
  let updatedCount = 0;

  for (const [date, teacherIdSet] of affectedByDate.entries()) {
    const teacherIds = Array.from(teacherIdSet);
    if (teacherIds.length === 0) continue;

    const [teachers, punches, existingDocs] = await Promise.all([
      db
        .collection<Teacher>(COLLECTIONS.TEACHERS)
        .find({ id: { $in: teacherIds } })
        .toArray(),
      db
        .collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES)
        .find({
          date,
          status: 'applied',
          mappedTargetType: 'teacher',
          mappedTargetId: { $in: teacherIds },
        })
        .toArray(),
      db
        .collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS)
        .find({ date, teacherId: { $in: teacherIds } })
        .toArray(),
    ]);

    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const existingMap = new Map(existingDocs.map((d) => [d.teacherId, d]));
    const punchesByTeacher = new Map<string, BiometricPunchEvent[]>();
    for (const ev of punches) {
      if (!ev.mappedTargetId) continue;
      const list = punchesByTeacher.get(ev.mappedTargetId) || [];
      list.push(ev);
      punchesByTeacher.set(ev.mappedTargetId, list);
    }

    for (const [teacherId, list] of punchesByTeacher.entries()) {
      const teacher = teacherMap.get(teacherId);
      if (!teacher || list.length === 0) continue;
      const existing = existingMap.get(teacherId);

      // Protect manual corrections and approved leave entries from automatic overwrite
      if (
        existing &&
        (existing.source === 'leave' ||
          (existing.source === 'manual' && bioSettings.respectManualOverrides))
      ) {
        continue;
      }

      const sorted = [...list].sort((a, b) => a.time.localeCompare(b.time));
      const first = sorted[0];
      const shift = normalizeShift(teacher.shift);
      const roleShiftStart =
        bioSettings.staffStartTime ||
        (shift === 'Day' ? bioSettings.dayStartTime : bioSettings.morningStartTime);
      const expectedStartTime = resolveExpectedStartTime({
        personStartTime: teacher.attendanceStartTime,
        roleShiftStartTime: roleShiftStart,
        deviceStartTime: deviceStartMap.get(first.deviceId),
      });

      const rollup = summarizeDailyPunches(
        sorted.map((p) => ({
          deviceId: p.deviceId,
          deviceName: deviceNameMap.get(p.deviceId) || p.deviceSerial,
          time: p.time,
        })),
        {
          expectedStartTime,
          gracePeriodMinutes: bioSettings.gracePeriodMinutes,
          minCheckoutGapMinutes: bioSettings.minCheckoutGapMinutes,
        }
      );
      if (!rollup) continue;

      const staffCategory = normalizeStaffCategory(teacher.staffCategory);

      await db.collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS).updateOne(
        { date, teacherId },
        {
          $set: {
            name: teacher.name,
            employeeId: teacher.employeeId,
            designation: teacher.designation,
            staffCategory,
            shift,
            status: rollup.status,
            checkIn: rollup.checkIn,
            checkOut: rollup.checkOut,
            expectedStartTime,
            lateMinutes: rollup.lateMinutes,
            workedMinutes: rollup.workedMinutes,
            punchCount: rollup.punchCount,
            deviceTrail: rollup.deviceTrail,
            source: 'biometric',
            updatedBy: 'Biometric Sync',
            updatedAt: now,
          },
          $setOnInsert: {
            id: `satt-${crypto.randomUUID()}`,
            date,
            teacherId,
          },
        },
        { upsert: true }
      );
      updatedCount += 1;
    }
  }

  return updatedCount;
}

export async function syncStudentPunchesToSheets(
  db: Db,
  updatesByDate: Map<string, Map<string, 'P' | 'L'>>,
  bioSettings: BiometricSettings,
  sourceLabel = 'Biometric Sync'
): Promise<number> {
  let touchedSheets = 0;
  const now = new Date().toISOString();

  for (const [date, studentStatusMap] of updatesByDate.entries()) {
    const studentIds = Array.from(studentStatusMap.keys());
    const students = await db
      .collection<Student>(COLLECTIONS.STUDENTS)
      .find({ id: { $in: studentIds }, status: 'Active' })
      .toArray();
    if (students.length === 0) continue;

    // Load approved leave requests overlapping this date
    const leaveStudentIds = new Set<string>();
    if (bioSettings.respectApprovedLeaves) {
      const leaves = await db
        .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
        .find({
          studentId: { $in: studentIds },
          status: 'approved',
          startDate: { $lte: date },
          endDate: { $gte: date },
        })
        .toArray();
      for (const lv of leaves) leaveStudentIds.add(lv.studentId);
    }

    const buckets = new Map<
      string,
      { className: string; group: string; sectionName: string; shift: Student['shift']; students: Student[] }
    >();
    for (const s of students) {
      const shift = normalizeShift(s.shift);
      const group = normalizeGroupKey(s.group);
      const sectionName = normalizeSectionKey(s.sectionName);
      const key = `${s.className}|${group}|${sectionName}|${shift}`;
      let b = buckets.get(key);
      if (!b) {
        b = { className: s.className, group, sectionName, shift, students: [] };
        buckets.set(key, b);
      }
      b.students.push(s);
    }

    for (const bucket of buckets.values()) {
      const filter = {
        date,
        className: bucket.className,
        group: bucket.group,
        sectionName: bucket.sectionName,
        shift: bucket.shift,
        periodKey: 'DAY',
      };
      const existingRaw = await db
        .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
        .findOne(filter);
      const existing = existingRaw
        ? (stripMongoDoc(existingRaw as unknown as Record<string, unknown>) as unknown as AttendanceRecord)
        : null;

      // Never overwrite a locked/submitted manual teacher sheet when safeguard is enabled
      if (existing && bioSettings.respectManualOverrides && existing.takenByRole !== 'Biometric') {
        continue;
      }

      const entryMap = new Map<string, AttendanceEntry>();
      if (existing?.entries) {
        for (const e of existing.entries) entryMap.set(e.studentId, { ...e });
      }

      let changed = false;
      for (const stu of bucket.students) {
        if (leaveStudentIds.has(stu.id)) continue;
        const bioStatus = studentStatusMap.get(stu.id);
        if (!bioStatus) continue;

        const prev = entryMap.get(stu.id);
        if (
          prev &&
          bioSettings.respectManualOverrides &&
          existing?.takenByRole !== 'Biometric'
        ) {
          continue;
        }
        if (prev?.status === 'LV' && bioSettings.respectApprovedLeaves) continue;
        if (prev?.status === bioStatus) continue;

        entryMap.set(stu.id, {
          studentId: stu.id,
          rollNumber: String(stu.rollNumber ?? ''),
          fullName: stu.fullName,
          status: bioStatus,
          remark: `${sourceLabel} (${bioStatus === 'L' ? 'Late' : 'In'})`,
        });
        changed = true;
      }

      if (!changed) continue;
      const entries = Array.from(entryMap.values());
      const summary = {
        present: entries.filter((e) => e.status === 'P').length,
        absent: entries.filter((e) => e.status === 'A').length,
        late: entries.filter((e) => e.status === 'L').length,
        leave: entries.filter((e) => e.status === 'LV').length,
        total: entries.length,
      };

      await db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).updateOne(
        filter,
        {
          $set: {
            entries,
            summary,
            updatedAt: now,
            attendanceMode: 'day',
            takenById: existing?.takenById || 'biometric-system',
            takenByName: existing?.takenByName || sourceLabel,
            takenByRole: existing?.takenByRole || 'Biometric',
          },
          $setOnInsert: {
            id: `att-bio-${crypto.randomUUID()}`,
            date,
            className: bucket.className,
            group: bucket.group,
            sectionName: bucket.sectionName,
            shift: bucket.shift,
            periodKey: 'DAY',
            submittedAt: now,
          },
        },
        { upsert: true }
      );
      touchedSheets += 1;
    }
  }

  return touchedSheets;
}

/**
 * Retroactively links unmapped punch events for a deviceUserId to a resolved Student/Teacher
 * and recomputes cross-device attendance records for both students and staff.
 */
export async function applyMappingToUnmappedPunches(
  db: Db,
  mapping: BiometricMapping
): Promise<{ resolved: number; syncedSheets: number; syncedStaffRecords: number }> {
  const settingsDoc = await ensureSettingsDoc(db);
  const bioSettings = resolveBiometricSettings(settingsDoc.instituteRules?.biometricSettings);
  const query: Record<string, unknown> = {
    status: 'unmapped',
    deviceUserId: mapping.deviceUserId,
  };
  if (mapping.deviceId !== 'ALL') {
    query.deviceId = mapping.deviceId;
  }

  const unmapped = await db
    .collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES)
    .find(query)
    .toArray();

  if (unmapped.length === 0) return { resolved: 0, syncedSheets: 0, syncedStaffRecords: 0 };

  const affectedStudentsByDate = new Map<string, Set<string>>();
  const affectedStaffByDate = new Map<string, Set<string>>();
  let resolved = 0;

  for (const ev of unmapped) {
    const statusToUse = ev.classifiedStatus || 'P';
    await db.collection<BiometricPunchEvent>(COLLECTIONS.BIOMETRIC_PUNCHES).updateOne(
      { id: ev.id },
      {
        $set: {
          status: 'applied',
          mappedTargetType: mapping.targetType,
          mappedTargetId: mapping.targetId,
          mappedTargetName: mapping.targetName,
          classifiedStatus: statusToUse,
          note: 'Linked retroactively by Admin.',
        },
      }
    );
    resolved += 1;

    if (mapping.targetType === 'student') {
      const set = affectedStudentsByDate.get(ev.date) || new Set<string>();
      set.add(mapping.targetId);
      affectedStudentsByDate.set(ev.date, set);
    } else {
      const set = affectedStaffByDate.get(ev.date) || new Set<string>();
      set.add(mapping.targetId);
      affectedStaffByDate.set(ev.date, set);
    }
  }

  let syncedSheets = 0;
  let syncedStaffRecords = 0;
  if (bioSettings.autoSyncToAttendanceSheet) {
    if (affectedStudentsByDate.size > 0) {
      syncedSheets = await recomputeStudentPunchesAcrossDevices(
        db,
        affectedStudentsByDate,
        bioSettings,
        'Biometric Retro-Link'
      );
    }
    if (affectedStaffByDate.size > 0) {
      syncedStaffRecords = await recomputeStaffPunchesAcrossDevices(
        db,
        affectedStaffByDate,
        bioSettings
      );
    }
  }
  await bumpSyncVersion(db, 'attendance');
  return { resolved, syncedSheets, syncedStaffRecords };
}
