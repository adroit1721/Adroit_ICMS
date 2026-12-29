import { Db } from 'mongodb';
import {
  AcademicClass,
  AcademicEvent,
  AttendanceMode,
  AttendanceProxyAssignment,
  AttendanceRecord,
  AttendanceStatus,
  ClassRoutineDay,
  DayAttendanceOwnerMode,
  InstituteRules,
  PeriodRollupRule,
  ShiftType,
  Teacher,
} from '@/lib/types';
import { COLLECTIONS } from '@/lib/server/mongodb';
import { isCollegeClassName } from '@/lib/academic-helpers';

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const DEFAULT_WORKING_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getTodayDateBD(): string {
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

export function isValidDateString(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getWeekdayFromDate(dateStr: string): string {
  if (!isValidDateString(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_NAMES[dt.getUTCDay()] || '';
}

export function shiftDateDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function enumerateDates(startDate: string, endDate: string, maxDays = 60): string[] {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) return [];
  if (startDate > endDate) return [];
  const out: string[] = [];
  let cur = startDate;
  for (let i = 0; i < maxDays; i++) {
    out.push(cur);
    if (cur === endDate) break;
    cur = shiftDateDays(cur, 1);
  }
  return out;
}

export function normalizeShift(raw?: string | null): ShiftType {
  const clean = String(raw || '').trim().toLowerCase();
  return clean === 'day' ? 'Day' : 'Morning';
}

export function normalizeGroupKey(raw?: string | null): string {
  const clean = String(raw || '').trim();
  return clean || 'General';
}

export function normalizeSectionKey(raw?: string | null): string {
  const clean = String(raw || '').trim();
  return clean || 'Common';
}

export function normalizePeriodKey(raw?: string | null): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean || clean.toUpperCase() === 'DAY') return 'DAY';
  return clean.slice(0, 32).toUpperCase();
}

export function getMonthEndDate(monthParam: string): string {
  const [y, m] = monthParam.split('-').map(Number);
  if (!y || !m) return `${monthParam}-31`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${monthParam}-${String(lastDay).padStart(2, '0')}`;
}

export function resolveClassAttendancePolicy(
  cls: AcademicClass | null | undefined,
  rules: Partial<InstituteRules> | null | undefined
): {
  attendanceMode: AttendanceMode;
  ownerMode: DayAttendanceOwnerMode;
  lockAfterSubmit: boolean;
  rollupRule: PeriodRollupRule;
  minAttendancePercent: number;
} {
  const attendanceMode: AttendanceMode =
    cls?.attendanceMode === 'period' || cls?.attendanceMode === 'day'
      ? cls.attendanceMode
      : rules?.defaultAttendanceMode === 'period'
      ? 'period'
      : 'day';

  const ownerMode: DayAttendanceOwnerMode =
    cls?.dayAttendanceOwnerMode === 'class_teacher' || cls?.dayAttendanceOwnerMode === 'first_period'
      ? cls.dayAttendanceOwnerMode
      : rules?.dayAttendanceOwnerMode === 'class_teacher'
      ? 'class_teacher'
      : 'first_period';

  const lockAfterSubmit =
    typeof cls?.lockAttendanceAfterSubmit === 'boolean'
      ? cls.lockAttendanceAfterSubmit
      : Boolean(rules?.lockAttendanceAfterSubmit);

  const rollupRule: PeriodRollupRule =
    rules?.periodToDayRollupRule === 'first_period' ||
    rules?.periodToDayRollupRule === 'any_present' ||
    rules?.periodToDayRollupRule === 'majority'
      ? rules.periodToDayRollupRule
      : 'majority';

  const minRaw = Number(rules?.minAttendancePercent);
  const minAttendancePercent = Number.isFinite(minRaw) && minRaw > 0 && minRaw <= 100 ? minRaw : 75;

  return {
    attendanceMode,
    ownerMode,
    lockAfterSubmit,
    rollupRule,
    minAttendancePercent,
  };
}

function eventTargetsClassWing(event: AcademicEvent, className: string): boolean {
  const wing = event.targetWing || 'All';
  if (wing === 'All') return true;
  const isCollege = isCollegeClassName(className);
  if (wing.toLowerCase().includes('college')) return isCollege;
  if (wing.toLowerCase().includes('school')) return !isCollege;
  return true;
}

function eventCoversDate(event: AcademicEvent, dateStr: string): boolean {
  if (event.startDate && isValidDateString(event.startDate)) {
    const end = event.endDate && isValidDateString(event.endDate) ? event.endDate : event.startDate;
    return dateStr >= event.startDate && dateStr <= end;
  }
  return false;
}

export function getHolidayStatusForDate(
  events: AcademicEvent[],
  rules: Partial<InstituteRules> | null | undefined,
  dateStr: string,
  className: string
): {
  isHoliday: boolean;
  isOffDay: boolean;
  weekday: string;
  eventTitle?: string;
  reason?: string;
} {
  const workingDays =
    rules?.workingDays && rules.workingDays.length > 0 ? rules.workingDays : DEFAULT_WORKING_DAYS;
  const weekday = getWeekdayFromDate(dateStr);
  const isOffDay = Boolean(weekday && !workingDays.some((w) => w.toLowerCase() === weekday.toLowerCase()));

  const holidayEvent = events.find(
    (ev) => ev.type === 'Holiday' && eventTargetsClassWing(ev, className) && eventCoversDate(ev, dateStr)
  );

  if (holidayEvent) {
    return {
      isHoliday: true,
      isOffDay,
      weekday,
      eventTitle: holidayEvent.title,
      reason: `Official Holiday: ${holidayEvent.title}`,
    };
  }

  if (isOffDay) {
    return {
      isHoliday: false,
      isOffDay: true,
      weekday,
      reason: `Weekly Off-Day (${weekday})`,
    };
  }

  return { isHoliday: false, isOffDay: false, weekday };
}

export interface ResolvedRoutinePeriod {
  periodKey: string;
  periodNumber: number;
  periodLabel: string;
  time: string;
  endTime?: string;
  subjectName: string;
  teacherName: string;
  room?: string;
}

export function makePeriodKeyFromLabel(label: string, index: number): string {
  const m = String(label || '').match(/(\d+)/);
  if (m) return `P${m[1]}`;
  return `P${index + 1}`;
}

export function getRoutinePeriodsForSlot(
  classRoutines: ClassRoutineDay[],
  dateStr: string,
  className: string,
  group: string,
  sectionName: string,
  shift: ShiftType
): ResolvedRoutinePeriod[] {
  const weekday = getWeekdayFromDate(dateStr).toLowerCase();
  if (!weekday) return [];

  const targetClass = className.trim().toLowerCase();
  const targetGroup = normalizeGroupKey(group).toLowerCase();
  const targetSection = normalizeSectionKey(sectionName).toLowerCase();

  // Score candidate routine docs so exact section/group match wins over 'All'/'Common'
  const candidates = classRoutines
    .filter((r) => {
      if (String(r.day || '').trim().toLowerCase() !== weekday) return false;
      if (String(r.className || '').trim().toLowerCase() !== targetClass) return false;
      if (normalizeShift(r.shift) !== shift) return false;
      const rSec = String(r.sectionName || '').trim().toLowerCase();
      if (rSec && rSec !== 'all' && rSec !== 'common' && targetSection !== 'all' && rSec !== targetSection) {
        return false;
      }
      const rGrp = String(r.group || '').trim().toLowerCase();
      if (rGrp && rGrp !== 'all' && rGrp !== 'general' && targetGroup !== 'all' && rGrp !== targetGroup) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aSecExact = String(a.sectionName || '').trim().toLowerCase() === targetSection ? 2 : 0;
      const bSecExact = String(b.sectionName || '').trim().toLowerCase() === targetSection ? 2 : 0;
      const aGrpExact = String(a.group || '').trim().toLowerCase() === targetGroup ? 1 : 0;
      const bGrpExact = String(b.group || '').trim().toLowerCase() === targetGroup ? 1 : 0;
      return bSecExact + bGrpExact - (aSecExact + aGrpExact);
    });

  const chosen = candidates[0];
  if (!chosen) return [];

  const result: ResolvedRoutinePeriod[] = [];
  let seq = 0;
  for (const p of chosen.periods || []) {
    if (p.isBreak) continue;
    seq += 1;
    const pKey = makePeriodKeyFromLabel(p.period, seq - 1);

    let subjectName = p.subjectName || '';
    let teacherName = p.teacherName || '';
    let room = p.room || '';

    // Check group split first for exact group
    if (p.groupSplits && targetGroup !== 'all') {
      const matchedSplitEntry = Object.entries(p.groupSplits).find(
        ([grpKey]) => grpKey.trim().toLowerCase() === targetGroup
      );
      if (matchedSplitEntry && matchedSplitEntry[1]) {
        subjectName = matchedSplitEntry[1].subjectName || subjectName;
        teacherName = matchedSplitEntry[1].teacherName || teacherName;
        room = matchedSplitEntry[1].room || room;
      }
    }

    // Check parallel sessions matching target group if main teacherName is blank
    if (!teacherName && p.parallelSessions && p.parallelSessions.length > 0) {
      const matchingParallel = p.parallelSessions.find((ps) =>
        (ps.targetGroups || []).some((tg) => {
          const norm = String(tg || '').trim().toLowerCase();
          return norm === 'general' || norm === 'all' || norm === targetGroup;
        })
      );
      if (matchingParallel) {
        subjectName = matchingParallel.subjectName || subjectName;
        teacherName = matchingParallel.teacherName || teacherName;
        room = matchingParallel.room || room;
      }
    }

    result.push({
      periodKey: pKey,
      periodNumber: seq,
      periodLabel: p.period || `Period ${seq}`,
      time: p.time || '',
      ...(p.endTime ? { endTime: p.endTime } : {}),
      subjectName,
      teacherName,
      ...(room ? { room } : {}),
    });
  }

  return result;
}

export function matchTeacherByNameUnique(
  teachers: Teacher[],
  teacherName: string
): { teacher: Teacher | null; isAmbiguous: boolean } {
  const norm = String(teacherName || '').trim().toLowerCase();
  if (!norm) return { teacher: null, isAmbiguous: false };
  const matches = teachers.filter((t) => String(t.name || '').trim().toLowerCase() === norm);
  if (matches.length === 1) return { teacher: matches[0], isAmbiguous: false };
  if (matches.length > 1) return { teacher: null, isAmbiguous: true };
  return { teacher: null, isAmbiguous: false };
}

export interface SheetOwnershipResolution {
  periodKey: string;
  periodMeta: ResolvedRoutinePeriod | null;
  attendanceMode: AttendanceMode;
  ownerMode: DayAttendanceOwnerMode;
  lockAfterSubmit: boolean;
  ownerTeacherId: string | null;
  ownerTeacherName: string | null;
  ownerSource: 'class_teacher' | 'first_period' | 'period_teacher' | 'unassigned' | 'ambiguous';
  proxy: AttendanceProxyAssignment | null;
  reason?: string;
}

export async function resolveSheetOwnership(
  db: Db,
  params: {
    date: string;
    classObj: AcademicClass | null;
    rules: Partial<InstituteRules> | null | undefined;
    className: string;
    group: string;
    sectionName: string;
    shift: ShiftType;
    periodKey: string;
    teachers: Teacher[];
    classRoutines: ClassRoutineDay[];
  }
): Promise<SheetOwnershipResolution> {
  const { date, classObj, rules, className, group, sectionName, shift, teachers, classRoutines } = params;
  const policy = resolveClassAttendancePolicy(classObj, rules);
  const normPeriodKey = policy.attendanceMode === 'period' ? normalizePeriodKey(params.periodKey) : 'DAY';

  const periods = getRoutinePeriodsForSlot(classRoutines, date, className, group, sectionName, shift);

  // Check active 1-day proxy assignment for this date & slot
  const proxyDoc = (await db
    .collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS)
    .findOne({
      kind: 'proxy',
      date,
      className,
      group,
      sectionName,
      shift,
      periodKey: normPeriodKey,
    })) as unknown as AttendanceProxyAssignment | null;

  // PERIOD-WISE MODE (ANY class/wing: KG, Primary, School, English Medium, College)
  if (policy.attendanceMode === 'period') {
    const periodMeta =
      periods.find((p) => p.periodKey === normPeriodKey) ||
      (normPeriodKey === 'DAY' ? periods[0] || null : null);

    if (!periodMeta) {
      return {
        periodKey: normPeriodKey,
        periodMeta: null,
        attendanceMode: 'period',
        ownerMode: policy.ownerMode,
        lockAfterSubmit: policy.lockAfterSubmit,
        ownerTeacherId: null,
        ownerTeacherName: null,
        ownerSource: 'unassigned',
        proxy: proxyDoc || null,
        reason: 'No scheduled period found for this slot today. Only Admin/Manager or an assigned proxy can record it.',
      };
    }

    const matched = matchTeacherByNameUnique(teachers, periodMeta.teacherName);
    if (matched.isAmbiguous) {
      return {
        periodKey: periodMeta.periodKey,
        periodMeta,
        attendanceMode: 'period',
        ownerMode: policy.ownerMode,
        lockAfterSubmit: policy.lockAfterSubmit,
        ownerTeacherId: null,
        ownerTeacherName: periodMeta.teacherName || null,
        ownerSource: 'ambiguous',
        proxy: proxyDoc || null,
        reason: `Multiple teachers share the name "${periodMeta.teacherName}". Ask Admin to assign a unique Class Teacher or Proxy.`,
      };
    }

    if (!matched.teacher) {
      return {
        periodKey: periodMeta.periodKey,
        periodMeta,
        attendanceMode: 'period',
        ownerMode: policy.ownerMode,
        lockAfterSubmit: policy.lockAfterSubmit,
        ownerTeacherId: null,
        ownerTeacherName: periodMeta.teacherName || null,
        ownerSource: 'unassigned',
        proxy: proxyDoc || null,
        reason: `No registered teacher matched for ${periodMeta.periodLabel}. Only Admin/Manager or a Proxy can take attendance.`,
      };
    }

    return {
      periodKey: periodMeta.periodKey,
      periodMeta,
      attendanceMode: 'period',
      ownerMode: policy.ownerMode,
      lockAfterSubmit: policy.lockAfterSubmit,
      ownerTeacherId: matched.teacher.id,
      ownerTeacherName: matched.teacher.name,
      ownerSource: 'period_teacher',
      proxy: proxyDoc || null,
    };
  }

  // DAY-WISE MODE: assigned Class Teacher OR 1st-Period Routine Teacher
  if (policy.ownerMode === 'class_teacher') {
    const mappings = classObj?.classTeacherMappings || [];
    const normGroup = normalizeGroupKey(group).toLowerCase();
    const normSec = normalizeSectionKey(sectionName).toLowerCase();

    const exactMapping =
      mappings.find(
        (m) =>
          normalizeShift(m.shift) === shift &&
          normalizeGroupKey(m.group).toLowerCase() === normGroup &&
          normalizeSectionKey(m.sectionName).toLowerCase() === normSec
      ) ||
      mappings.find(
        (m) =>
          normalizeShift(m.shift) === shift &&
          (normalizeGroupKey(m.group).toLowerCase() === 'all' ||
            normalizeGroupKey(m.group).toLowerCase() === 'general') &&
          normalizeSectionKey(m.sectionName).toLowerCase() === normSec
      );

    if (exactMapping && exactMapping.teacherId) {
      const t = teachers.find((x) => x.id === exactMapping.teacherId);
      return {
        periodKey: 'DAY',
        periodMeta: periods[0] || null,
        attendanceMode: 'day',
        ownerMode: 'class_teacher',
        lockAfterSubmit: policy.lockAfterSubmit,
        ownerTeacherId: exactMapping.teacherId,
        ownerTeacherName: t?.name || exactMapping.teacherName || 'Assigned Class Teacher',
        ownerSource: 'class_teacher',
        proxy: proxyDoc || null,
      };
    }

    return {
      periodKey: 'DAY',
      periodMeta: periods[0] || null,
      attendanceMode: 'day',
      ownerMode: 'class_teacher',
      lockAfterSubmit: policy.lockAfterSubmit,
      ownerTeacherId: null,
      ownerTeacherName: null,
      ownerSource: 'unassigned',
      proxy: proxyDoc || null,
      reason: 'No Class Teacher assigned to this section yet. Ask Admin/Manager to assign one or set a 1-day Proxy.',
    };
  }

  // DAY-WISE + 'first_period' RULE (Bangladesh default!)
  const firstPeriod = periods[0] || null;
  if (!firstPeriod || !firstPeriod.teacherName) {
    return {
      periodKey: 'DAY',
      periodMeta: firstPeriod,
      attendanceMode: 'day',
      ownerMode: 'first_period',
      lockAfterSubmit: policy.lockAfterSubmit,
      ownerTeacherId: null,
      ownerTeacherName: null,
      ownerSource: 'unassigned',
      proxy: proxyDoc || null,
      reason: 'No 1st-period teacher is scheduled for today in the Class Routine. Only Admin/Manager or a 1-day Proxy can take attendance.',
    };
  }

  const matched = matchTeacherByNameUnique(teachers, firstPeriod.teacherName);
  if (matched.isAmbiguous) {
    return {
      periodKey: 'DAY',
      periodMeta: firstPeriod,
      attendanceMode: 'day',
      ownerMode: 'first_period',
      lockAfterSubmit: policy.lockAfterSubmit,
      ownerTeacherId: null,
      ownerTeacherName: firstPeriod.teacherName,
      ownerSource: 'ambiguous',
      proxy: proxyDoc || null,
      reason: `Multiple teachers share the name "${firstPeriod.teacherName}". Ask Admin to assign an exact Class Teacher or Proxy.`,
    };
  }

  if (!matched.teacher) {
    return {
      periodKey: 'DAY',
      periodMeta: firstPeriod,
      attendanceMode: 'day',
      ownerMode: 'first_period',
      lockAfterSubmit: policy.lockAfterSubmit,
      ownerTeacherId: null,
      ownerTeacherName: firstPeriod.teacherName,
      ownerSource: 'unassigned',
      proxy: proxyDoc || null,
      reason: `1st-period teacher "${firstPeriod.teacherName}" does not match a registered teacher profile. Only Admin/Manager or a Proxy can take attendance.`,
    };
  }

  return {
    periodKey: 'DAY',
    periodMeta: firstPeriod,
    attendanceMode: 'day',
    ownerMode: 'first_period',
    lockAfterSubmit: policy.lockAfterSubmit,
    ownerTeacherId: matched.teacher.id,
    ownerTeacherName: matched.teacher.name,
    ownerSource: 'first_period',
    proxy: proxyDoc || null,
  };
}

export function evaluateTeacherWriteAccess(params: {
  teacher: Teacher;
  date: string;
  todayBD: string;
  ownership: SheetOwnershipResolution;
  existingRecord: AttendanceRecord | null;
  holidayInfo: { isHoliday: boolean; eventTitle?: string };
}): {
  canWrite: boolean;
  isProxy: boolean;
  lockType?: 'past_date' | 'holiday' | 'not_owner' | 'post_submit_locked';
  reason?: string;
} {
  const { teacher, date, todayBD, ownership, existingRecord, holidayInfo } = params;

  if (date !== todayBD) {
    return {
      canWrite: false,
      isProxy: false,
      lockType: 'past_date',
      reason: `Teachers can only edit today's attendance (${todayBD}). Only Admin or Institute Manager can modify past dates.`,
    };
  }

  if (holidayInfo.isHoliday) {
    return {
      canWrite: false,
      isProxy: false,
      lockType: 'holiday',
      reason: `Attendance is locked for official holiday: ${holidayInfo.eventTitle || 'Holiday'}. Only Admin can override for a special class.`,
    };
  }

  const isOwner = Boolean(ownership.ownerTeacherId && ownership.ownerTeacherId === teacher.id);
  const isProxy = Boolean(ownership.proxy && ownership.proxy.proxyTeacherId === teacher.id);

  if (!isOwner && !isProxy) {
    const ownerLabel =
      ownership.ownerSource === 'first_period'
        ? `1st-Period Teacher (${ownership.ownerTeacherName || 'Assigned'})`
        : ownership.ownerSource === 'period_teacher'
        ? `${ownership.periodMeta?.periodLabel || 'Period'} Teacher (${ownership.ownerTeacherName || 'Assigned'})`
        : ownership.ownerSource === 'class_teacher'
        ? `Class Teacher (${ownership.ownerTeacherName || 'Assigned'})`
        : null;

    return {
      canWrite: false,
      isProxy: false,
      lockType: 'not_owner',
      reason: ownerLabel
        ? `View only — Owned by ${ownerLabel}. Later-period or other teachers cannot mutate this sheet.`
        : ownership.reason || 'View only — You are not assigned to take this attendance sheet.',
    };
  }

  if (ownership.lockAfterSubmit && existingRecord && existingRecord.submittedAt) {
    return {
      canWrite: false,
      isProxy,
      lockType: 'post_submit_locked',
      reason: 'This sheet is locked after submission. Contact Admin or Institute Manager to amend it.',
    };
  }

  return { canWrite: true, isProxy };
}

