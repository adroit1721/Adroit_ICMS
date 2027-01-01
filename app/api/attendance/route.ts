import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Db } from 'mongodb';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceEntry,
  AttendanceRecord,
  AttendanceStatus,
  ClassRoutineDay,
  LateArrivalFlag,
  LeaveRequest,
  ShiftType,
  SmsLog,
  Student,
  Teacher,
} from '@/lib/types';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc, stripMongoDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
} from '@/lib/server/security';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { sendSmsBatch } from '@/lib/server/sms-gateway';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  MONTH_REGEX,
  evaluateTeacherWriteAccess,
  getDateNotifiedSmsStudentIds,
  getHolidayStatusForDate,
  getMonthEndDate,
  getRoutinePeriodsForSlot,
  getTodayDateBD,
  isValidDateString,
  loadTeacherAssignedClassNames,
  normalizeGroupKey,
  normalizePeriodKey,
  normalizeSectionKey,
  normalizeShift,
  resolveClassAttendancePolicy,
  resolveSheetOwnership,
  rollupStudentDayStatus,
} from '@/lib/server/attendance-policy';

export const dynamic = 'force-dynamic';

const VALID_STATUSES: ReadonlySet<AttendanceStatus> = new Set(['P', 'A', 'L', 'LV']);

function matchesStudentFilter(
  student: Student,
  group: string,
  sectionName: string,
  shift: ShiftType
): boolean {
  const studentShift = normalizeShift(student.shift);
  if (studentShift !== shift) return false;

  if (group !== 'ALL') {
    const sGroup = normalizeGroupKey(student.group).toLowerCase();
    if (sGroup !== group.toLowerCase()) return false;
  }

  if (sectionName !== 'ALL') {
    const sSection = normalizeSectionKey(student.sectionName).toLowerCase();
    if (sSection !== sectionName.toLowerCase()) return false;
  }

  return true;
}

function sortStudentsByRoll<T extends { rollNumber: number | string; fullName: string }>(
  list: T[]
): T[] {
  return [...list].sort((a, b) => {
    const rA = Number(a.rollNumber);
    const rB = Number(b.rollNumber);
    if (Number.isFinite(rA) && Number.isFinite(rB) && rA !== rB) {
      return rA - rB;
    }
    return String(a.fullName || '').localeCompare(String(b.fullName || ''));
  });
}

async function getTeacherDoc(db: Db, teacherId: string): Promise<Teacher | null> {
  const doc = await db.collection<Teacher>(COLLECTIONS.TEACHERS).findOne({ id: teacherId });
  if (!doc) return null;
  return stripMongoDoc(doc as unknown as Record<string, unknown>) as unknown as Teacher;
}

function computeSummary(entries: AttendanceEntry[]) {
  let present = 0;
  let absent = 0;
  let late = 0;
  let leave = 0;
  for (const e of entries) {
    if (e.status === 'P') present += 1;
    else if (e.status === 'A') absent += 1;
    else if (e.status === 'L') late += 1;
    else if (e.status === 'LV') leave += 1;
  }
  return { present, absent, late, leave, total: entries.length };
}

function pickGuardianPhone(student: Student): string {
  const candidates = [
    student.guardianPhone,
    student.fatherPhone,
    student.motherPhone,
    student.phone,
  ];
  for (const c of candidates) {
    const clean = String(c || '').trim();
    if (clean) return clean;
  }
  return '';
}

