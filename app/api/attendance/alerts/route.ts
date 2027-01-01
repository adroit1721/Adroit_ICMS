import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceRecord,
  AttendanceStatus,
  ClassRoutineDay,
  SmsLog,
  Student,
  Teacher,
} from '@/lib/types';
import { COLLECTIONS, getDb } from '@/lib/server/mongodb';
import { ensureSettingsDoc } from '@/lib/server/erp-repository';
import {
  assertTrustedOrigin,
  getSessionFromRequest,
  hasAdminRole,
} from '@/lib/server/security';
import { checkRateLimitDistributed, getClientIp, rateLimitResponse } from '@/lib/server/rate-limit';
import { sendSmsBatch } from '@/lib/server/sms-gateway';
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  computeConsecutiveAbsentStreak,
  getHolidayStatusForDate,
  getTodayDateBD,
  isValidDateString,
  loadTeacherAssignedClassNames,
  resolveClassAttendancePolicy,
  rollupStudentDayStatus,
  shiftDateDays,
} from '@/lib/server/attendance-policy';

export const dynamic = 'force-dynamic';

function pickGuardianPhone(student: Student): string {
  for (const c of [student.guardianPhone, student.fatherPhone, student.motherPhone, student.phone]) {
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

    const isAllowedAdmin = hasAdminRole(session, ['Admin', 'Institute Manager']);
    const isTeacher = session.portal === 'teacher';
    if (!isAllowedAdmin && !isTeacher) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`attendance-alerts:${session.userId}:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many alert requests.');
    }

    const { searchParams } = new URL(req.url);
    const todayBD = getTodayDateBD();
    const lookbackRaw = Number(searchParams.get('lookbackDays') || 30);
    const lookbackDays = Number.isFinite(lookbackRaw) ? Math.min(120, Math.max(7, lookbackRaw)) : 30;
    const fromDate = searchParams.get('fromDate');
    const classFilter = (searchParams.get('className') || '').trim();

    const startDate =
      fromDate && isValidDateString(fromDate) ? fromDate : shiftDateDays(todayBD, -lookbackDays);

    const db = await getDb();
    const settings = await ensureSettingsDoc(db);

    let allowedTeacherClasses: Set<string> | null = null;
    if (isTeacher) {
      const teacher = await db.collection<Teacher>(COLLECTIONS.TEACHERS).findOne({ id: session.userId });
      if (!teacher) {
        return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
      }
      allowedTeacherClasses = await loadTeacherAssignedClassNames(db, teacher);
      if (classFilter && !allowedTeacherClasses.has(classFilter.toLowerCase())) {
        return NextResponse.json({ error: 'Not assigned to this class.' }, { status: 403 });
      }
    }

    const recQuery: Record<string, unknown> = {
      date: { $gte: startDate, $lte: todayBD },
    };
    if (classFilter) recQuery.className = classFilter;

    const studentQuery: Record<string, unknown> = { status: 'Active' };
    if (classFilter) studentQuery.className = classFilter;

    const [records, students, events, classes] = await Promise.all([
      db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).find(recQuery).toArray(),
      db
        .collection<Student>(COLLECTIONS.STUDENTS)
        .find(studentQuery, {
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
        })
        .toArray(),
      db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
      db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).find({}).toArray(),
    ]);

    const classMap = new Map<string, AcademicClass>();
    for (const c of classes) {
      classMap.set(c.name.trim().toLowerCase(), c);
    }

    // Build studentId -> date -> array of period statuses (skipping holidays)
    const studentDates = new Map<
      string,
      Map<string, Array<{ status: AttendanceStatus; periodNumber?: number; periodKey?: string }>>
    >();

    for (const rec of records) {
      if (
        allowedTeacherClasses &&
        !allowedTeacherClasses.has(String(rec.className || '').trim().toLowerCase())
      ) {
        continue;
      }
      const holiday = getHolidayStatusForDate(events, settings.instituteRules, rec.date, rec.className);
      if (holiday.isHoliday && !rec.isHolidayOverride) continue;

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

    const minThreshold = Number(settings.instituteRules?.minAttendancePercent) || 75;
    const alerts: Array<{
      studentId: string;
      fullName: string;
      rollNumber: string;
      className: string;
      group: string;
      sectionName: string;
      shift: string;
      guardianPhone: string;
      present: number;
      absent: number;
      late: number;
      leave: number;
      totalRecordedDays: number;
      percentage: number;
      consecutiveAbsentDays: number;
      alertTypes: Array<'3_day_absent' | 'low_attendance'>;
      severity: 'critical' | 'warning';
      lastRecordedDate: string;
    }> = [];

    for (const stu of students) {
      if (
        allowedTeacherClasses &&
        !allowedTeacherClasses.has(String(stu.className || '').trim().toLowerCase())
      ) {
        continue;
      }
      const dMap = studentDates.get(stu.id);
      if (!dMap || dMap.size === 0) continue;

      const clsPolicy = resolveClassAttendancePolicy(
        classMap.get(String(stu.className || '').trim().toLowerCase()),
        settings.instituteRules
      );
      const sortedDatesDesc = Array.from(dMap.keys()).sort((a, b) => (a < b ? 1 : -1));
      const dayStatusesDesc: Array<{ date: string; status: AttendanceStatus }> = [];

      let present = 0;
      let absent = 0;
      let late = 0;
      let leave = 0;

      for (const d of sortedDatesDesc) {
        const rolled = rollupStudentDayStatus(dMap.get(d) || [], clsPolicy.rollupRule);
        dayStatusesDesc.push({ date: d, status: rolled });
        if (rolled === 'P') present += 1;
        else if (rolled === 'A') absent += 1;
        else if (rolled === 'L') late += 1;
        else if (rolled === 'LV') leave += 1;
      }

      const totalRecordedDays = dayStatusesDesc.length;
      const percentage =
        totalRecordedDays > 0
          ? Number((((present + late) / totalRecordedDays) * 100).toFixed(1))
          : 0;
      const consecutiveAbsentDays = computeConsecutiveAbsentStreak(dayStatusesDesc);

      const alertTypes: Array<'3_day_absent' | 'low_attendance'> = [];
      if (consecutiveAbsentDays >= 3) alertTypes.push('3_day_absent');
      if (totalRecordedDays >= 5 && percentage < clsPolicy.minAttendancePercent) {
        alertTypes.push('low_attendance');
      }

      if (alertTypes.length > 0) {
        alerts.push({
          studentId: stu.id,
          fullName: stu.fullName,
          rollNumber: String(stu.rollNumber ?? ''),
          className: stu.className,
          group: stu.group || 'General',
          sectionName: stu.sectionName || 'Common',
          shift: stu.shift || 'Morning',
          guardianPhone: pickGuardianPhone(stu),
          present,
          absent,
          late,
          leave,
          totalRecordedDays,
          percentage,
          consecutiveAbsentDays,
          alertTypes,
          severity: consecutiveAbsentDays >= 3 ? 'critical' : 'warning',
          lastRecordedDate: sortedDatesDesc[0] || todayBD,
        });
      }
    }

    alerts.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
      if (b.consecutiveAbsentDays !== a.consecutiveAbsentDays) {
        return b.consecutiveAbsentDays - a.consecutiveAbsentDays;
      }
      return a.percentage - b.percentage;
    });

    // unused import guard — keep clean
    void (null as unknown as ClassRoutineDay);

    return NextResponse.json(
      {
        startDate,
        endDate: todayBD,
        minAttendancePercent: minThreshold,
        totalAlerts: alerts.length,
        consecutive3DayCount: alerts.filter((a) => a.alertTypes.includes('3_day_absent')).length,
        lowAttendanceCount: alerts.filter((a) => a.alertTypes.includes('low_attendance')).length,
        alerts,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('Attendance alerts GET error:', err);
    return NextResponse.json({ error: 'Could not compute attendance alerts.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!assertTrustedOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session || !hasAdminRole(session, ['Admin', 'Institute Manager'])) {
      return NextResponse.json({ error: 'Admin or Institute Manager access required.' }, { status: 403 });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`attendance-alert-sms:${session.userId}:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'SMS rate limit reached. Please wait.');
    }

    const body = await req.json().catch(() => null);
    const studentId = String(body?.studentId || '').trim();
    const customNote = String(body?.message || '').trim().slice(0, 260);
    if (!studentId) {
      return NextResponse.json({ error: 'studentId is required.' }, { status: 400 });
    }

    const db = await getDb();
    const student = await db.collection<Student>(COLLECTIONS.STUDENTS).findOne({ id: studentId });
    if (!student) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }

    const phone = pickGuardianPhone(student);
    if (!phone) {
      return NextResponse.json({ error: 'No guardian phone number on file.' }, { status: 400 });
    }

    const settings = await ensureSettingsDoc(db);
    const schoolName = settings.cmsConfig?.schoolName?.trim() || 'Our Institute';
    const message =
      customNote ||
      `Dear Guardian, attendance alert for ${student.fullName} (${student.className} - ${student.sectionName}). Please ensure regular attendance and contact ${schoolName} office if needed.`;

    const res = await sendSmsBatch(settings.smsConfig, [phone], message);
    const nowIso = new Date().toISOString();

    const smsLog: SmsLog = {
      id: `sms-${crypto.randomBytes(6).toString('hex')}`,
      recipientGroup: `Attendance Alert: ${student.fullName} (${student.className})`,
      recipientCount: 1,
      message,
      sentAt: nowIso,
      status: res.status,
      provider: res.provider,
      deliveredCount: res.deliveredCount,
      failedCount: res.failedCount,
      ...(res.errorSummary ? { errorSummary: res.errorSummary } : {}),
    };
    await db.collection<SmsLog>(COLLECTIONS.SMS_LOGS).insertOne(smsLog);

    await writeAuditLog(db, {
      req,
      session,
      action: 'attendance.alert_sms',
      targetType: 'student',
      targetId: studentId,
      summary: `Sent attendance alert SMS for ${student.fullName} (${res.status})`,
    });

    return NextResponse.json({
      ok: true,
      status: res.status,
      message:
        res.status === 'Delivered'
          ? `Alert SMS delivered to ${student.fullName}'s guardian.`
          : res.status === 'Not Configured'
          ? 'Live SMS gateway is not configured on the server yet.'
          : res.errorSummary || `SMS status: ${res.status}`,
    });
  } catch (err) {
    console.error('Attendance alert SMS error:', err);
    return NextResponse.json({ error: 'Could not send alert SMS.' }, { status: 500 });
  }
}