export async function getDateNotifiedSmsStudentIds(db: Db, dateStr: string): Promise<Set<string>> {
  const docs = await db
    .collection<AttendanceRecord>(COLLECTIONS.ATTENDANCE_RECORDS)
    .find({ date: dateStr, smsNotifiedStudentIds: { $exists: true, $ne: [] } }, { projection: { smsNotifiedStudentIds: 1 } })
    .toArray();
  const notified = new Set<string>();
  for (const d of docs) {
    for (const id of d.smsNotifiedStudentIds || []) {
      if (id) notified.add(id);
    }
  }
  return notified;
}

export function rollupStudentDayStatus(
  items: Array<{ status: AttendanceStatus; periodNumber?: number; periodKey?: string }>,
  rule: PeriodRollupRule
): AttendanceStatus {
  if (items.length === 0) return 'P';
  if (items.length === 1) return items[0].status;

  // If any record is explicitly 'DAY', prefer it
  const dayRec = items.find((i) => !i.periodKey || i.periodKey === 'DAY');
  if (dayRec) return dayRec.status;

  // If all are LV, return LV
  if (items.every((i) => i.status === 'LV')) return 'LV';

  const sorted = [...items].sort((a, b) => (a.periodNumber ?? 99) - (b.periodNumber ?? 99));

  if (rule === 'first_period') {
    return sorted[0].status;
  }

  if (rule === 'any_present') {
    if (sorted.some((i) => i.status === 'P')) return 'P';
    if (sorted.some((i) => i.status === 'L')) return 'L';
    if (sorted.some((i) => i.status === 'LV')) return 'LV';
    return 'A';
  }

  // 'majority'
  let present = 0;
  let late = 0;
  let absent = 0;
  let leave = 0;
  for (const i of sorted) {
    if (i.status === 'P') present += 1;
    else if (i.status === 'L') late += 1;
    else if (i.status === 'LV') leave += 1;
    else absent += 1;
  }
  const attended = present + late;
  if (attended >= Math.ceil((sorted.length - leave) / 2) && attended > 0) {
    return present >= late ? 'P' : 'L';
  }
  if (leave > absent && attended === 0) return 'LV';
  return 'A';
}

