import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceProxyAssignment,
  AttendanceRecord,
  ClassRoutineDay,
  LateArrivalFlag,
  LeaveRequest,
  ShiftType,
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
  getHolidayStatusForDate,
  getRoutinePeriodsForSlot,
  getTodayDateBD,
  isValidDateString,
  normalizeGroupKey,
  normalizePeriodKey,
  normalizeSectionKey,
  normalizeShift,
  resolveClassAttendancePolicy,
  resolveSheetOwnership,
} from '@/lib/server/attendance-policy';
import {
  getClassSelectableGroups,
  getEffectiveSectionsForClassGroup,
} from '@/lib/academic-helpers';

export const dynamic = 'force-dynamic';

interface StatusSlotSummary {
  className: string;
  group: string;
  sectionName: string;
  shift: ShiftType;
  attendanceMode: 'day' | 'period';
  periodKey: string;
  periodLabel: string;
  ownerTeacherId: string | null;
  ownerTeacherName: string | null;
  ownerSource: string;
  proxyTeacherId: string | null;
  proxyTeacherName: string | null;
  isSubmitted: boolean;
  present: number;
  absent: number;
  late: number;
  leave: number;
  total: number;
  isHoliday: boolean;
  holidayTitle?: string;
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
    const rl = await checkRateLimitDistributed(`attendance-status:${session.userId}:${ip}`, 90, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many status requests.');
    }

    const { searchParams } = new URL(req.url);
    const todayBD = getTodayDateBD();
    const dateParam = (searchParams.get('date') || todayBD).trim();
    const date = isValidDateString(dateParam) ? dateParam : todayBD;
    const summaryOnly = searchParams.get('summaryOnly') === '1' && isAllowedAdmin;

    const db = await getDb();
    const settings = await ensureSettingsDoc(db);

