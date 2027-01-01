import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc, stripMongoDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
  sanitizeMongoInput,
} from '@/lib/server/security';
import { resolveExecutiveAccessFromSession } from '@/lib/server/head-access';
import { writeAuditLog } from '@/lib/server/audit-log';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { getTodayDateBD, isValidDateString, MONTH_REGEX, normalizeShift } from '@/lib/server/attendance-policy';
import {
  computeLateMinutes,
  computeWorkedMinutes,
  isValidHHmm,
  resolveExpectedStartTime,
} from '@/lib/server/biometric-adapter';
import {
  normalizeStaffCategory,
  resolveBiometricSettings,
} from '@/lib/server/biometric-service';
import type { AttendanceStatus, StaffAttendanceRecord, Teacher } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set<AttendanceStatus>(['P', 'A', 'L', 'LV']);

async function canReadStaffAttendance(req: NextRequest, db: Db): Promise<boolean> {
  const session = getSessionFromRequest(req);
  if (hasAdminRole(session, ['Admin', 'Institute Manager'])) return true;
  if (!session) return false;
  const exec = await resolveExecutiveAccessFromSession(session, db);
  return Boolean(exec?.authorized);
}

function normalizeTimeStr(raw?: unknown): string | undefined {
  const s = String(raw || '').trim();
  if (!s) return undefined;
  const match = s.match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (!match) return undefined;
  return `${match[1]}:${match[2]}:${match[3] || '00'}`;
}