export function computeConsecutiveAbsentStreak(
  dayStatusesDesc: Array<{ date: string; status: AttendanceStatus }>
): number {
  let streak = 0;
  for (const item of dayStatusesDesc) {
    if (item.status === 'A') {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export async function loadTeacherAssignedClassNames(
  db: Db,
  teacher: Teacher
): Promise<Set<string>> {
  const assigned = new Set<string>();
  const nameNorm = String(teacher.name || '').trim().toLowerCase();

  for (const a of teacher.assignedClasses || []) {
    if (a.className) assigned.add(a.className.trim().toLowerCase());
  }

  const classes = await db.collection<AcademicClass>(COLLECTIONS.ACADEMIC_CLASSES).find({}).toArray();
  for (const cls of classes) {
    if ((cls.classTeacherMappings || []).some((m) => m.teacherId === teacher.id)) {
      assigned.add(cls.name.trim().toLowerCase());
    }
  }

  const routines = await db.collection<ClassRoutineDay>(COLLECTIONS.CLASS_ROUTINES).find({}).toArray();
  for (const r of routines) {
    const hit = (r.periods || []).some((p) => {
      if (nameNorm && String(p.teacherName || '').trim().toLowerCase() === nameNorm) return true;
      if (
        p.groupSplits &&
        Object.values(p.groupSplits).some(
          (gs) => nameNorm && String(gs?.teacherName || '').trim().toLowerCase() === nameNorm
        )
      ) {
        return true;
      }
      if (
        p.parallelSessions &&
        p.parallelSessions.some(
          (ps) => nameNorm && String(ps?.teacherName || '').trim().toLowerCase() === nameNorm
        )
      ) {
        return true;
      }
      return false;
    });
    if (hit && r.className) assigned.add(r.className.trim().toLowerCase());
  }

  const proxies = (await db
    .collection(COLLECTIONS.ATTENDANCE_EXCEPTIONS)
    .find({ kind: 'proxy', proxyTeacherId: teacher.id })
    .toArray()) as unknown as AttendanceProxyAssignment[];
  for (const pr of proxies) {
    if (pr.className) assigned.add(pr.className.trim().toLowerCase());
  }

  return assigned;
}