function findAttendanceFilter(
  date: string,
  className: string,
  group: string,
  sectionName: string,
  shift: ShiftType,
  periodKey: string
) {
  if (periodKey === 'DAY') {
    return {
      date,
      className,
      group,
      sectionName,
      shift,
      $or: [{ periodKey: 'DAY' }, { periodKey: { $exists: false } }, { periodKey: '' }],
    };
  }
  return { date, className, group, sectionName, shift, periodKey };
}

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`attendance-get:${session.userId}:${ip}`, 120, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many attendance requests.');
    }

    const { searchParams } = new URL(req.url);
    const mode = (searchParams.get('mode') || 'sheet').trim().toLowerCase();
    const db = await getDb();
    const todayBD = getTodayDateBD();
    const settings = await ensureSettingsDoc(db);

    // ─── STUDENT SELF-LOOKUP (never trusts client studentId!) ───
    if (mode === 'student') {
      if (session.portal !== 'student') {
        return NextResponse.json({ error: 'Student session required.' }, { status: 403 });
      }
      const monthParam = (searchParams.get('month') || todayBD.slice(0, 7)).trim();
      if (!MONTH_REGEX.test(monthParam)) {
        return NextResponse.json({ error: 'Invalid month format (expected YYYY-MM).' }, { status: 400 });
      }

      const studentDoc = await db
        .collection<Student>(COLLECTIONS.STUDENTS)
        .findOne(
          { id: session.userId },
          {
            projection: {
              id: 1,
              fullName: 1,
              rollNumber: 1,
              className: 1,
              group: 1,
              sectionName: 1,
              shift: 1,
            },
          }
        );
      if (!studentDoc) {
        return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
      }

      const monthStart = `${monthParam}-01`;
      const monthEnd = getMonthEndDate(monthParam);
      const [records, events, classObj] = await Promise.all([
        db
          .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
          .find({
            date: { $gte: monthStart, $lte: monthEnd },
            'entries.studentId': session.userId,
          })
          .sort({ date: -1, periodNumber: 1 })
          .toArray(),
        db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
        db
          .collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES)
          .findOne({ name: studentDoc.className }),
      ]);

      const policy = resolveClassAttendancePolicy(classObj, settings.instituteRules);

      // Group records by date so period-wise classes roll up into daily summary
      const byDateMap = new Map<
        string,
        Array<{
          periodKey: string;
          periodNumber?: number;
          periodLabel?: string;
          subjectName?: string;
          status: AttendanceStatus;
          remark?: string;
          className: string;
          sectionName: string;
        }>
      >();

      for (const rec of records) {
        const entry = (rec.entries || []).find((e) => e.studentId === session.userId);
        if (!entry) continue;
        const holiday = getHolidayStatusForDate(events, settings.instituteRules, rec.date, rec.className);
        // Exclude official holidays from attendance denominator unless overridden
        if (holiday.isHoliday && !rec.isHolidayOverride) continue;

        const list = byDateMap.get(rec.date) || [];
        list.push({
          periodKey: rec.periodKey || 'DAY',
          ...(typeof rec.periodNumber === 'number' ? { periodNumber: rec.periodNumber } : {}),
          ...(rec.periodLabel ? { periodLabel: rec.periodLabel } : {}),
          ...(rec.subjectName ? { subjectName: rec.subjectName } : {}),
          status: entry.status,
          ...(entry.remark ? { remark: entry.remark } : {}),
          className: rec.className,
          sectionName: rec.sectionName,
        });
        byDateMap.set(rec.date, list);
      }

      let present = 0;
      let absent = 0;
      let late = 0;
      let leave = 0;

      const sortedDates = Array.from(byDateMap.keys()).sort((a, b) => (a < b ? 1 : -1));
      const days = sortedDates.map((d) => {
        const items = byDateMap.get(d) || [];
        const rolledStatus = rollupStudentDayStatus(items, policy.rollupRule);
        if (rolledStatus === 'P') present += 1;
        else if (rolledStatus === 'A') absent += 1;
        else if (rolledStatus === 'L') late += 1;
        else if (rolledStatus === 'LV') leave += 1;

        const firstRemark = items.find((i) => i.remark)?.remark;
        return {
          date: d,
          status: rolledStatus,
          ...(firstRemark ? { remark: firstRemark } : {}),
          className: items[0]?.className || studentDoc.className,
          sectionName: items[0]?.sectionName || studentDoc.sectionName,
          ...(items.some((i) => i.periodKey !== 'DAY')
            ? {
                periods: items
                  .sort((a, b) => (a.periodNumber ?? 99) - (b.periodNumber ?? 99))
                  .map((i) => ({
                    periodKey: i.periodKey,
                    periodLabel: i.periodLabel || i.periodKey,
                    subjectName: i.subjectName || '',
                    status: i.status,
                    ...(i.remark ? { remark: i.remark } : {}),
                  })),
              }
            : {}),
        };
      });

      const totalDays = days.length;
      const attendedDays = present + late;
      const percentage = totalDays > 0 ? Number(((attendedDays / totalDays) * 100).toFixed(1)) : 0;

      return NextResponse.json(
        {
          month: monthParam,
          today: todayBD,
          attendanceMode: policy.attendanceMode,
          minAttendancePercent: policy.minAttendancePercent,
          student: {
            id: studentDoc.id,
            fullName: studentDoc.fullName,
            rollNumber: studentDoc.rollNumber,
            className: studentDoc.className,
            group: studentDoc.group,
            sectionName: studentDoc.sectionName,
            shift: studentDoc.shift,
          },
          summary: { present, absent, late, leave, totalDays, percentage },
          days,
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    // ─── STAFF MODES: sheet & monthly ───
    const isAllowedAdmin = hasAdminRole(session, ['Admin', 'Institute Manager']);
    const isTeacher = session.portal === 'teacher';
    if (!isAllowedAdmin && !isTeacher) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const className = (searchParams.get('className') || '').trim();
    if (!className) {
      return NextResponse.json({ error: 'className is required.' }, { status: 400 });
    }
    const group = normalizeGroupKey(searchParams.get('group'));
    const sectionName = normalizeSectionKey(searchParams.get('sectionName'));
    const shift = normalizeShift(searchParams.get('shift'));

    let teacherDoc: Teacher | null = null;
    if (isTeacher) {
      teacherDoc = await getTeacherDoc(db, session.userId);
      if (!teacherDoc) {
        return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
      }
      const assignedClasses = await loadTeacherAssignedClassNames(db, teacherDoc);
      if (!assignedClasses.has(className.trim().toLowerCase())) {
        return NextResponse.json(
          { error: 'You are not assigned to this class and section.' },
          { status: 403 }
        );
      }
    }

    const [classObj, rawStudents, events, classRoutines, teachers] = await Promise.all([
      db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).findOne({ name: className }),
      db
        .collection<Student>(COLLECTIONS.STUDENTS)
        .find(
          { className, status: 'Active' },
          {
            projection: {
              id: 1,
              rollNumber: 1,
              fullName: 1,
              banglaName: 1,
              className: 1,
              group: 1,
              sectionName: 1,
              shift: 1,
              phone: 1,
              guardianPhone: 1,
              fatherPhone: 1,
              motherPhone: 1,
              avatarUrl: 1,
            },
          }
        )
        .toArray(),
      db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
      db.collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES).find({ className }).toArray(),
      db
        .collection<Teacher>(COLLECTIONS.TEACHERS)
        .find({}, { projection: { id: 1, name: 1, designation: 1, employeeId: 1 } })
        .toArray(),
    ]);

    const policy = resolveClassAttendancePolicy(classObj, settings.instituteRules);
    const filteredStudents = sortStudentsByRoll(
      rawStudents.filter((s) => matchesStudentFilter(s, group, sectionName, shift))
    );

    if (mode === 'sheet') {
      const dateParam = (searchParams.get('date') || todayBD).trim();
      if (!isValidDateString(dateParam)) {
        return NextResponse.json({ error: 'Invalid date format (expected YYYY-MM-DD).' }, { status: 400 });
      }

      const routinePeriods = getRoutinePeriodsForSlot(
        classRoutines,
        dateParam,
        className,
        group,
        sectionName,
        shift
      );
      const requestedPeriodKey = searchParams.get('periodKey');
      const effectivePeriodKey =
        policy.attendanceMode === 'period'
          ? requestedPeriodKey
            ? normalizePeriodKey(requestedPeriodKey)
            : routinePeriods[0]?.periodKey || 'P1'
          : 'DAY';

      const holidayInfo = getHolidayStatusForDate(events, settings.instituteRules, dateParam, className);

      const ownership = await resolveSheetOwnership(db, {
        date: dateParam,
        classObj,
        rules: settings.instituteRules,
        className,
        group,
        sectionName,
        shift,
        periodKey: effectivePeriodKey,
        teachers,
        classRoutines,
      });

      const [existing, dateNotifiedIds, allDayRecords, approvedLeaves, lateFlags] = await Promise.all([
        db
          .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
          .findOne(findAttendanceFilter(dateParam, className, group, sectionName, shift, effectivePeriodKey)),
        getDateNotifiedSmsStudentIds(db, dateParam),
        policy.attendanceMode === 'period'
          ? db
              .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
              .find({ date: dateParam, className, group, sectionName, shift })
              .toArray()
          : Promise.resolve([] as AttendanceRecord[]),
        db
          .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
          .find({
            className,
            status: 'approved',
            startDate: { $lte: dateParam },
            endDate: { $gte: dateParam },
          })
          .toArray(),
        db
          .collection<LateArrivalFlag>(COLLECTIONS.ATTENDANCE_EXCEPTIONS)
          .find({
            kind: 'late_flag',
            date: dateParam,
            className,
            group,
            sectionName,
            shift,
            status: 'pending',
          })
          .sort({ createdAt: -1 })
          .toArray(),
      ]);

      const cleanExisting = existing
        ? (stripMongoDoc(existing as unknown as Record<string, unknown>) as unknown as AttendanceRecord)
        : null;

      const writeAccess = isTeacher && teacherDoc
        ? evaluateTeacherWriteAccess({
            teacher: teacherDoc,
            date: dateParam,
            todayBD,
            ownership,
            existingRecord: cleanExisting,
            holidayInfo,
          })
        : {
            canWrite: true,
            isProxy: false,
          };

      const savedPeriodKeySet = new Set(
        allDayRecords.map((r) => normalizePeriodKey(r.periodKey || 'DAY'))
      );

      // Compute per-period edit access for period-wise switcher UI
      const periodsMeta =
        policy.attendanceMode === 'period'
          ? await Promise.all(
              routinePeriods.map(async (p) => {
                const pOwner = await resolveSheetOwnership(db, {
                  date: dateParam,
                  classObj,
                  rules: settings.instituteRules,
                  className,
                  group,
                  sectionName,
                  shift,
                  periodKey: p.periodKey,
                  teachers,
                  classRoutines,
                });
                const pAccess =
                  isTeacher && teacherDoc
                    ? evaluateTeacherWriteAccess({
                        teacher: teacherDoc,
                        date: dateParam,
                        todayBD,
                        ownership: pOwner,
                        existingRecord:
                          allDayRecords.find(
                            (r) => normalizePeriodKey(r.periodKey || 'DAY') === p.periodKey
                          ) || null,
                        holidayInfo,
                      })
                    : { canWrite: true, isProxy: false };
                return {
                  ...p,
                  ownerTeacherName: pOwner.ownerTeacherName,
                  proxyTeacherName: pOwner.proxy?.proxyTeacherName || null,
                  isSaved: savedPeriodKeySet.has(p.periodKey),
                  canWrite: pAccess.canWrite,
                };
              })
            )
          : [];

      const approvedLeaveMap: Record<string, { leaveRequestId: string; reason: string }> = {};
      for (const lv of approvedLeaves) {
        approvedLeaveMap[lv.studentId] = { leaveRequestId: lv.id, reason: lv.reason };
      }

      return NextResponse.json(
        {
          today: todayBD,
          date: dateParam,
          className,
          group,
          sectionName,
          shift,
          periodKey: effectivePeriodKey,
          policy,
          holidayInfo,
          ownership: {
            ownerTeacherId: ownership.ownerTeacherId,
            ownerTeacherName: ownership.ownerTeacherName,
            ownerSource: ownership.ownerSource,
            periodMeta: ownership.periodMeta,
            proxy: ownership.proxy
              ? stripMongoDoc(ownership.proxy as unknown as Record<string, unknown>)
              : null,
            reason: ownership.reason || null,
          },
          writeAccess,
          periods: periodsMeta,
          isSaved: Boolean(cleanExisting),
          record: cleanExisting,
          alreadySmsNotifiedIds: Array.from(dateNotifiedIds),
          approvedLeaveMap,
          pendingLateFlags: lateFlags.map((f) =>
            stripMongoDoc(f as unknown as Record<string, unknown>)
          ),
          isAdmin: hasAdminRole(session, ['Admin']),
          isAdminOrManager: isAllowedAdmin,
          students: filteredStudents.map((s) => ({
            id: s.id,
            rollNumber: String(s.rollNumber ?? ''),
            fullName: s.fullName,
            banglaName: s.banglaName || '',
            group: s.group,
            sectionName: s.sectionName,
            shift: s.shift,
            hasPhone: Boolean(pickGuardianPhone(s)),
          })),
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    if (mode === 'monthly') {
      const monthParam = (searchParams.get('month') || todayBD.slice(0, 7)).trim();
      if (!MONTH_REGEX.test(monthParam)) {
        return NextResponse.json({ error: 'Invalid month format (expected YYYY-MM).' }, { status: 400 });
      }

      const monthStart = `${monthParam}-01`;
      const monthEnd = getMonthEndDate(monthParam);
      const records = await db
        .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
        .find({
          date: { $gte: monthStart, $lte: monthEnd },
          className,
          group,
          sectionName,
          shift,
        })
        .sort({ date: 1, periodNumber: 1 })
        .toArray();

      // Group by date -> studentId -> period statuses (excluding official holidays unless overridden)
      const activeDateSet = new Set<string>();
      const studentDateItems = new Map<
        string,
        Map<string, Array<{ status: AttendanceStatus; periodNumber?: number; periodKey?: string }>>
      >();

      for (const rec of records) {
        const holiday = getHolidayStatusForDate(events, settings.instituteRules, rec.date, className);
        if (holiday.isHoliday && !rec.isHolidayOverride) continue;

        activeDateSet.add(rec.date);
        for (const entry of rec.entries || []) {
          let dateMap = studentDateItems.get(entry.studentId);
          if (!dateMap) {
            dateMap = new Map();
            studentDateItems.set(entry.studentId, dateMap);
          }
          const items = dateMap.get(rec.date) || [];
          items.push({
            status: entry.status,
            periodNumber: rec.periodNumber,
            periodKey: rec.periodKey || 'DAY',
          });
          dateMap.set(rec.date, items);
        }
      }

      const dates = Array.from(activeDateSet).sort();
      const rows = filteredStudents.map((s) => {
        const dateMap = studentDateItems.get(s.id);
        let present = 0;
        let absent = 0;
        let late = 0;
        let leave = 0;
        const byDate: Record<string, AttendanceStatus> = {};

        if (dateMap) {
          for (const d of dates) {
            const items = dateMap.get(d);
            if (!items || items.length === 0) continue;
            const st = rollupStudentDayStatus(items, policy.rollupRule);
            byDate[d] = st;
            if (st === 'P') present += 1;
            else if (st === 'A') absent += 1;
            else if (st === 'L') late += 1;
            else if (st === 'LV') leave += 1;
          }
        }

        const totalRecorded = present + absent + late + leave;
        const attended = present + late;
        const percentage =
          totalRecorded > 0 ? Number(((attended / totalRecorded) * 100).toFixed(1)) : 0;

        return {
          studentId: s.id,
          rollNumber: String(s.rollNumber ?? ''),
          fullName: s.fullName,
          present,
          absent,
          late,
          leave,
          totalRecorded,
          percentage,
          belowThreshold: totalRecorded >= 5 && percentage < policy.minAttendancePercent,
          byDate,
        };
      });

      const classTotalRecorded = rows.reduce((sum, r) => sum + r.totalRecorded, 0);
      const classTotalAttended = rows.reduce((sum, r) => sum + r.present + r.late, 0);
      const classAveragePercentage =
        classTotalRecorded > 0
          ? Number(((classTotalAttended / classTotalRecorded) * 100).toFixed(1))
          : 0;

      return NextResponse.json(
        {
          month: monthParam,
          className,
          group,
          sectionName,
          shift,
          attendanceMode: policy.attendanceMode,
          rollupRule: policy.rollupRule,
          minAttendancePercent: policy.minAttendancePercent,
          daysRecorded: dates.length,
          dates,
          classAveragePercentage,
          belowThresholdCount: rows.filter((r) => r.belowThreshold).length,
          rows,
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: 'Invalid mode.' }, { status: 400 });
  } catch (err) {
    console.error('Attendance GET error:', err);
    return NextResponse.json(
      { error: 'Could not load attendance data.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!assertTrustedOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
    }

    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const isAllowedAdmin = hasAdminRole(session, ['Admin', 'Institute Manager']);
    const isStrictAdmin = hasAdminRole(session, ['Admin']);
    const isTeacher = session.portal === 'teacher';
    if (!isAllowedAdmin && !isTeacher) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`attendance-post:${session.userId}:${ip}`, 40, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many attendance saves.');
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const todayBD = getTodayDateBD();
    const date = String(body.date || '').trim();
    const className = String(body.className || '').trim();
    const group = normalizeGroupKey(body.group);
    const sectionName = normalizeSectionKey(body.sectionName);
    const shift = normalizeShift(body.shift);
    const sendAbsentSms = Boolean(body.sendAbsentSms);
    const forceResendSms = Boolean(body.forceResendSms) && isStrictAdmin;
    const holidayOverride = Boolean(body.holidayOverride) && isAllowedAdmin;
    const rawEntries: unknown[] = Array.isArray(body.entries) ? body.entries : [];

    if (!isValidDateString(date)) {
      return NextResponse.json({ error: 'Invalid date (expected YYYY-MM-DD).' }, { status: 400 });
    }
    if (!className) {
      return NextResponse.json({ error: 'className is required.' }, { status: 400 });
    }
    if (rawEntries.length === 0) {
      return NextResponse.json({ error: 'At least one student entry is required.' }, { status: 400 });
    }

    const db = await getDb();
    const settings = await ensureSettingsDoc(db);

    const [classObj, events, classRoutines, teachers] = await Promise.all([
      db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).findOne({ name: className }),
      db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
      db.collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES).find({ className }).toArray(),
      db
        .collection<Teacher>(COLLECTIONS.TEACHERS)
        .find({}, { projection: { id: 1, name: 1, designation: 1, employeeId: 1 } })
        .toArray(),
    ]);

    const policy = resolveClassAttendancePolicy(classObj, settings.instituteRules);
    const effectivePeriodKey =
      policy.attendanceMode === 'period' ? normalizePeriodKey(body.periodKey || 'P1') : 'DAY';

    const holidayInfo = getHolidayStatusForDate(events, settings.instituteRules, date, className);
    if (holidayInfo.isHoliday && !holidayOverride) {
      return NextResponse.json(
        {
          error: isAllowedAdmin
            ? `Official Holiday (${holidayInfo.eventTitle}). Enable "Special / Extra Class Override" to record attendance on this date.`
            : `Attendance is locked for official holiday: ${holidayInfo.eventTitle}.`,
        },
        { status: 403 }
      );
    }

    const ownership = await resolveSheetOwnership(db, {
      date,
      classObj,
      rules: settings.instituteRules,
      className,
      group,
      sectionName,
      shift,
      periodKey: effectivePeriodKey,
      teachers,
      classRoutines,
    });

    const existing = await db
      .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
      .findOne(findAttendanceFilter(date, className, group, sectionName, shift, effectivePeriodKey));

    let actorName = session.username || session.role;
    let isProxySubmission = false;

    if (isTeacher) {
      const teacher = await getTeacherDoc(db, session.userId);
      if (!teacher) {
        return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
      }
      actorName = teacher.name || actorName;
      const access = evaluateTeacherWriteAccess({
        teacher,
        date,
        todayBD,
        ownership,
        existingRecord: existing || null,
        holidayInfo,
      });
      if (!access.canWrite) {
        return NextResponse.json(
          { error: access.reason || 'You do not have permission to edit this attendance sheet.' },
          { status: 403 }
        );
      }
      isProxySubmission = access.isProxy;
    }

    // Validate submitted student IDs strictly against active students in DB
    const dbStudents = await db
      .collection<Student>(COLLECTIONS.STUDENTS)
      .find(
        { className, status: 'Active' },
        {
          projection: {
            id: 1,
            rollNumber: 1,
            fullName: 1,
            className: 1,
            group: 1,
            sectionName: 1,
            shift: 1,
            phone: 1,
            guardianPhone: 1,
            fatherPhone: 1,
            motherPhone: 1,
          },
        }
      )
      .toArray();

    const eligibleMap = new Map<string, Student>();
    for (const s of dbStudents) {
      if (matchesStudentFilter(s, group, sectionName, shift)) {
        eligibleMap.set(s.id, s);
      }
    }

    const seenIds = new Set<string>();
    const validatedEntries: AttendanceEntry[] = [];

    for (const item of rawEntries) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const studentId = String(row.studentId || '').trim();
      if (!studentId || seenIds.has(studentId)) continue;
      const student = eligibleMap.get(studentId);
      if (!student) continue;

      const rawStatus = String(row.status || 'P').trim().toUpperCase() as AttendanceStatus;
      const status: AttendanceStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'P';
      const remark = String(row.remark || '').trim().slice(0, 140);
      const leaveRequestId = row.leaveRequestId ? String(row.leaveRequestId).trim() : undefined;

      seenIds.add(studentId);
      validatedEntries.push({
        studentId: student.id,
        rollNumber: String(student.rollNumber ?? ''),
        fullName: student.fullName,
        status,
        ...(remark ? { remark } : {}),
        ...(leaveRequestId ? { leaveRequestId } : {}),
      });
    }

    if (validatedEntries.length === 0) {
      return NextResponse.json(
        { error: 'No matching active students found for this class selection.' },
        { status: 400 }
      );
    }

    const sortedEntries = sortStudentsByRoll(validatedEntries);
    const summary = computeSummary(sortedEntries);
    const nowIso = new Date().toISOString();

    const recordId = existing?.id || `att-${crypto.randomBytes(6).toString('hex')}`;
    let smsNotifiedAt = existing?.smsNotifiedAt;
    let smsStatus = existing?.smsStatus;
    const smsNotifiedStudentIds = new Set<string>(existing?.smsNotifiedStudentIds || []);
    let smsFeedback: {
      attempted: boolean;
      status?: SmsLog['status'];
      deliveredCount?: number;
      failedCount?: number;
      absentCount?: number;
      skippedDuplicateCount?: number;
      message?: string;
    } = { attempted: false };

    if (sendAbsentSms) {
      const absentEntries = sortedEntries.filter((e) => e.status === 'A');
      if (absentEntries.length === 0) {
        smsFeedback = {
          attempted: false,
          absentCount: 0,
          skippedDuplicateCount: 0,
          message: 'No absent students to notify.',
        };
      } else {
        // Cross-period, date-scoped duplicate SMS guard!
        const alreadyNotifiedToday = forceResendSms
          ? new Set<string>()
          : await getDateNotifiedSmsStudentIds(db, date);

        const targetsToSend: Array<{ studentId: string; phone: string }> = [];
        let skippedDuplicateCount = 0;

        for (const e of absentEntries) {
          if (!forceResendSms && alreadyNotifiedToday.has(e.studentId)) {
            skippedDuplicateCount += 1;
            continue;
          }
          const student = eligibleMap.get(e.studentId);
          const phone = student ? pickGuardianPhone(student) : '';
          if (phone) {
            targetsToSend.push({ studentId: e.studentId, phone });
          }
        }

        if (targetsToSend.length === 0) {
          smsFeedback = {
            attempted: false,
            absentCount: absentEntries.length,
            skippedDuplicateCount,
            message:
              skippedDuplicateCount > 0
                ? `Skipped duplicate SMS — all ${skippedDuplicateCount} absent guardian(s) were already notified today.`
                : 'No guardian phone numbers found for the newly absent student(s).',
          };
        } else {
          const schoolName = settings.cmsConfig?.schoolName?.trim() || 'Our Institute';
          const periodSuffix =
            policy.attendanceMode === 'period' && ownership.periodMeta?.periodLabel
              ? ` (${ownership.periodMeta.periodLabel})`
              : '';
          const smsText = `Dear Guardian, your ward was marked ABSENT on ${date} in ${className} (${sectionName})${periodSuffix}. Please contact ${schoolName} office if needed.`;

          const batchResult = await sendSmsBatch(
            settings.smsConfig,
            targetsToSend.map((t) => t.phone),
            smsText
          );
          smsNotifiedAt = nowIso;
          smsStatus = batchResult.status;

          // Mark notified when delivered or queued so we never double-text on re-save
          if (batchResult.status === 'Delivered' || batchResult.status === 'Queued' || batchResult.status === 'Partial') {
            for (const t of targetsToSend) {
              smsNotifiedStudentIds.add(t.studentId);
            }
          }

          const smsLog: SmsLog = {
            id: `sms-${crypto.randomBytes(6).toString('hex')}`,
            recipientGroup: `Absent Alert: ${className} (${sectionName})${periodSuffix} · ${date}${forceResendSms ? ' [RESEND]' : ''}`,
            recipientCount: batchResult.attemptedCount || targetsToSend.length,
            message: smsText,
            sentAt: nowIso,
            status: batchResult.status,
            provider: batchResult.provider,
            deliveredCount: batchResult.deliveredCount,
            failedCount: batchResult.failedCount,
            ...(batchResult.errorSummary ? { errorSummary: batchResult.errorSummary } : {}),
          };
          await db.collection<SmsLog>(COLLECTIONS.SMS_LOGS).insertOne(smsLog);

          const dupNote =
            skippedDuplicateCount > 0 ? ` (${skippedDuplicateCount} already notified skipped)` : '';
          smsFeedback = {
            attempted: true,
            status: batchResult.status,
            deliveredCount: batchResult.deliveredCount,
            failedCount: batchResult.failedCount,
            absentCount: absentEntries.length,
            skippedDuplicateCount,
            message:
              batchResult.status === 'Delivered'
                ? `SMS delivered to ${batchResult.deliveredCount} newly absent guardian(s)${dupNote}.`
                : batchResult.status === 'Not Configured'
                ? `Attendance saved. Live SMS gateway is not configured on the server yet${dupNote}.`
                : `${batchResult.errorSummary || `SMS status: ${batchResult.status}`}${dupNote}`,
          };
        }
      }
    }

    const updatedRecord: AttendanceRecord = {
      id: recordId,
      date,
      className,
      group,
      sectionName,
      shift,
      periodKey: effectivePeriodKey,
      ...(ownership.periodMeta?.periodNumber ? { periodNumber: ownership.periodMeta.periodNumber } : {}),
      ...(ownership.periodMeta?.periodLabel && policy.attendanceMode === 'period'
        ? { periodLabel: ownership.periodMeta.periodLabel }
        : {}),
      ...(ownership.periodMeta?.subjectName && policy.attendanceMode === 'period'
        ? { subjectName: ownership.periodMeta.subjectName }
        : {}),
      attendanceMode: policy.attendanceMode,
      ...(ownership.ownerTeacherId ? { ownerTeacherId: ownership.ownerTeacherId } : {}),
      ...(ownership.ownerTeacherName ? { ownerTeacherName: ownership.ownerTeacherName } : {}),
      takenById: session.userId,
      takenByName: actorName,
      takenByRole: session.role,
      submittedAt: existing?.submittedAt || nowIso,
      ...(policy.lockAfterSubmit && !existing?.lockedAt ? { lockedAt: nowIso } : existing?.lockedAt ? { lockedAt: existing.lockedAt } : {}),
      updatedAt: nowIso,
      ...(isProxySubmission || existing?.isProxySubmission ? { isProxySubmission: isProxySubmission || existing?.isProxySubmission } : {}),
      ...(holidayOverride || existing?.isHolidayOverride ? { isHolidayOverride: holidayOverride || existing?.isHolidayOverride } : {}),
      ...(smsNotifiedAt ? { smsNotifiedAt } : {}),
      ...(smsStatus ? { smsStatus } : {}),
      smsNotifiedStudentIds: Array.from(smsNotifiedStudentIds),
      summary,
      entries: sortedEntries,
    };

    const filter = existing
      ? { id: existing.id }
      : { date, className, group, sectionName, shift, periodKey: effectivePeriodKey };

    await db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).updateOne(
      filter,
      { $set: updatedRecord },
      { upsert: true }
    );

    await writeAuditLog(db, {
      req,
      session,
      action: existing ? 'attendance.update' : 'attendance.create',
      targetType: 'attendance',
      targetId: recordId,
      summary: `${existing ? 'Updated' : 'Recorded'} ${policy.attendanceMode === 'period' ? `${effectivePeriodKey} ` : ''}attendance for ${className} (${group} / ${sectionName}, ${shift}) on ${date}: P=${summary.present}, A=${summary.absent}, L=${summary.late}, LV=${summary.leave}${isProxySubmission ? ' [Proxy]' : ''}${holidayOverride ? ' [Holiday Override]' : ''}`,
      metadata: {
        date,
        className,
        group,
        sectionName,
        shift,
        periodKey: effectivePeriodKey,
        attendanceMode: policy.attendanceMode,
        isProxySubmission,
        holidayOverride,
        forceResendSms,
        present: summary.present,
        absent: summary.absent,
        late: summary.late,
        leave: summary.leave,
        smsAttempted: smsFeedback.attempted,
      },
    });

    return NextResponse.json({
      ok: true,
      record: updatedRecord,
      sms: smsFeedback,
    });
  } catch (err) {
    console.error('Attendance POST error:', err);
    return NextResponse.json(
      { error: 'Could not save attendance record.' },
      { status: 500 }
    );
  }
}