export async function GET(req: NextRequest) {
  const rl = await checkRateLimitDistributed(`staff-att-read:${getClientIp(req)}`, 120, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

  try {
    const db = await getDb();
    const allowed = await canReadStaffAttendance(req, db);
    if (!allowed) {
      return NextResponse.json({ error: 'Authorized admin or executive access required.' }, { status: 403 });
    }
    const settingsDoc = await ensureSettingsDoc(db);
    const bioSettings = resolveBiometricSettings(settingsDoc.instituteRules?.biometricSettings);
    const sp = req.nextUrl.searchParams;
    const view = sp.get('view') === 'monthly' ? 'monthly' : 'daily';
    const categoryFilter = (sp.get('category') || 'all').toLowerCase();
    const shiftFilter = sp.get('shift') || 'all';

    const rawTeachers = await db
      .collection<Teacher>(COLLECTIONS.TEACHERS)
      .find({})
      .project({
        id: 1,
        name: 1,
        employeeId: 1,
        designation: 1,
        department: 1,
        staffCategory: 1,
        shift: 1,
        attendanceStartTime: 1,
        rankOrder: 1,
      })
      .toArray();

    const people = rawTeachers
      .map((t) => {
        const clean = stripMongoDoc(t as unknown as Record<string, unknown>) as unknown as Teacher;
        const staffCategory = normalizeStaffCategory(clean.staffCategory);
        const shift = normalizeShift(clean.shift);
        const roleShiftStart =
          bioSettings.staffStartTime ||
          (shift === 'Day' ? bioSettings.dayStartTime : bioSettings.morningStartTime);
        const expectedStartTime = resolveExpectedStartTime({
          personStartTime: clean.attendanceStartTime,
          roleShiftStartTime: roleShiftStart,
        });
        return {
          id: clean.id,
          name: clean.name,
          employeeId: clean.employeeId || '',
          designation: clean.designation || '',
          department: clean.department || '',
          staffCategory,
          shift,
          attendanceStartTime: clean.attendanceStartTime || '',
          expectedStartTime,
          rankOrder: Number(clean.rankOrder ?? 999),
        };
      })
      .filter((p) => {
        if (categoryFilter === 'teacher' && p.staffCategory !== 'Teacher') return false;
        if (categoryFilter === 'staff' && p.staffCategory !== 'Staff') return false;
        if (shiftFilter !== 'all' && p.shift !== shiftFilter) return false;
        return true;
      })
      .sort((a, b) => a.rankOrder - b.rankOrder || a.name.localeCompare(b.name));

    if (view === 'monthly') {
      const monthParam = String(sp.get('month') || '').trim();
      const month = MONTH_REGEX.test(monthParam) ? monthParam : getTodayDateBD().slice(0, 7);
      const startDate = `${month}-01`;
      const endDate = `${month}-31`;

      const rawRecords = await db
        .collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS)
        .find({ date: { $gte: startDate, $lte: endDate } })
        .toArray();

      const statsMap = new Map<
        string,
        {
          presentDays: number;
          lateDays: number;
          absentDays: number;
          leaveDays: number;
          totalLateMinutes: number;
          totalWorkedMinutes: number;
          recordedDays: number;
        }
      >();
      const activeDates = new Set<string>();

      for (const r of rawRecords) {
        activeDates.add(r.date);
        const cur = statsMap.get(r.teacherId) || {
          presentDays: 0,
          lateDays: 0,
          absentDays: 0,
          leaveDays: 0,
          totalLateMinutes: 0,
          totalWorkedMinutes: 0,
          recordedDays: 0,
        };
        cur.recordedDays += 1;
        if (r.status === 'P') cur.presentDays += 1;
        else if (r.status === 'L') cur.lateDays += 1;
        else if (r.status === 'A') cur.absentDays += 1;
        else if (r.status === 'LV') cur.leaveDays += 1;
        cur.totalLateMinutes += Number(r.lateMinutes || 0);
        cur.totalWorkedMinutes += Number(r.workedMinutes || 0);
        statsMap.set(r.teacherId, cur);
      }

      const rows = people.map((p) => {
        const s = statsMap.get(p.id) || {
          presentDays: 0,
          lateDays: 0,
          absentDays: 0,
          leaveDays: 0,
          totalLateMinutes: 0,
          totalWorkedMinutes: 0,
          recordedDays: 0,
        };
        const attended = s.presentDays + s.lateDays;
        const rate = s.recordedDays > 0 ? Math.round((attended / s.recordedDays) * 100) : 0;
        return { ...p, ...s, attendanceRate: rate };
      });

      return NextResponse.json({
        ok: true,
        view: 'monthly',
        month,
        trackedDays: activeDates.size,
        biometricEnabled: bioSettings.enabled,
        rows,
      });
    }

    // Daily view
    const dateParam = String(sp.get('date') || '').trim();
    const date = isValidDateString(dateParam) ? dateParam : getTodayDateBD();

    const rawRecords = await db
      .collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS)
      .find({ date })
      .toArray();
    const recordMap = new Map<string, StaffAttendanceRecord>();
    for (const r of rawRecords) {
      recordMap.set(
        r.teacherId,
        stripMongoDoc(r as unknown as Record<string, unknown>) as unknown as StaffAttendanceRecord
      );
    }

    const summary = { present: 0, late: 0, absent: 0, leave: 0, unrecorded: 0, total: people.length };
    const rows = people.map((p) => {
      const rec = recordMap.get(p.id);
      if (rec) {
        if (rec.status === 'P') summary.present += 1;
        else if (rec.status === 'L') summary.late += 1;
        else if (rec.status === 'A') summary.absent += 1;
        else if (rec.status === 'LV') summary.leave += 1;
      } else {
        summary.unrecorded += 1;
      }
      return {
        ...p,
        recordId: rec?.id || null,
        status: rec?.status || null,
        checkIn: rec?.checkIn || null,
        checkOut: rec?.checkOut || null,
        expectedStartTime: rec?.expectedStartTime || p.expectedStartTime,
        lateMinutes: rec?.lateMinutes ?? 0,
        workedMinutes: rec?.workedMinutes ?? 0,
        punchCount: rec?.punchCount ?? 0,
        deviceTrail: rec?.deviceTrail || [],
        source: rec?.source || null,
        overrideReason: rec?.overrideReason || '',
        updatedBy: rec?.updatedBy || '',
        updatedAt: rec?.updatedAt || null,
      };
    });

    return NextResponse.json({
      ok: true,
      view: 'daily',
      date,
      biometricEnabled: bioSettings.enabled,
      shiftDefaults: {
        morningStartTime: bioSettings.morningStartTime,
        dayStartTime: bioSettings.dayStartTime,
        staffStartTime: bioSettings.staffStartTime,
        gracePeriodMinutes: bioSettings.gracePeriodMinutes,
      },
      summary,
      rows,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load staff attendance.' },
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
    return NextResponse.json({ error: 'Admin access required to update staff attendance.' }, { status: 403 });
  }

  try {
    const raw = await req.json();
    const body = sanitizeMongoInput(raw) as Record<string, unknown>;
    const action = String(body.action || '').trim();
    const db = await getDb();
    const settingsDoc = await ensureSettingsDoc(db);
    const bioSettings = resolveBiometricSettings(settingsDoc.instituteRules?.biometricSettings);
    const now = new Date().toISOString();
    const actorName = session?.username || 'Admin';

    if (action === 'updateStaffStartTime') {
      const teacherId = String(body.teacherId || '').trim();
      const rawTime = String(body.attendanceStartTime || '').trim();
      if (!teacherId) {
        return NextResponse.json({ error: 'Teacher/staff ID is required.' }, { status: 400 });
      }
      if (rawTime && !isValidHHmm(rawTime)) {
        return NextResponse.json({ error: 'Expected start time must use HH:mm (24h) format.' }, { status: 400 });
      }
      const res = await db.collection<Teacher>(COLLECTIONS.TEACHERS).updateOne(
        { id: teacherId },
        rawTime
          ? { $set: { attendanceStartTime: rawTime } }
          : { $unset: { attendanceStartTime: '' } }
      );
      if (!res.matchedCount) {
        return NextResponse.json({ error: 'Teacher or staff profile not found.' }, { status: 404 });
      }
      await writeAuditLog(db, {
        req,
        session,
        action: 'staff_attendance.start_time_updated',
        targetType: 'teacher',
        targetId: teacherId,
        summary: rawTime
          ? `Set custom attendance start time ${rawTime}`
          : 'Cleared custom attendance start time',
      });
      await bumpSyncVersion(db, 'teachers');
      return NextResponse.json({ ok: true, attendanceStartTime: rawTime || '' });
    }

    if (action === 'saveManualOverride') {
      const dateRaw = String(body.date || '').trim();
      const teacherId = String(body.teacherId || '').trim();
      const statusRaw = String(body.status || '').trim() as AttendanceStatus;
      const reason = String(body.reason || '').trim().slice(0, 240);

      if (!isValidDateString(dateRaw) || !teacherId || !VALID_STATUSES.has(statusRaw)) {
        return NextResponse.json(
          { error: 'Valid date, teacher/staff member, and status (P/A/L/LV) are required.' },
          { status: 400 }
        );
      }

      const teacher = await db.collection<Teacher>(COLLECTIONS.TEACHERS).findOne({ id: teacherId });
      if (!teacher) {
        return NextResponse.json({ error: 'Teacher or staff profile not found.' }, { status: 404 });
      }

      const existing = await db
        .collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS)
        .findOne({ date: dateRaw, teacherId });

      const checkIn = normalizeTimeStr(body.checkIn) ?? existing?.checkIn;
      const checkOut = normalizeTimeStr(body.checkOut) ?? existing?.checkOut;
      const shift = normalizeShift(teacher.shift);
      const roleShiftStart =
        bioSettings.staffStartTime ||
        (shift === 'Day' ? bioSettings.dayStartTime : bioSettings.morningStartTime);
      const expectedStartTime = resolveExpectedStartTime({
        personStartTime: teacher.attendanceStartTime,
        roleShiftStartTime: roleShiftStart,
      });

      const lateMinutes =
        statusRaw === 'L' && checkIn
          ? computeLateMinutes(checkIn.slice(0, 5), expectedStartTime, bioSettings.gracePeriodMinutes)
          : statusRaw === 'L'
            ? existing?.lateMinutes || 0
            : 0;
      const workedMinutes =
        statusRaw === 'A' || statusRaw === 'LV'
          ? 0
          : computeWorkedMinutes(checkIn, checkOut, bioSettings.minCheckoutGapMinutes);

      const source: StaffAttendanceRecord['source'] = statusRaw === 'LV' ? 'leave' : 'manual';
      const staffCategory = normalizeStaffCategory(teacher.staffCategory);

      await db.collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS).updateOne(
        { date: dateRaw, teacherId },
        {
          $set: {
            name: teacher.name,
            employeeId: teacher.employeeId,
            designation: teacher.designation,
            staffCategory,
            shift,
            status: statusRaw,
            checkIn: statusRaw === 'A' || statusRaw === 'LV' ? undefined : checkIn,
            checkOut: statusRaw === 'A' || statusRaw === 'LV' ? undefined : checkOut,
            expectedStartTime,
            lateMinutes,
            workedMinutes,
            punchCount: existing?.punchCount || 0,
            deviceTrail: existing?.deviceTrail || [],
            source,
            overrideReason: reason || undefined,
            updatedBy: actorName,
            updatedAt: now,
          },
          $setOnInsert: {
            id: `satt-${crypto.randomUUID()}`,
            date: dateRaw,
            teacherId,
          },
        },
        { upsert: true }
      );

      await writeAuditLog(db, {
        req,
        session,
        action: 'staff_attendance.override',
        targetType: 'staff_attendance',
        targetId: `${dateRaw}:${teacherId}`,
        summary: `Marked ${teacher.name} as ${statusRaw} on ${dateRaw}${reason ? ` (${reason})` : ''}`,
      });
      await bumpSyncVersion(db, 'attendance');
      return NextResponse.json({ ok: true });
    }

    if (action === 'markAllAbsentUnpunched') {
      const dateRaw = String(body.date || '').trim();
      const categoryFilter = String(body.category || 'all').toLowerCase();
      if (!isValidDateString(dateRaw)) {
        return NextResponse.json({ error: 'Valid date (YYYY-MM-DD) is required.' }, { status: 400 });
      }

      const [allTeachers, existingRecords] = await Promise.all([
        db.collection<Teacher>(COLLECTIONS.TEACHERS).find({}).toArray(),
        db
          .collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS)
          .find({ date: dateRaw })
          .project({ teacherId: 1 })
          .toArray(),
      ]);
      const recordedSet = new Set(existingRecords.map((r) => r.teacherId));
      let markedCount = 0;

      for (const teacher of allTeachers) {
        if (recordedSet.has(teacher.id)) continue;
        const staffCategory = normalizeStaffCategory(teacher.staffCategory);
        if (categoryFilter === 'teacher' && staffCategory !== 'Teacher') continue;
        if (categoryFilter === 'staff' && staffCategory !== 'Staff') continue;

        const shift = normalizeShift(teacher.shift);
        const roleShiftStart =
          bioSettings.staffStartTime ||
          (shift === 'Day' ? bioSettings.dayStartTime : bioSettings.morningStartTime);
        const expectedStartTime = resolveExpectedStartTime({
          personStartTime: teacher.attendanceStartTime,
          roleShiftStartTime: roleShiftStart,
        });

        await db.collection<StaffAttendanceRecord>(COLLECTIONS.STAFF_ATTENDANCE_RECORDS).updateOne(
          { date: dateRaw, teacherId: teacher.id },
          {
            $setOnInsert: {
              id: `satt-${crypto.randomUUID()}`,
              date: dateRaw,
              teacherId: teacher.id,
              name: teacher.name,
              employeeId: teacher.employeeId,
              designation: teacher.designation,
              staffCategory,
              shift,
              status: 'A',
              expectedStartTime,
              lateMinutes: 0,
              workedMinutes: 0,
              punchCount: 0,
              deviceTrail: [],
              source: 'manual',
              overrideReason: 'Auto-marked absent (no punch recorded)',
              updatedBy: actorName,
              updatedAt: now,
            },
          },
          { upsert: true }
        );
        markedCount += 1;
      }

      await writeAuditLog(db, {
        req,
        session,
        action: 'staff_attendance.bulk_absent',
        targetType: 'staff_attendance',
        targetId: dateRaw,
        summary: `Marked ${markedCount} unpunched staff/teachers absent on ${dateRaw}`,
      });
      await bumpSyncVersion(db, 'attendance');
      return NextResponse.json({ ok: true, markedCount });
    }

    return NextResponse.json({ error: 'Unsupported staff attendance action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Staff attendance update failed.' },
      { status: 500 }
    );
  }
}
