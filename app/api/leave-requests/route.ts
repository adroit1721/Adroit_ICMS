import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceEntry,
  AttendanceRecord,
  ClassRoutineDay,
  LeaveRequest,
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
import { writeAuditLog } from '@/lib/server/audit-log';
import {
  enumerateDates,
  getHolidayStatusForDate,
  getRoutinePeriodsForSlot,
  getTodayDateBD,
  isValidDateString,
  loadTeacherAssignedClassNames,
  normalizeGroupKey,
  normalizeSectionKey,
  normalizeShift,
  resolveClassAttendancePolicy,
  resolveSheetOwnership,
} from '@/lib/server/attendance-policy';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`leave-get:${session.userId}:${ip}`, 90, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many requests.');
    }

    const db = await getDb();
    const { searchParams } = new URL(req.url);
    const statusFilter = (searchParams.get('status') || '').trim().toLowerCase();
    const todayBD = getTodayDateBD();

    // Student self-view only
    if (session.portal === 'student') {
      const list = await db
        .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
        .find({ studentId: session.userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
      return NextResponse.json(
        {
          today: todayBD,
          requests: list.map((r) => stripMongoDoc(r as unknown as Record<string, unknown>)),
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    const isAllowedAdmin = hasAdminRole(session, ['Admin', 'Institute Manager']);
    const isTeacher = session.portal === 'teacher';
    if (!isAllowedAdmin && !isTeacher) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const query: Record<string, unknown> = {};
    if (statusFilter && ['pending', 'approved', 'rejected', 'cancelled'].includes(statusFilter)) {
      query.status = statusFilter;
    }

    let allowedClasses: Set<string> | null = null;
    if (isTeacher) {
      const teacher = await db.collection<Teacher>(COLLECTIONS.TEACHERS).findOne({ id: session.userId });
      if (!teacher) {
        return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
      }
      allowedClasses = await loadTeacherAssignedClassNames(db, teacher);
    }

    const rawList = await db
      .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
      .find(query)
      .sort({ createdAt: -1 })
      .limit(150)
      .toArray();

    const filtered = rawList.filter((r) => {
      if (!allowedClasses) return true;
      return allowedClasses.has(String(r.className || '').trim().toLowerCase());
    });

    return NextResponse.json(
      {
        today: todayBD,
        isAdminOrManager: isAllowedAdmin,
        requests: filtered.map((r) => ({
          ...stripMongoDoc(r as unknown as Record<string, unknown>),
          requiresAdminForPastDates: r.startDate < todayBD,
        })),
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('Leave requests GET error:', err);
    return NextResponse.json({ error: 'Could not load leave requests.' }, { status: 500 });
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

    const ip = getClientIp(req);
    const rl = await checkRateLimitDistributed(`leave-post:${session.userId}:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many leave actions.');
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const action = String(body.action || 'submit').trim().toLowerCase();
    const db = await getDb();
    const settings = await ensureSettingsDoc(db);
    const todayBD = getTodayDateBD();
    const nowIso = new Date().toISOString();

    // ─── ACTION 1: Student Submits Leave Request ───
    if (action === 'submit') {
      if (session.portal !== 'student') {
        return NextResponse.json({ error: 'Only students can submit leave requests here.' }, { status: 403 });
      }

      const startDate = String(body.startDate || '').trim();
      const endDate = String(body.endDate || startDate).trim();
      const reason = String(body.reason || '').trim().slice(0, 400);
      const attachmentNote = String(body.attachmentNote || '').trim().slice(0, 200);

      if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
        return NextResponse.json({ error: 'Please provide valid start and end dates.' }, { status: 400 });
      }
      if (startDate > endDate) {
        return NextResponse.json({ error: 'End date cannot be earlier than start date.' }, { status: 400 });
      }
      if (!reason || reason.length < 4) {
        return NextResponse.json({ error: 'Please enter a brief reason for leave.' }, { status: 400 });
      }

      const allDates = enumerateDates(startDate, endDate, 31);
      if (allDates.length === 0 || allDates.length > 30) {
        return NextResponse.json(
          { error: 'Leave request range must be between 1 and 30 days.' },
          { status: 400 }
        );
      }

      const student = await db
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
      if (!student) {
        return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
      }

      // Check overlapping pending/approved leave
      const overlap = await db.collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS).findOne({
        studentId: student.id,
        status: { $in: ['pending', 'approved'] },
        startDate: { $lte: endDate },
        endDate: { $gte: startDate },
      });
      if (overlap) {
        return NextResponse.json(
          { error: `You already have a ${overlap.status} leave request covering these dates.` },
          { status: 409 }
        );
      }

      const events = await db
        .collection<AcademicEvent>(COLLECTIONS.EVENTS)
        .find({ type: 'Holiday' })
        .toArray();

      const workingDates = allDates.filter((d) => {
        const info = getHolidayStatusForDate(events, settings.instituteRules, d, student.className);
        return !info.isHoliday && !info.isOffDay;
      });

      const doc: LeaveRequest = {
        id: `lv-${crypto.randomBytes(6).toString('hex')}`,
        studentId: student.id,
        studentName: student.fullName,
        rollNumber: String(student.rollNumber ?? ''),
        className: student.className,
        group: normalizeGroupKey(student.group),
        sectionName: normalizeSectionKey(student.sectionName),
        shift: normalizeShift(student.shift),
        startDate,
        endDate,
        totalWorkingDays: Math.max(workingDates.length, 1),
        reason,
        ...(attachmentNote ? { attachmentNote } : {}),
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS).insertOne(doc);
      return NextResponse.json({ ok: true, request: doc });
    }

    // ─── ACTION 2: Student Cancels Pending Leave Request ───
    if (action === 'cancel') {
      const requestId = String(body.requestId || '').trim();
      const existing = await db.collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS).findOne({ id: requestId });
      if (!existing) {
        return NextResponse.json({ error: 'Leave request not found.' }, { status: 404 });
      }
      if (session.portal === 'student' && existing.studentId !== session.userId) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }
      if (existing.status !== 'pending') {
        return NextResponse.json({ error: 'Only pending requests can be cancelled.' }, { status: 400 });
      }
      await db
        .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
        .updateOne({ id: requestId }, { $set: { status: 'cancelled', updatedAt: nowIso } });
      return NextResponse.json({ ok: true });
    }

    // ─── ACTION 3: Approve or Reject Leave Request (Class Teacher / Admin / Manager) ───
    if (action === 'approve' || action === 'reject') {
      const requestId = String(body.requestId || '').trim();
      const reviewRemark = String(body.reviewRemark || '').trim().slice(0, 240);
      if (!requestId) {
        return NextResponse.json({ error: 'requestId is required.' }, { status: 400 });
      }

      const isAllowedAdmin = hasAdminRole(session, ['Admin', 'Institute Manager']);
      const isTeacher = session.portal === 'teacher';
      if (!isAllowedAdmin && !isTeacher) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }

      const leaveDoc = await db
        .collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS)
        .findOne({ id: requestId });
      if (!leaveDoc) {
        return NextResponse.json({ error: 'Leave request not found.' }, { status: 404 });
      }
      if (leaveDoc.status !== 'pending') {
        return NextResponse.json({ error: `Request is already ${leaveDoc.status}.` }, { status: 400 });
      }

      // Past-date rule: strictly Admin / Institute Manager!
      if (leaveDoc.startDate < todayBD && !isAllowedAdmin) {
        return NextResponse.json(
          {
            error:
              'This leave includes past dates. Only Admin or Institute Manager can approve or reject past-date leaves.',
          },
          { status: 403 }
        );
      }

      const [classObj, events, routines, teachers] = await Promise.all([
        db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).findOne({ name: leaveDoc.className }),
        db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
        db
          .collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES)
          .find({ className: leaveDoc.className })
          .toArray(),
        db
          .collection<Teacher>(COLLECTIONS.TEACHERS)
          .find({}, { projection: { id: 1, name: 1 } })
          .toArray(),
      ]);

      let reviewerName = session.username || session.role;
      if (isTeacher && !isAllowedAdmin) {
        const teacherDoc = await db
          .collection<Teacher>(COLLECTIONS.TEACHERS)
          .findOne({ id: session.userId });
        if (!teacherDoc) {
          return NextResponse.json({ error: 'Teacher profile not found.' }, { status: 404 });
        }
        reviewerName = teacherDoc.name || reviewerName;
        const ownership = await resolveSheetOwnership(db, {
          date: leaveDoc.startDate,
          classObj,
          rules: settings.instituteRules,
          className: leaveDoc.className,
          group: leaveDoc.group,
          sectionName: leaveDoc.sectionName,
          shift: leaveDoc.shift,
          periodKey: 'DAY',
          teachers,
          classRoutines: routines,
        });
        const isAssignedOwner =
          ownership.ownerTeacherId === teacherDoc.id ||
          ownership.proxy?.proxyTeacherId === teacherDoc.id ||
          (classObj?.classTeacherMappings || []).some(
            (m) =>
              m.teacherId === teacherDoc.id &&
              normalizeSectionKey(m.sectionName).toLowerCase() ===
                normalizeSectionKey(leaveDoc.sectionName).toLowerCase()
          );
        if (!isAssignedOwner) {
          return NextResponse.json(
            { error: 'Only this section’s Class Teacher / 1st-Period Owner or Admin can review this leave.' },
            { status: 403 }
          );
        }
      }

      const nextStatus = action === 'approve' ? 'approved' : 'rejected';
      await db.collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS).updateOne(
        { id: requestId },
        {
          $set: {
            status: nextStatus,
            reviewedBy: reviewerName,
            reviewedById: session.userId,
            reviewedRole: session.role,
            ...(reviewRemark ? { reviewRemark } : {}),
            reviewedAt: nowIso,
            updatedAt: nowIso,
          },
        }
      );

      // Auto-write LV entries across working dates when approved!
      let syncedDays = 0;
      if (action === 'approve') {
        const policy = resolveClassAttendancePolicy(classObj, settings.instituteRules);
        const dates = enumerateDates(leaveDoc.startDate, leaveDoc.endDate, 31);

        for (const d of dates) {
          const hol = getHolidayStatusForDate(events, settings.instituteRules, d, leaveDoc.className);
          if (hol.isHoliday || hol.isOffDay) continue;

          const periodKeysToMark =
            policy.attendanceMode === 'period'
              ? (() => {
                  const rps = getRoutinePeriodsForSlot(
                    routines,
                    d,
                    leaveDoc.className,
                    leaveDoc.group,
                    leaveDoc.sectionName,
                    leaveDoc.shift
                  );
                  return rps.length > 0 ? rps.map((p) => p.periodKey) : ['P1'];
                })()
              : ['DAY'];

          for (const pk of periodKeysToMark) {
            const filter =
              pk === 'DAY'
                ? {
                    date: d,
                    className: leaveDoc.className,
                    group: leaveDoc.group,
                    sectionName: leaveDoc.sectionName,
                    shift: leaveDoc.shift,
                    $or: [{ periodKey: 'DAY' }, { periodKey: { $exists: false } }, { periodKey: '' }],
                  }
                : {
                    date: d,
                    className: leaveDoc.className,
                    group: leaveDoc.group,
                    sectionName: leaveDoc.sectionName,
                    shift: leaveDoc.shift,
                    periodKey: pk,
                  };

            const existingRec = await db
              .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
              .findOne(filter);

            if (existingRec) {
              const hasStudent = (existingRec.entries || []).some(
                (e) => e.studentId === leaveDoc.studentId
              );
              const nextEntries: AttendanceEntry[] = hasStudent
                ? existingRec.entries.map((e) =>
                    e.studentId === leaveDoc.studentId
                      ? {
                          ...e,
                          status: 'LV',
                          remark: `Approved Leave: ${leaveDoc.reason.slice(0, 60)}`,
                          leaveRequestId: leaveDoc.id,
                        }
                      : e
                  )
                : [
                    ...(existingRec.entries || []),
                    {
                      studentId: leaveDoc.studentId,
                      rollNumber: leaveDoc.rollNumber || '',
                      fullName: leaveDoc.studentName,
                      status: 'LV',
                      remark: `Approved Leave: ${leaveDoc.reason.slice(0, 60)}`,
                      leaveRequestId: leaveDoc.id,
                    },
                  ];
              const nextSummary = {
                present: nextEntries.filter((e) => e.status === 'P').length,
                absent: nextEntries.filter((e) => e.status === 'A').length,
                late: nextEntries.filter((e) => e.status === 'L').length,
                leave: nextEntries.filter((e) => e.status === 'LV').length,
                total: nextEntries.length,
              };
              await db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).updateOne(
                { id: existingRec.id },
                { $set: { entries: nextEntries, summary: nextSummary, updatedAt: nowIso } }
              );
            }
          }
          syncedDays += 1;
        }
      }

      await writeAuditLog(db, {
        req,
        session,
        action: `leave.${nextStatus}`,
        targetType: 'leave_request',
        targetId: requestId,
        summary: `${nextStatus === 'approved' ? 'Approved' : 'Rejected'} leave for ${leaveDoc.studentName} (${leaveDoc.startDate} to ${leaveDoc.endDate})`,
      });

      return NextResponse.json({ ok: true, status: nextStatus, syncedDays });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err) {
    console.error('Leave requests POST error:', err);
    return NextResponse.json({ error: 'Could not process leave request.' }, { status: 500 });
  }
}
