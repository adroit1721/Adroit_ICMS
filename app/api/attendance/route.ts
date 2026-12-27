import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Db } from 'mongodb';
import {
  AttendanceEntry,
  AttendanceRecord,
  AttendanceStatus,
  ClassRoutineDay,
  Exam,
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
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { sendSmsBatch } from '@/lib/server/sms-gateway';
import { writeAuditLog } from '@/lib/server/audit-log';

export const dynamic = 'force-dynamic';

const VALID_STATUSES: ReadonlySet<AttendanceStatus> = new Set(['P', 'A', 'L', 'LV']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function getTodayDateBD(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isValidDateString(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function normalizeShift(raw?: string | null): ShiftType {
  const clean = String(raw || '').trim().toLowerCase();
  return clean === 'day' ? 'Day' : 'Morning';
}

function normalizeGroupKey(raw?: string | null): string {
  const clean = String(raw || '').trim();
  return clean || 'General';
}

function normalizeSectionKey(raw?: string | null): string {
  const clean = String(raw || '').trim();
  return clean || 'Common';
}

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

async function isTeacherAssignedToClass(
  db: Db,
  teacher: Teacher,
  className: string,
  sectionName: string,
  shift: ShiftType
): Promise<boolean> {
  const targetClass = className.trim().toLowerCase();
  const targetSection = sectionName.trim().toLowerCase();

  // 1. Direct assignedClasses on Teacher profile
  const hasDirectAssignment = (teacher.assignedClasses || []).some((a) => {
    const cls = String(a.className || '').trim().toLowerCase();
    const sec = String(a.sectionName || '').trim().toLowerCase();
    if (cls !== targetClass) return false;
    if (!sec || sec === 'common' || sec === 'all' || targetSection === 'all' || targetSection === 'common') {
      return true;
    }
    return sec === targetSection;
  });
  if (hasDirectAssignment) return true;

  // 2. Class Routine periods assigned to teacher
  const teacherNameNorm = String(teacher.name || '').trim().toLowerCase();
  const routines = await db
    .collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES)
    .find({ className })
    .toArray();
  const hasRoutineAssignment = routines.some((r) => {
    const rSec = String(r.sectionName || '').trim().toLowerCase();
    const rShift = normalizeShift(r.shift);
    if (rShift !== shift) return false;
    const sectionMatches =
      !rSec ||
      rSec === 'common' ||
      rSec === 'all' ||
      targetSection === 'all' ||
      targetSection === 'common' ||
      rSec === targetSection;
    if (!sectionMatches) return false;
    return (r.periods || []).some((p) => {
      if (teacherNameNorm && String(p.teacherName || '').trim().toLowerCase() === teacherNameNorm) {
        return true;
      }
      if (
        p.groupSplits &&
        Object.values(p.groupSplits).some(
          (gs) =>
            teacherNameNorm &&
            String(gs?.teacherName || '').trim().toLowerCase() === teacherNameNorm
        )
      ) {
        return true;
      }
      if (
        p.parallelSessions &&
        p.parallelSessions.some(
          (ps) =>
            teacherNameNorm &&
            String(ps?.teacherName || '').trim().toLowerCase() === teacherNameNorm
        )
      ) {
        return true;
      }
      return false;
    });
  });
  if (hasRoutineAssignment) return true;

  // 3. Examiner assignments in active exams
  const exams = await db
    .collection<Exam>(COLLECTIONS.EXAMS)
    .find({}, { projection: { examinerAssignments: 1 } })
    .toArray();
  return exams.some((exam) =>
    (exam.examinerAssignments || []).some((ea) => {
      if (ea.teacherId !== teacher.id) return false;
      const cls = String(ea.className || '').trim().toLowerCase();
      if (cls !== targetClass) return false;
      const sec = String(ea.sectionName || '').trim().toLowerCase();
      if (!sec || sec === 'common' || sec === 'all' || targetSection === 'all' || targetSection === 'common') {
        return true;
      }
      return sec === targetSection;
    })
  );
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
  return {
    present,
    absent,
    late,
    leave,
    total: entries.length,
  };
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

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const rl = checkRateLimit(`attendance-get:${session.userId}:${ip}`, 90, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many attendance requests.');
    }

    const { searchParams } = new URL(req.url);
    const mode = (searchParams.get('mode') || 'sheet').trim().toLowerCase();
    const db = await getDb();
    const todayBD = getTodayDateBD();

    // STUDENT SELF-LOOKUP (never trusts client studentId!)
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
      const monthEnd = `${monthParam}-31`;
      const records = await db
        .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
        .find(
          {
            date: { $gte: monthStart, $lte: monthEnd },
            'entries.studentId': session.userId,
          },
          {
            projection: {
              id: 1,
              date: 1,
              className: 1,
              sectionName: 1,
              shift: 1,
              entries: 1,
            },
          }
        )
        .sort({ date: -1 })
        .toArray();

      let present = 0;
      let absent = 0;
      let late = 0;
      let leave = 0;
      const days: Array<{
        date: string;
        status: AttendanceStatus;
        remark?: string;
        className: string;
        sectionName: string;
      }> = [];

      for (const rec of records) {
        const entry = (rec.entries || []).find((e) => e.studentId === session.userId);
        if (!entry) continue;
        if (entry.status === 'P') present += 1;
        else if (entry.status === 'A') absent += 1;
        else if (entry.status === 'L') late += 1;
        else if (entry.status === 'LV') leave += 1;
        days.push({
          date: rec.date,
          status: entry.status,
          ...(entry.remark ? { remark: entry.remark } : {}),
          className: rec.className,
          sectionName: rec.sectionName,
        });
      }

      const totalDays = days.length;
      const attendedDays = present + late;
      const percentage = totalDays > 0 ? Number(((attendedDays / totalDays) * 100).toFixed(1)) : 0;

      return NextResponse.json(
        {
          month: monthParam,
          today: todayBD,
          student: {
            id: studentDoc.id,
            fullName: studentDoc.fullName,
            rollNumber: studentDoc.rollNumber,
            className: studentDoc.className,
            group: studentDoc.group,
            sectionName: studentDoc.sectionName,
            shift: studentDoc.shift,
          },
          summary: {
            present,
            absent,
            late,
            leave,
            totalDays,
            percentage,
          },
          days,
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    // STAFF MODES: sheet & monthly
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

    if (isTeacher) {
      const teacher = await getTeacherDoc(db, session.userId);
      if (!teacher) {
        return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
      }
      const allowed = await isTeacherAssignedToClass(db, teacher, className, sectionName, shift);
      if (!allowed) {
        return NextResponse.json(
          { error: 'You are not assigned to this class and section.' },
          { status: 403 }
        );
      }
    }

    const rawStudents = await db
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
      .toArray();

    const filteredStudents = sortStudentsByRoll(
      rawStudents.filter((s) => matchesStudentFilter(s, group, sectionName, shift))
    );

    if (mode === 'sheet') {
      const dateParam = (searchParams.get('date') || todayBD).trim();
      if (!isValidDateString(dateParam)) {
        return NextResponse.json({ error: 'Invalid date format (expected YYYY-MM-DD).' }, { status: 400 });
      }

      const existing = await db
        .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
        .findOne({ date: dateParam, className, group, sectionName, shift });

      const cleanExisting = existing
        ? (stripMongoDoc(existing as unknown as Record<string, unknown>) as unknown as AttendanceRecord)
        : null;

      return NextResponse.json(
        {
          today: todayBD,
          date: dateParam,
          className,
          group,
          sectionName,
          shift,
          isSaved: Boolean(cleanExisting),
          record: cleanExisting,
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
      const monthEnd = `${monthParam}-31`;
      const records = await db
        .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
        .find({
          date: { $gte: monthStart, $lte: monthEnd },
          className,
          group,
          sectionName,
          shift,
        })
        .sort({ date: 1 })
        .toArray();

      const dates = records.map((r) => r.date);
      const statsMap = new Map<
        string,
        {
          present: number;
          absent: number;
          late: number;
          leave: number;
          byDate: Record<string, AttendanceStatus>;
        }
      >();

      for (const s of filteredStudents) {
        statsMap.set(s.id, { present: 0, absent: 0, late: 0, leave: 0, byDate: {} });
      }

      for (const rec of records) {
        for (const entry of rec.entries || []) {
          let row = statsMap.get(entry.studentId);
          if (!row) {
            row = { present: 0, absent: 0, late: 0, leave: 0, byDate: {} };
            statsMap.set(entry.studentId, row);
          }
          row.byDate[rec.date] = entry.status;
          if (entry.status === 'P') row.present += 1;
          else if (entry.status === 'A') row.absent += 1;
          else if (entry.status === 'L') row.late += 1;
          else if (entry.status === 'LV') row.leave += 1;
        }
      }

      const rows = filteredStudents.map((s) => {
        const st = statsMap.get(s.id) || {
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
          byDate: {},
        };
        const totalRecorded = st.present + st.absent + st.late + st.leave;
        const attended = st.present + st.late;
        const percentage =
          totalRecorded > 0 ? Number(((attended / totalRecorded) * 100).toFixed(1)) : 0;
        return {
          studentId: s.id,
          rollNumber: String(s.rollNumber ?? ''),
          fullName: s.fullName,
          present: st.present,
          absent: st.absent,
          late: st.late,
          leave: st.leave,
          totalRecorded,
          percentage,
          byDate: st.byDate,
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
          daysRecorded: dates.length,
          dates,
          classAveragePercentage,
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
    const isTeacher = session.portal === 'teacher';
    if (!isAllowedAdmin && !isTeacher) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const ip = getClientIp(req);
    const rl = checkRateLimit(`attendance-post:${session.userId}:${ip}`, 30, 60_000);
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
    let actorName = session.username || session.role;

    if (isTeacher) {
      if (date !== todayBD) {
        return NextResponse.json(
          { error: `Teachers can only save today's attendance (${todayBD}). Ask Admin to edit past dates.` },
          { status: 403 }
        );
      }
      const teacher = await getTeacherDoc(db, session.userId);
      if (!teacher) {
        return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
      }
      actorName = teacher.name || actorName;
      const allowed = await isTeacherAssignedToClass(db, teacher, className, sectionName, shift);
      if (!allowed) {
        return NextResponse.json(
          { error: 'You are not assigned to this class and section.' },
          { status: 403 }
        );
      }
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

      seenIds.add(studentId);
      validatedEntries.push({
        studentId: student.id,
        rollNumber: String(student.rollNumber ?? ''),
        fullName: student.fullName,
        status,
        ...(remark ? { remark } : {}),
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

    const existing = await db
      .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
      .findOne({ date, className, group, sectionName, shift });

    const recordId = existing?.id || `att-${crypto.randomBytes(6).toString('hex')}`;
    let smsNotifiedAt = existing?.smsNotifiedAt;
    let smsStatus = existing?.smsStatus;
    let smsFeedback: {
      attempted: boolean;
      status?: SmsLog['status'];
      deliveredCount?: number;
      failedCount?: number;
      absentCount?: number;
      message?: string;
    } = { attempted: false };

    if (sendAbsentSms) {
      const absentEntries = sortedEntries.filter((e) => e.status === 'A');
      if (absentEntries.length === 0) {
        smsFeedback = {
          attempted: false,
          absentCount: 0,
          message: 'No absent students to notify.',
        };
      } else {
        const phones: string[] = [];
        for (const e of absentEntries) {
          const student = eligibleMap.get(e.studentId);
          const phone = student ? pickGuardianPhone(student) : '';
          if (phone) phones.push(phone);
        }

        const settings = await ensureSettingsDoc(db);
        const schoolName = settings.cmsConfig?.schoolName?.trim() || 'Our Institute';
        const smsText = `Dear Guardian, your ward was marked ABSENT today (${date}) in ${className} (${sectionName}). Please contact ${schoolName} office if needed.`;

        const batchResult = await sendSmsBatch(settings.smsConfig, phones, smsText);
        smsNotifiedAt = nowIso;
        smsStatus = batchResult.status;

        const smsLog: SmsLog = {
          id: `sms-${crypto.randomBytes(6).toString('hex')}`,
          recipientGroup: `Absent Alert: ${className} (${sectionName}) · ${date}`,
          recipientCount: batchResult.attemptedCount || phones.length,
          message: smsText,
          sentAt: nowIso,
          status: batchResult.status,
          provider: batchResult.provider,
          deliveredCount: batchResult.deliveredCount,
          failedCount: batchResult.failedCount,
          ...(batchResult.errorSummary ? { errorSummary: batchResult.errorSummary } : {}),
        };
        await db.collection<SmsLog>(COLLECTIONS.SMS_LOGS).insertOne(smsLog);

        smsFeedback = {
          attempted: true,
          status: batchResult.status,
          deliveredCount: batchResult.deliveredCount,
          failedCount: batchResult.failedCount,
          absentCount: absentEntries.length,
          message:
            batchResult.status === 'Delivered'
              ? `SMS delivered to ${batchResult.deliveredCount} guardian(s).`
              : batchResult.status === 'Not Configured'
              ? 'Attendance saved. Live SMS gateway is not configured on the server yet.'
              : batchResult.errorSummary || `SMS status: ${batchResult.status}`,
        };
      }
    }

    const updatedRecord: AttendanceRecord = {
      id: recordId,
      date,
      className,
      group,
      sectionName,
      shift,
      takenById: session.userId,
      takenByName: actorName,
      takenByRole: session.role,
      updatedAt: nowIso,
      ...(smsNotifiedAt ? { smsNotifiedAt } : {}),
      ...(smsStatus ? { smsStatus } : {}),
      summary,
      entries: sortedEntries,
    };

    await db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).updateOne(
      { date, className, group, sectionName, shift },
      { $set: updatedRecord },
      { upsert: true }
    );

    await writeAuditLog(db, {
      req,
      session,
      action: existing ? 'attendance.update' : 'attendance.create',
      targetType: 'attendance',
      targetId: recordId,
      summary: `${existing ? 'Updated' : 'Recorded'} attendance for ${className} (${group} / ${sectionName}, ${shift}) on ${date}: P=${summary.present}, A=${summary.absent}, L=${summary.late}, LV=${summary.leave}`,
      metadata: {
        date,
        className,
        group,
        sectionName,
        shift,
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
