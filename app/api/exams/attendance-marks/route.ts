import { NextRequest, NextResponse } from 'next/server';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceRecord,
  AttendanceStatus,
  Exam,
  Student,
} from '@/lib/types';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import {
  enrichAdminSessionFromDb,
  ensureSettingsDoc,
} from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
} from '@/lib/server/security';
import { resolveEffectivePermissions } from '@/lib/rbac';
import {
  checkRateLimitDistributed,
  getClientIp,
  rateLimitResponse,
} from '@/lib/server/rate-limit';
import {
  getHolidayStatusForDate,
  isValidDateString,
  resolveClassAttendancePolicy,
  rollupStudentDayStatus,
} from '@/lib/server/attendance-policy';
import { roundTo2Decimals } from '@/lib/academic-helpers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    if (!assertTrustedOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
    }

    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const db = await getDb();

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const examId = String(body.examId || '').trim();
    const subjectId = String(body.subjectId || '').trim();
    const className = String(body.className || '').trim();
    const sectionName = String(body.sectionName || '').trim();
    const group = String(body.group || '').trim();
    const fromDate = String(body.fromDate || '').trim();
    const toDate = String(body.toDate || '').trim();
    const rawMaxMarks = Number(body.maxMarks);
    const countLateAsPresent = body.countLateAsPresent !== false;
    const countLeaveAsPresent = body.countLeaveAsPresent !== false;

    if (!examId || !className) {
      return NextResponse.json(
        { error: 'examId and className are required.' },
        { status: 400 }
      );
    }
    if (!isValidDateString(fromDate) || !isValidDateString(toDate) || fromDate > toDate) {
      return NextResponse.json(
        { error: 'Please select a valid Start Date and End Date.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(rawMaxMarks) || rawMaxMarks <= 0 || rawMaxMarks > 100) {
      return NextResponse.json(
        { error: 'Valid attendance max marks value (between 0.5 and 100) is required.' },
        { status: 400 }
      );
    }
    const maxMarks = roundTo2Decimals(rawMaxMarks);

    const exam = await db.collection<Exam>(COLLECTIONS.EXAMS).findOne({ id: examId });
    if (!exam) {
      return NextResponse.json({ error: 'Exam not found.' }, { status: 404 });
    }

    // Authorize Admin / Exam Controller OR Teacher assigned as examiner/class teacher for this class
    if (session.portal === 'admin') {
      const liveAdm = await enrichAdminSessionFromDb(db, session);
      const canExam = Boolean(
        liveAdm &&
          (liveAdm.role === 'Admin' ||
            resolveEffectivePermissions(liveAdm.role, liveAdm.permissions).includes('examinations'))
      );
      if (!canExam) {
        return NextResponse.json(
          { error: 'Examination permission required to pull attendance marks.' },
          { status: 403 }
        );
      }
    } else if (session.portal === 'teacher') {
      const isExaminer = Boolean(
        subjectId &&
          (exam.examinerAssignments || []).some(
            (a) =>
              a.teacherId === session.userId &&
              a.subjectId === subjectId &&
              a.className === className &&
              (a.sectionName === 'Common' || !a.sectionName || !sectionName || sectionName === 'ALL' || a.sectionName === sectionName)
          )
      );
      const classDoc = await db
        .collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES)
        .findOne({ name: className });
      const isClassTeacher = Boolean(
        classDoc &&
          (classDoc.classTeacherMappings || []).some(
            (m) =>
              m.teacherId === session.userId &&
              (m.sectionName === 'Common' || !m.sectionName || !sectionName || sectionName === 'ALL' || m.sectionName === sectionName) &&
              (!m.group || m.group === 'All' || m.group === 'General' || !group || group === 'All' || group === 'ALL' || m.group === group)
          )
      );
      if (!isExaminer && !isClassTeacher) {
        return NextResponse.json(
          { error: 'Only an assigned examiner or class teacher can pull attendance marks for this class.' },
          { status: 403 }
        );
      }
    } else {
      return NextResponse.json({ error: 'Staff authorization required.' }, { status: 403 });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`exam-att-marks:${session.userId}:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many attendance mark requests.');
    }

    const settings = await ensureSettingsDoc(db);

    const studentQuery: Record<string, unknown> = {
      status: 'Active',
      className,
    };
    if (sectionName && sectionName !== 'ALL' && sectionName !== 'Common') {
      studentQuery.sectionName = sectionName;
    }
    if (group && group !== 'All' && group !== 'ALL' && group !== 'General') {
      studentQuery.group = group;
    }

    const recQuery: Record<string, unknown> = {
      date: { $gte: fromDate, $lte: toDate },
      className,
    };
    if (sectionName && sectionName !== 'ALL' && sectionName !== 'Common') {
      recQuery.sectionName = sectionName;
    }

    const [students, records, events, classes] = await Promise.all([
      db
        .collection<Student>(COLLECTIONS.STUDENTS)
        .find(studentQuery, {
          projection: { id: 1, fullName: 1, rollNumber: 1, className: 1, sectionName: 1, group: 1 },
        })
        .toArray(),
      db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).find(recQuery).toArray(),
      db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
      db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).find({ name: className }).toArray(),
    ]);

    const classObj = classes[0];
    const clsPolicy = resolveClassAttendancePolicy(classObj, settings.instituteRules);

    const studentDates = new Map<
      string,
      Map<string, Array<{ status: AttendanceStatus; periodNumber?: number; periodKey?: string }>>
    >();
    const workingDateSet = new Set<string>();

    for (const rec of records) {
      const holiday = getHolidayStatusForDate(events, settings.instituteRules, rec.date, rec.className);
      if (holiday.isHoliday && !rec.isHolidayOverride) continue;

      workingDateSet.add(rec.date);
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

    const totalClassWorkingDays = workingDateSet.size;
    const marksByStudentId: Record<
      string,
      {
        workingDays: number;
        presentDays: number;
        lateDays: number;
        leaveDays: number;
        absentDays: number;
        percent: number;
        rawMark: number;
        suggestedMark: number;
      }
    > = {};

    let matchedCount = 0;
    let missingCount = 0;

    for (const stu of students) {
      const dMap = studentDates.get(stu.id);
      if (!dMap || dMap.size === 0 || totalClassWorkingDays === 0) {
        missingCount += 1;
        continue;
      }

      let presentDays = 0;
      let lateDays = 0;
      let leaveDays = 0;
      let absentDays = 0;

      for (const [, items] of dMap.entries()) {
        const st = rollupStudentDayStatus(items, clsPolicy.rollupRule);
        if (st === 'P') presentDays += 1;
        else if (st === 'L') lateDays += 1;
        else if (st === 'LV') leaveDays += 1;
        else absentDays += 1;
      }

      const effectivePresent =
        presentDays +
        (countLateAsPresent ? lateDays : 0) +
        (countLeaveAsPresent ? leaveDays : 0);
      const workingDays = Math.max(totalClassWorkingDays, dMap.size);
      const percent = roundTo2Decimals((effectivePresent / workingDays) * 100);
      const rawMark = Math.min(
        maxMarks,
        Math.max(0, roundTo2Decimals((effectivePresent / workingDays) * maxMarks))
      );
      const suggestedMark = Math.min(maxMarks, Math.max(0, Math.round(rawMark)));

      marksByStudentId[stu.id] = {
        workingDays,
        presentDays: effectivePresent,
        lateDays,
        leaveDays,
        absentDays,
        percent,
        rawMark,
        suggestedMark,
      };
      matchedCount += 1;
    }

    return NextResponse.json({
      ok: true,
      fromDate,
      toDate,
      maxMarks,
      countLateAsPresent,
      countLeaveAsPresent,
      totalWorkingDays: totalClassWorkingDays,
      matchedCount,
      missingCount,
      marksByStudentId,
    });
  } catch (err) {
    console.error('Exam attendance marks calculation error:', err);
    return NextResponse.json(
      { error: 'Could not calculate attendance marks from daily register.' },
      { status: 500 }
    );
  }
}
