import { NextRequest, NextResponse } from 'next/server';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceRecord,
  AttendanceStatus,
  Exam,
  Student,
  StudentMarksheetMeta,
} from '@/lib/types';
import { COLLECTIONS, bumpSyncVersion, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
} from '@/lib/server/security';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  getHolidayStatusForDate,
  isValidDateString,
  resolveClassAttendancePolicy,
  rollupStudentDayStatus,
} from '@/lib/server/attendance-policy';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    if (!assertTrustedOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session || !hasAdminRole(session, ['Admin', 'Institute Manager'])) {
      return NextResponse.json(
        { error: 'Admin or Institute Manager access required.' },
        { status: 403 }
      );
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`marksheet-sync:${session.userId}:${ip}`, 25, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many sync requests.');
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const examId = String(body.examId || '').trim();
    const fromDate = String(body.fromDate || '').trim();
    const toDate = String(body.toDate || '').trim();
    const classNameFilter = String(body.className || '').trim();
    const apply = Boolean(body.apply);

    if (!examId) {
      return NextResponse.json({ error: 'examId is required.' }, { status: 400 });
    }
    if (!isValidDateString(fromDate) || !isValidDateString(toDate) || fromDate > toDate) {
      return NextResponse.json(
        { error: 'Please select a valid Start Date and End Date.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    const exam = await db.collection<Exam>(COLLECTIONS.EXAMS).findOne({ id: examId });
    if (!exam) {
      return NextResponse.json({ error: 'Exam not found.' }, { status: 404 });
    }

    const targetClasses = classNameFilter
      ? [classNameFilter]
      : exam.targetClasses && exam.targetClasses.length > 0
      ? exam.targetClasses
      : [];

    const studentQuery: Record<string, unknown> = { status: 'Active' };
    if (targetClasses.length > 0) {
      studentQuery.className = { $in: targetClasses };
    }

    const recQuery: Record<string, unknown> = {
      date: { $gte: fromDate, $lte: toDate },
    };
    if (targetClasses.length > 0) {
      recQuery.className = { $in: targetClasses };
    }

    const [students, records, events, classes] = await Promise.all([
      db
        .collection<Student>(COLLECTIONS.STUDENTS)
        .find(studentQuery, { projection: { id: 1, fullName: 1, rollNumber: 1, className: 1 } })
        .toArray(),
      db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).find(recQuery).toArray(),
      db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
      db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).find({}).toArray(),
    ]);

    const classMap = new Map<string, AcademicClass>();
    for (const c of classes) classMap.set(c.name.trim().toLowerCase(), c);

    // Organize records by studentId -> date -> statuses (skipping holidays)
    const studentDates = new Map<
      string,
      Map<string, Array<{ status: AttendanceStatus; periodNumber?: number; periodKey?: string }>>
    >();
    const classWorkingDates = new Map<string, Set<string>>();

    for (const rec of records) {
      const holiday = getHolidayStatusForDate(events, settings.instituteRules, rec.date, rec.className);
      if (holiday.isHoliday && !rec.isHolidayOverride) continue;

      const cKey = rec.className.trim().toLowerCase();
      const cSet = classWorkingDates.get(cKey) || new Set<string>();
      cSet.add(rec.date);
      classWorkingDates.set(cKey, cSet);

      for (const entry of rec.entries || []) {
        let dMap = studentDates.get(entry.studentId);
        if (!dMap) {
          dMap = new Map();
          studentDates.set(entry.studentId, dMap);
        }
        const items = dMap.get(rec.date) || [];
        items.push({
          status: entry.status,
          periodNumber: rec.periodNumber,
          periodKey: rec.periodKey || 'DAY',
        });
        dMap.set(rec.date, items);
      }
    }

    const computedMeta: Record<string, { workingDays: number; daysPresent: number }> = {};
    let updatedCount = 0;

    for (const stu of students) {
      const cKey = stu.className.trim().toLowerCase();
      const clsPolicy = resolveClassAttendancePolicy(classMap.get(cKey), settings.instituteRules);
      const dMap = studentDates.get(stu.id);
      if (!dMap || dMap.size === 0) continue;

      let presentOrLate = 0;
      for (const [, items] of dMap.entries()) {
        const st = rollupStudentDayStatus(items, clsPolicy.rollupRule);
        if (st === 'P' || st === 'L') presentOrLate += 1;
      }

      const workingDays = Math.max(dMap.size, classWorkingDates.get(cKey)?.size || dMap.size);
      computedMeta[stu.id] = { workingDays, daysPresent: presentOrLate };
      updatedCount += 1;
    }

    if (apply && updatedCount > 0) {
      const nextMetaMap: Record<string, StudentMarksheetMeta> = {
        ...(exam.studentMarksheetMeta || {}),
      };
      for (const [stuId, vals] of Object.entries(computedMeta)) {
        nextMetaMap[stuId] = {
          ...(nextMetaMap[stuId] || {}),
          workingDays: vals.workingDays,
          daysPresent: vals.daysPresent,
          autoFillAttendance: true,
          attendanceFromDate: fromDate,
          attendanceToDate: toDate,
        };
      }

      await db
        .collection<Exam>(COLLECTIONS.EXAMS)
        .updateOne({ id: examId }, { $set: { studentMarksheetMeta: nextMetaMap } });
      await bumpSyncVersion(db, 'exams');

      await writeAuditLog(db, {
        req,
        session,
        action: 'attendance.marksheet_sync',
        targetType: 'exam',
        targetId: examId,
        summary: `Auto-filled marksheet attendance for ${updatedCount} student(s) in "${exam.title}" (${fromDate} to ${toDate})`,
      });
    }

    const previewSample = Object.entries(computedMeta)
      .slice(0, 8)
      .map(([studentId, vals]) => {
        const stu = students.find((s) => s.id === studentId);
        return {
          studentId,
          fullName: stu?.fullName || studentId,
          rollNumber: String(stu?.rollNumber ?? ''),
          className: stu?.className || '',
          workingDays: vals.workingDays,
          daysPresent: vals.daysPresent,
        };
      });

    return NextResponse.json({
      ok: true,
      applied: apply,
      updatedCount,
      fromDate,
      toDate,
      computedMeta,
      previewSample,
    });
  } catch (err) {
    console.error('Marksheet attendance sync error:', err);
    return NextResponse.json(
      { error: 'Could not sync attendance to marksheet.' },
      { status: 500 }
    );
  }
}