    const [classes, records, events, routines, teachers, pendingLeavesCount, pendingLateFlags] =
      await Promise.all([
        db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).find({}).toArray(),
        db
          .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
          .find(
            { date },
            summaryOnly
              ? { projection: { _id: 0, className: 1, group: 1, sectionName: 1, shift: 1, periodKey: 1, summary: 1 } }
              : undefined
          )
          .toArray(),
        db.collection<AcademicEvent>(COLLECTIONS.EVENTS).find({ type: 'Holiday' }).toArray(),
        db.collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES).find({}).toArray(),
        summaryOnly
          ? Promise.resolve([] as Teacher[])
          : db
              .collection<Teacher>(COLLECTIONS.TEACHERS)
              .find({}, { projection: { id: 1, name: 1, employeeId: 1, designation: 1 } })
              .toArray(),
        db.collection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS).countDocuments({ status: 'pending' }),
        summaryOnly
          ? db
              .collection<LateArrivalFlag>(COLLECTIONS.ATTENDANCE_EXCEPTIONS)
              .countDocuments({ kind: 'late_flag', date, status: 'pending' })
          : db
              .collection<LateArrivalFlag>(COLLECTIONS.ATTENDANCE_EXCEPTIONS)
              .find({ kind: 'late_flag', date, status: 'pending' })
              .sort({ createdAt: -1 })
              .toArray(),
      ]);

    // Deduplicate classes by name (active cycle wins)
    const seenClass = new Set<string>();
    const uniqueClasses = classes
      .filter((c) => {
        const key = c.name.trim().toLowerCase();
        if (seenClass.has(key)) return false;
        seenClass.add(key);
        return true;
      })
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

    const recordMap = new Map<string, AttendanceRecord>();
    for (const r of records) {
      const pk = normalizePeriodKey(r.periodKey || 'DAY');
      const key = `${r.className}::${normalizeGroupKey(r.group)}::${normalizeSectionKey(r.sectionName)}::${normalizeShift(r.shift)}::${pk}`;
      recordMap.set(key, r);
    }

    if (summaryOnly) {
      let totalSlots = 0;
      let submittedSlots = 0;
      let pendingCount = 0;
      let schoolPresent = 0;
      let schoolAbsent = 0;
      let schoolLate = 0;
      let schoolLeave = 0;
      let schoolTotal = 0;
      const holidayTitles = new Set<string>();

      for (const cls of uniqueClasses) {
        const policy = resolveClassAttendancePolicy(cls, settings.instituteRules);
        const holiday = getHolidayStatusForDate(events, settings.instituteRules, date, cls.name);
        if (holiday.isHoliday && holiday.eventTitle) {
          holidayTitles.add(holiday.eventTitle);
        }
        const shifts = cls.shifts && cls.shifts.length > 0 ? cls.shifts : (['Morning'] as ShiftType[]);
        const groups = getClassSelectableGroups(cls);
        const effGroups = groups.length > 0 ? groups : ['General'];

        for (const sh of shifts) {
          for (const grp of effGroups) {
            const sections = getEffectiveSectionsForClassGroup(
              cls,
              grp as 'Science' | 'Humanities' | 'Business Studies' | 'General'
            );
            const effSections = sections.length > 0 ? sections : ['Common'];

            for (const sec of effSections) {
              if (policy.attendanceMode === 'period') {
                const routinePeriods = getRoutinePeriodsForSlot(
                  routines,
                  date,
                  cls.name,
                  grp,
                  sec,
                  sh
                );
                const periodList =
                  routinePeriods.length > 0
                    ? routinePeriods
                    : [{ periodKey: 'P1', periodNumber: 1 }];
                for (const p of periodList) {
                  totalSlots += 1;
                  const recKey = `${cls.name}::${normalizeGroupKey(grp)}::${normalizeSectionKey(sec)}::${normalizeShift(sh)}::${p.periodKey}`;
                  const rec = recordMap.get(recKey);
                  if (rec) {
                    submittedSlots += 1;
                    if (p.periodNumber === 1) {
                      schoolPresent += rec.summary.present;
                      schoolAbsent += rec.summary.absent;
                      schoolLate += rec.summary.late;
                      schoolLeave += rec.summary.leave;
                      schoolTotal += rec.summary.total;
                    }
                  } else if (!holiday.isHoliday) {
                    pendingCount += 1;
                  }
                }
              } else {
                totalSlots += 1;
                const recKey = `${cls.name}::${normalizeGroupKey(grp)}::${normalizeSectionKey(sec)}::${normalizeShift(sh)}::DAY`;
                const rec = recordMap.get(recKey);
                if (rec) {
                  submittedSlots += 1;
                  schoolPresent += rec.summary.present;
                  schoolAbsent += rec.summary.absent;
                  schoolLate += rec.summary.late;
                  schoolLeave += rec.summary.leave;
                  schoolTotal += rec.summary.total;
                } else if (!holiday.isHoliday) {
                  pendingCount += 1;
                }
              }
            }
          }
        }
      }

      const attendanceRate =
        schoolTotal > 0 ? Number((((schoolPresent + schoolLate) / schoolTotal) * 100).toFixed(1)) : 0;

      return NextResponse.json(
        {
          date,
          today: todayBD,
          summaryOnly: true,
          isHolidayToday: holidayTitles.size > 0,
          holidayTitles: Array.from(holidayTitles),
          summary: {
            totalSlots,
            submittedSlots,
            pendingCount,
            unassignedCount: 0,
            present: schoolPresent,
            absent: schoolAbsent,
            late: schoolLate,
            leave: schoolLeave,
            totalStudentsRecorded: schoolTotal,
            attendanceRate,
            pendingLeavesCount,
            pendingLateFlagsCount:
              typeof pendingLateFlags === 'number' ? pendingLateFlags : pendingLateFlags.length,
          },
          pendingSlots: [],
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    const lateFlagsList = Array.isArray(pendingLateFlags) ? pendingLateFlags : [];
    const slots: StatusSlotSummary[] = [];
    let schoolPresent = 0;
    let schoolAbsent = 0;
    let schoolLate = 0;
    let schoolLeave = 0;
    let schoolTotal = 0;
    const holidayTitles = new Set<string>();

    for (const cls of uniqueClasses) {
      const policy = resolveClassAttendancePolicy(cls, settings.instituteRules);
      const holiday = getHolidayStatusForDate(events, settings.instituteRules, date, cls.name);
      if (holiday.isHoliday && holiday.eventTitle) {
        holidayTitles.add(holiday.eventTitle);
      }

      const shifts = cls.shifts && cls.shifts.length > 0 ? cls.shifts : (['Morning'] as ShiftType[]);
      const groups = getClassSelectableGroups(cls);
      const effGroups = groups.length > 0 ? groups : ['General'];

      for (const sh of shifts) {
        for (const grp of effGroups) {
          const sections = getEffectiveSectionsForClassGroup(
            cls,
            grp as 'Science' | 'Humanities' | 'Business Studies' | 'General'
          );
          const effSections = sections.length > 0 ? sections : ['Common'];

          for (const sec of effSections) {
            if (policy.attendanceMode === 'period') {
              const routinePeriods = getRoutinePeriodsForSlot(
                routines,
                date,
                cls.name,
                grp,
                sec,
                sh
              );
              const periodList =
                routinePeriods.length > 0
                  ? routinePeriods
                  : [{ periodKey: 'P1', periodNumber: 1, periodLabel: 'Period 1', time: '', subjectName: '', teacherName: '' }];

              for (const p of periodList) {
                const owner = await resolveSheetOwnership(db, {
                  date,
                  classObj: cls,
                  rules: settings.instituteRules,
                  className: cls.name,
                  group: grp,
                  sectionName: sec,
                  shift: sh,
                  periodKey: p.periodKey,
                  teachers,
                  classRoutines: routines,
                });

                const recKey = `${cls.name}::${normalizeGroupKey(grp)}::${normalizeSectionKey(sec)}::${normalizeShift(sh)}::${p.periodKey}`;
                const rec = recordMap.get(recKey);

                if (isTeacher) {
                  const isMine =
                    owner.ownerTeacherId === session.userId ||
                    owner.proxy?.proxyTeacherId === session.userId;
                  if (!isMine) continue;
                }

                // Only count Period 1 into school-wide totals to avoid multiplying students by 6 periods
                if (rec && p.periodNumber === 1) {
                  schoolPresent += rec.summary.present;
                  schoolAbsent += rec.summary.absent;
                  schoolLate += rec.summary.late;
                  schoolLeave += rec.summary.leave;
                  schoolTotal += rec.summary.total;
                }

                slots.push({
                  className: cls.name,
                  group: grp,
                  sectionName: sec,
                  shift: sh,
                  attendanceMode: 'period',
                  periodKey: p.periodKey,
                  periodLabel: p.periodLabel,
                  ownerTeacherId: owner.ownerTeacherId,
                  ownerTeacherName: owner.ownerTeacherName,
                  ownerSource: owner.ownerSource,
                  proxyTeacherId: owner.proxy?.proxyTeacherId || null,
                  proxyTeacherName: owner.proxy?.proxyTeacherName || null,
                  isSubmitted: Boolean(rec),
                  present: rec?.summary.present || 0,
                  absent: rec?.summary.absent || 0,
                  late: rec?.summary.late || 0,
                  leave: rec?.summary.leave || 0,
                  total: rec?.summary.total || 0,
                  isHoliday: holiday.isHoliday,
                  ...(holiday.eventTitle ? { holidayTitle: holiday.eventTitle } : {}),
                });
              }
            } else {
              const owner = await resolveSheetOwnership(db, {
                date,
                classObj: cls,
                rules: settings.instituteRules,
                className: cls.name,
                group: grp,
                sectionName: sec,
                shift: sh,
                periodKey: 'DAY',
                teachers,
                classRoutines: routines,
              });

              const recKey = `${cls.name}::${normalizeGroupKey(grp)}::${normalizeSectionKey(sec)}::${normalizeShift(sh)}::DAY`;
              const rec = recordMap.get(recKey);

              if (isTeacher) {
                const isMine =
                  owner.ownerTeacherId === session.userId ||
                  owner.proxy?.proxyTeacherId === session.userId;
                if (!isMine) continue;
              }

              if (rec) {
                schoolPresent += rec.summary.present;
                schoolAbsent += rec.summary.absent;
                schoolLate += rec.summary.late;
                schoolLeave += rec.summary.leave;
                schoolTotal += rec.summary.total;
              }

              slots.push({
                className: cls.name,
                group: grp,
                sectionName: sec,
                shift: sh,
                attendanceMode: 'day',
                periodKey: 'DAY',
                periodLabel: 'Daily Roll Call',
                ownerTeacherId: owner.ownerTeacherId,
                ownerTeacherName: owner.ownerTeacherName,
                ownerSource: owner.ownerSource,
                proxyTeacherId: owner.proxy?.proxyTeacherId || null,
                proxyTeacherName: owner.proxy?.proxyTeacherName || null,
                isSubmitted: Boolean(rec),
                present: rec?.summary.present || 0,
                absent: rec?.summary.absent || 0,
                late: rec?.summary.late || 0,
                leave: rec?.summary.leave || 0,
                total: rec?.summary.total || 0,
                isHoliday: holiday.isHoliday,
                ...(holiday.eventTitle ? { holidayTitle: holiday.eventTitle } : {}),
              });
            }
          }
        }
      }
    }

    const totalSlots = slots.length;
    const submittedSlots = slots.filter((s) => s.isSubmitted).length;
    const pendingSlots = slots.filter((s) => !s.isSubmitted && !s.isHoliday);
    const unassignedCount = slots.filter(
      (s) => !s.ownerTeacherId && !s.proxyTeacherId
    ).length;
    const attendanceRate =
      schoolTotal > 0 ? Number((((schoolPresent + schoolLate) / schoolTotal) * 100).toFixed(1)) : 0;

    return NextResponse.json(
      {
        date,
        today: todayBD,
        isHolidayToday: holidayTitles.size > 0,
        holidayTitles: Array.from(holidayTitles),
        summary: {
          totalSlots,
          submittedSlots,
          pendingCount: pendingSlots.length,
          unassignedCount,
          present: schoolPresent,
          absent: schoolAbsent,
          late: schoolLate,
          leave: schoolLeave,
          totalStudentsRecorded: schoolTotal,
          attendanceRate,
          pendingLeavesCount,
          pendingLateFlagsCount: lateFlagsList.length,
        },
        slots,
        pendingSlots: pendingSlots.slice(0, 30),
        pendingLateFlags: isAllowedAdmin
          ? lateFlagsList.map((f) => stripMongoDoc(f as unknown as Record<string, unknown>))
          : lateFlagsList
              .filter((f) =>
                slots.some(
                  (s) =>
                    s.className === f.className &&
                    s.sectionName === f.sectionName &&
                    s.shift === f.shift
                )
              )
              .map((f) => stripMongoDoc(f as unknown as Record<string, unknown>)),
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('Attendance status GET error:', err);
    return NextResponse.json({ error: 'Could not load attendance status.' }, { status: 500 });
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
    const rl = await checkRateLimitDistributed(`attendance-exc:${session.userId}:${ip}`, 40, 60_000);
    if (!rl.allowed) {
      return rateLimitResponse(rl.retryAfterSeconds, 'Too many requests.');
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const action = String(body.action || '').trim();
    const isAllowedAdmin = hasAdminRole(session, ['Admin', 'Institute Manager']);
    const isTeacher = session.portal === 'teacher';
    const db = await getDb();
    const todayBD = getTodayDateBD();
    const nowIso = new Date().toISOString();

    // ─── ACTION 1: Assign 1-Day Proxy Teacher (Admin / Manager only) ───
    if (action === 'assign_proxy') {
      if (!isAllowedAdmin) {
        return NextResponse.json(
          { error: 'Only Admin or Institute Manager can assign a proxy teacher.' },
          { status: 403 }
        );
      }

      const date = String(body.date || todayBD).trim();
      const className = String(body.className || '').trim();
      const group = normalizeGroupKey(body.group);
      const sectionName = normalizeSectionKey(body.sectionName);
      const shift = normalizeShift(body.shift);
      const periodKey = normalizePeriodKey(body.periodKey || 'DAY');
      const proxyTeacherId = String(body.proxyTeacherId || '').trim();
      const reason = String(body.reason || '').trim().slice(0, 140);

      if (!isValidDateString(date) || !className || !proxyTeacherId) {
        return NextResponse.json(
          { error: 'Valid date, className, and proxyTeacherId are required.' },
          { status: 400 }
        );
      }

      const proxyTeacher = await db
        .collection<Teacher>(COLLECTIONS.TEACHERS)
        .findOne({ id: proxyTeacherId }, { projection: { id: 1, name: 1 } });
      if (!proxyTeacher) {
        return NextResponse.json({ error: 'Selected teacher not found.' }, { status: 404 });
      }

      const proxyDoc: AttendanceProxyAssignment = {
        id: `prx-${crypto.randomBytes(6).toString('hex')}`,
        kind: 'proxy',
        date,
        className,
        group,
        sectionName,
        shift,
        periodKey,
        proxyTeacherId: proxyTeacher.id,
        proxyTeacherName: proxyTeacher.name,
        assignedById: session.userId,
        assignedByName: session.username || session.role,
        ...(reason ? { reason } : {}),
        createdAt: nowIso,
      };

      await db.collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS).updateOne(
        { kind: 'proxy', date, className, group, sectionName, shift, periodKey },
        { $set: proxyDoc },
        { upsert: true }
      );

      await writeAuditLog(db, {
        req,
        session,
        action: 'attendance.proxy_assign',
        targetType: 'attendance',
        targetId: proxyDoc.id,
        summary: `Assigned ${proxyTeacher.name} as 1-day proxy for ${className} (${sectionName}, ${periodKey}) on ${date}`,
        metadata: { date, className, group, sectionName, shift, periodKey, proxyTeacherId },
      });

      return NextResponse.json({ ok: true, proxy: proxyDoc });
    }

    // ─── ACTION 2: Flag Late Arrival (for later-period teachers in day-wise mode) ───
    if (action === 'flag_late') {
      if (!isTeacher && !isAllowedAdmin) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }

      const date = String(body.date || todayBD).trim();
      const className = String(body.className || '').trim();
      const group = normalizeGroupKey(body.group);
      const sectionName = normalizeSectionKey(body.sectionName);
      const shift = normalizeShift(body.shift);
      const studentId = String(body.studentId || '').trim();
      const periodLabel = String(body.periodLabel || 'Later Period').trim().slice(0, 40);
      const note = String(body.note || '').trim().slice(0, 140);

      if (date !== todayBD && !isAllowedAdmin) {
        return NextResponse.json({ error: 'Late arrivals can only be flagged for today.' }, { status: 403 });
      }
      if (!className || !studentId) {
        return NextResponse.json({ error: 'className and studentId are required.' }, { status: 400 });
      }

      const student = await db
        .collection<{ id: string; fullName: string; rollNumber?: number | string }>(COLLECTIONS.STUDENTS)
        .findOne({ id: studentId }, { projection: { id: 1, fullName: 1, rollNumber: 1 } });
      if (!student) {
        return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
      }

      let teacherName = session.username || session.role;
      if (isTeacher) {
        const t = await db
          .collection<Teacher>(COLLECTIONS.TEACHERS)
          .findOne({ id: session.userId }, { projection: { name: 1 } });
        if (t?.name) teacherName = t.name;
      }

      const flagDoc: LateArrivalFlag = {
        id: `lfl-${crypto.randomBytes(6).toString('hex')}`,
        kind: 'late_flag',
        date,
        className,
        group,
        sectionName,
        shift,
        studentId: student.id,
        studentName: student.fullName,
        rollNumber: String(student.rollNumber ?? ''),
        flaggedByTeacherId: session.userId,
        flaggedByTeacherName: teacherName,
        periodLabel,
        ...(note ? { note } : {}),
        status: 'pending',
        createdAt: nowIso,
      };

      await db.collection<LateArrivalFlag>(COLLECTIONS.ATTENDANCE_EXCEPTIONS).insertOne(flagDoc);
      return NextResponse.json({ ok: true, flag: flagDoc });
    }

    // ─── ACTION 3: Resolve Late-Arrival Flag (Class Teacher / Admin / Manager) ───
    if (action === 'resolve_late') {
      const flagId = String(body.flagId || '').trim();
      const decision = body.decision === 'accept' ? 'accept' : 'dismiss';
      if (!flagId) {
        return NextResponse.json({ error: 'flagId is required.' }, { status: 400 });
      }

      const flag = (await db
        .collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS)
        .findOne({ id: flagId, kind: 'late_flag' })) as unknown as LateArrivalFlag | null;
      if (!flag) {
        return NextResponse.json({ error: 'Late arrival note not found.' }, { status: 404 });
      }

      if (!isAllowedAdmin) {
        if (!isTeacher || flag.date !== todayBD) {
          return NextResponse.json(
            { error: 'Only Admin/Manager can resolve past-date late flags.' },
            { status: 403 }
          );
        }
        const settings = await ensureSettingsDoc(db);
        const [classObj, routines, teachers] = await Promise.all([
          db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).findOne({ name: flag.className }),
          db
            .collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES)
            .find({ className: flag.className })
            .toArray(),
          db
            .collection<Teacher>(COLLECTIONS.TEACHERS)
            .find({}, { projection: { id: 1, name: 1 } })
            .toArray(),
        ]);
        const ownership = await resolveSheetOwnership(db, {
          date: flag.date,
          classObj,
          rules: settings.instituteRules,
          className: flag.className,
          group: flag.group,
          sectionName: flag.sectionName,
          shift: flag.shift,
          periodKey: 'DAY',
          teachers,
          classRoutines: routines,
        });
        const isOwner =
          ownership.ownerTeacherId === session.userId ||
          ownership.proxy?.proxyTeacherId === session.userId;
        if (!isOwner) {
          return NextResponse.json(
            { error: 'Only the Class Teacher, 1st-Period Owner, or Admin can update this sheet.' },
            { status: 403 }
          );
        }
      }

      let resolverName = session.username || session.role;
      if (isTeacher) {
        const t = await db
          .collection<Teacher>(COLLECTIONS.TEACHERS)
          .findOne({ id: session.userId }, { projection: { name: 1 } });
        if (t?.name) resolverName = t.name;
      }

      await db.collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS).updateOne(
        { id: flagId },
        {
          $set: {
            status: decision === 'accept' ? 'accepted' : 'dismissed',
            resolvedByName: resolverName,
            resolvedAt: nowIso,
          },
        }
      );

      if (decision === 'accept') {
        // Update student status to 'L' in the day-wise record
        const rec = await db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).findOne({
          date: flag.date,
          className: flag.className,
          group: flag.group,
          sectionName: flag.sectionName,
          shift: flag.shift,
          $or: [{ periodKey: 'DAY' }, { periodKey: { $exists: false } }, { periodKey: '' }],
        });
        if (rec) {
          const nextEntries = (rec.entries || []).map((e) =>
            e.studentId === flag.studentId
              ? {
                  ...e,
                  status: 'L' as const,
                  remark: e.remark
                    ? `${e.remark} (Late: ${flag.periodLabel || 'Later'})`
                    : `Arrived late (${flag.periodLabel || 'Later'})`,
                }
              : e
          );
          const nextSummary = {
            present: nextEntries.filter((e) => e.status === 'P').length,
            absent: nextEntries.filter((e) => e.status === 'A').length,
            late: nextEntries.filter((e) => e.status === 'L').length,
            leave: nextEntries.filter((e) => e.status === 'LV').length,
            total: nextEntries.length,
          };
          await db.collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS).updateOne(
            { id: rec.id },
            { $set: { entries: nextEntries, summary: nextSummary, updatedAt: nowIso } }
          );
        }
      }

      return NextResponse.json({ ok: true, decision });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err) {
    console.error('Attendance status POST error:', err);
    return NextResponse.json({ error: 'Could not process attendance action.' }, { status: 500 });
  }
}
