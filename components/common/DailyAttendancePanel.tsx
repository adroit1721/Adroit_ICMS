'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Flag,
  Loader2,
  Lock,
  MessageSquare,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Users,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { AttendanceStatus, ShiftType, Teacher } from '@/lib/types';
import {
  deduplicateClassesByName,
  getClassSelectableGroups,
  getEffectiveSectionsForClassGroup,
} from '@/lib/academic-helpers';
import AttendanceAlertsView from './AttendanceAlertsView';
import LeaveRequestsPanel from './LeaveRequestsPanel';
import AttendancePolicyPanel from './AttendancePolicyPanel';
import StaffAttendancePanel from '@/components/attendance/StaffAttendancePanel';

interface DailyAttendancePanelProps {
  mode: 'admin' | 'teacher';
  teacher?: Teacher;
}

interface SheetStudent {
  id: string;
  rollNumber: string;
  fullName: string;
  banglaName?: string;
  group: string;
  sectionName: string;
  shift: ShiftType;
  hasPhone: boolean;
}

interface PeriodMetaItem {
  periodKey: string;
  periodNumber: number;
  periodLabel: string;
  time: string;
  endTime?: string;
  subjectName: string;
  teacherName: string;
  ownerTeacherName: string | null;
  proxyTeacherName: string | null;
  isSaved: boolean;
  canWrite: boolean;
}

interface PendingLateFlagItem {
  id: string;
  studentId: string;
  studentName: string;
  rollNumber?: string;
  flaggedByTeacherName: string;
  periodLabel?: string;
  note?: string;
}

interface MonthlyRow {
  studentId: string;
  rollNumber: string;
  fullName: string;
  present: number;
  absent: number;
  late: number;
  leave: number;
  totalRecorded: number;
  percentage: number;
  belowThreshold?: boolean;
  byDate: Record<string, AttendanceStatus>;
}

const DEFAULT_WORKING_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function getTodayBD(): string {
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

function getWeekdayFromDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return WEEKDAY_NAMES[dt.getUTCDay()] || '';
}

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: string; activeCls: string }
> = {
  P: {
    label: 'Present',
    short: 'P',
    activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  },
  A: {
    label: 'Absent',
    short: 'A',
    activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs',
  },
  L: {
    label: 'Late',
    short: 'L',
    activeCls: 'bg-amber-500 text-white border-amber-500 shadow-xs',
  },
  LV: {
    label: 'Leave',
    short: 'LV',
    activeCls: 'bg-sky-600 text-white border-sky-600 shadow-xs',
  },
};

type AttendanceSubTab = 'take' | 'monthly' | 'staff' | 'alerts' | 'leaves' | 'policy';

export default function DailyAttendancePanel({ mode, teacher }: DailyAttendancePanelProps) {
  const { state } = useERPStore();
  const { academicClasses, classRoutines, exams, instituteRules, cmsConfig } = state;

  const todayBD = useMemo(() => getTodayBD(), []);
  const workingDays = useMemo(
    () =>
      instituteRules?.workingDays && instituteRules.workingDays.length > 0
        ? instituteRules.workingDays
        : DEFAULT_WORKING_DAYS,
    [instituteRules?.workingDays]
  );

  // Compute available classes (teachers only see their assigned classes)
  const availableClasses = useMemo(() => {
    const all = deduplicateClassesByName(academicClasses || []);
    if (mode !== 'teacher' || !teacher) return all;

    const assignedSet = new Set<string>();
    const teacherNameNorm = String(teacher.name || '').trim().toLowerCase();

    for (const a of teacher.assignedClasses || []) {
      if (a.className) assignedSet.add(a.className.trim().toLowerCase());
    }
    for (const cls of all) {
      if ((cls.classTeacherMappings || []).some((m) => m.teacherId === teacher.id)) {
        assignedSet.add(cls.name.trim().toLowerCase());
      }
    }
    for (const r of classRoutines || []) {
      const hit = (r.periods || []).some((p) => {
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
      if (hit && r.className) assignedSet.add(r.className.trim().toLowerCase());
    }
    for (const exam of exams || []) {
      for (const ea of exam.examinerAssignments || []) {
        if (ea.teacherId === teacher.id && ea.className) {
          assignedSet.add(ea.className.trim().toLowerCase());
        }
      }
    }

    return all.filter((c) => assignedSet.has(c.name.trim().toLowerCase()));
  }, [academicClasses, classRoutines, exams, mode, teacher]);

  const [subTab, setSubTab] = useState<AttendanceSubTab>('take');
  const [date, setDate] = useState<string>(todayBD);
  const [month, setMonth] = useState<string>(todayBD.slice(0, 7));
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [selectedGroup, setSelectedGroup] = useState<string>('General');
  const [selectedSection, setSelectedSection] = useState<string>('Common');
  const [selectedShift, setSelectedShift] = useState<ShiftType>('Morning');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Take Attendance State
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sheetStudents, setSheetStudents] = useState<SheetStudent[]>([]);
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [remarkMap, setRemarkMap] = useState<Record<string, string>>({});
  const [leaveIdMap, setLeaveIdMap] = useState<Record<string, string>>({});
  const [isSavedSheet, setIsSavedSheet] = useState(false);
  const [lastSavedMeta, setLastSavedMeta] = useState<{
    takenByName: string;
    updatedAt: string;
    smsStatus?: string;
    isProxySubmission?: boolean;
  } | null>(null);

  // Policy, Ownership, Holiday, Period & SMS Guard State
  const [sheetAttendanceMode, setSheetAttendanceMode] = useState<'day' | 'period'>('day');
  const [sheetPeriods, setSheetPeriods] = useState<PeriodMetaItem[]>([]);
  const [activePeriodKey, setActivePeriodKey] = useState<string>('DAY');
  const [holidayInfo, setHolidayInfo] = useState<{
    isHoliday: boolean;
    isOffDay: boolean;
    eventTitle?: string;
  }>({ isHoliday: false, isOffDay: false });
  const [holidayOverride, setHolidayOverride] = useState(false);
  const [writeAccess, setWriteAccess] = useState<{
    canWrite: boolean;
    isProxy?: boolean;
    lockType?: string;
    reason?: string;
  }>({ canWrite: true });
  const [ownershipInfo, setOwnershipInfo] = useState<{
    ownerTeacherName: string | null;
    ownerSource: string;
    proxyTeacherName?: string | null;
  }>({ ownerTeacherName: null, ownerSource: 'first_period' });
  const [alreadyNotifiedIds, setAlreadyNotifiedIds] = useState<Set<string>>(new Set());
  const [approvedLeaveMap, setApprovedLeaveMap] = useState<
    Record<string, { leaveRequestId: string; reason: string }>
  >({});
  const [pendingLateFlags, setPendingLateFlags] = useState<PendingLateFlagItem[]>([]);
  const [isStrictAdmin, setIsStrictAdmin] = useState(false);
  const [sendAbsentSms, setSendAbsentSms] = useState(false);
  const [forceResendSms, setForceResendSms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [flaggingId, setFlaggingId] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Monthly Summary State
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [monthlyError, setMonthlyError] = useState<string | null>(null);
  const [monthlyRows, setMonthlyRows] = useState<MonthlyRow[]>([]);
  const [monthlyDates, setMonthlyDates] = useState<string[]>([]);
  const [classAveragePct, setClassAveragePct] = useState<number>(0);
  const [monthlyViewMode, setMonthlyViewMode] = useState<'summary' | 'hazira'>('summary');

  const monthCalendarDays = useMemo(() => {
    const parts = month.split('-').map(Number);
    if (parts.length !== 2 || !parts[0] || !parts[1]) return [];
    const totalDays = new Date(Date.UTC(parts[0], parts[1], 0)).getUTCDate();
    return Array.from({ length: totalDays }, (_, idx) => {
      const dayNum = idx + 1;
      const dateStr = `${month}-${String(dayNum).padStart(2, '0')}`;
      const weekday = getWeekdayFromDate(dateStr);
      const isOff = Boolean(weekday && !workingDays.includes(weekday));
      return { dayNum, dateStr, weekdayShort: weekday.slice(0, 1), isOff };
    });
  }, [month, workingDays]);

  // Default class selection
  useEffect(() => {
    if (!selectedClassName && availableClasses.length > 0) {
      setSelectedClassName(availableClasses[0].name);
    } else if (
      selectedClassName &&
      availableClasses.length > 0 &&
      !availableClasses.some((c) => c.name === selectedClassName)
    ) {
      setSelectedClassName(availableClasses[0].name);
    }
  }, [availableClasses, selectedClassName]);

  const activeClassObj = useMemo(
    () => availableClasses.find((c) => c.name === selectedClassName) || null,
    [availableClasses, selectedClassName]
  );

  const groupOptions = useMemo(() => {
    if (!activeClassObj) return ['General'];
    const list = getClassSelectableGroups(activeClassObj);
    return list.length > 0 ? list : ['General'];
  }, [activeClassObj]);

  useEffect(() => {
    if (!groupOptions.includes(selectedGroup as never)) {
      setSelectedGroup(groupOptions[0] || 'General');
    }
  }, [groupOptions, selectedGroup]);

  const sectionOptions = useMemo(() => {
    if (!activeClassObj) return ['Common'];
    const list = getEffectiveSectionsForClassGroup(
      activeClassObj,
      selectedGroup as 'Science' | 'Humanities' | 'Business Studies' | 'General'
    );
    return list.length > 0 ? list : ['Common'];
  }, [activeClassObj, selectedGroup]);

  useEffect(() => {
    if (!sectionOptions.includes(selectedSection)) {
      setSelectedSection(sectionOptions[0] || 'Common');
    }
  }, [sectionOptions, selectedSection]);

  // Teachers are strictly locked to today
  const effectiveDate = mode === 'teacher' ? todayBD : date;
  const weekdayName = useMemo(() => getWeekdayFromDate(effectiveDate), [effectiveDate]);
  const isOffDay = Boolean(weekdayName && !workingDays.includes(weekdayName));

  const fetchSheet = useCallback(
    async (overridePeriodKey?: string) => {
      if (!selectedClassName) return;
      setSheetLoading(true);
      setSheetError(null);
      setSaveNotice(null);
      try {
        const qs = new URLSearchParams({
          mode: 'sheet',
          date: effectiveDate,
          className: selectedClassName,
          group: selectedGroup,
          sectionName: selectedSection,
          shift: selectedShift,
        });
        const pk = overridePeriodKey ?? selectedPeriodKey;
        if (pk && pk !== 'DAY') qs.set('periodKey', pk);

        const res = await fetch(`/api/attendance?${qs.toString()}`, {
          cache: 'no-store',
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) {
          setSheetError(data.error || 'Could not load attendance sheet.');
          setSheetStudents([]);
          return;
        }

        const studentsList: SheetStudent[] = Array.isArray(data.students) ? data.students : [];
        setSheetStudents(studentsList);
        setIsSavedSheet(Boolean(data.isSaved));
        setSheetAttendanceMode(data.policy?.attendanceMode === 'period' ? 'period' : 'day');
        setSheetPeriods(Array.isArray(data.periods) ? data.periods : []);
        setActivePeriodKey(data.periodKey || 'DAY');
        setHolidayInfo(data.holidayInfo || { isHoliday: false, isOffDay: false });
        setHolidayOverride(Boolean(data.record?.isHolidayOverride));
        setWriteAccess(data.writeAccess || { canWrite: true });
        setOwnershipInfo({
          ownerTeacherName: data.ownership?.ownerTeacherName || null,
          ownerSource: data.ownership?.ownerSource || 'first_period',
          proxyTeacherName: data.ownership?.proxy?.proxyTeacherName || null,
        });
        setAlreadyNotifiedIds(new Set(Array.isArray(data.alreadySmsNotifiedIds) ? data.alreadySmsNotifiedIds : []));
        setApprovedLeaveMap(data.approvedLeaveMap || {});
        setPendingLateFlags(Array.isArray(data.pendingLateFlags) ? data.pendingLateFlags : []);
        setIsStrictAdmin(Boolean(data.isAdmin));

        const nextStatus: Record<string, AttendanceStatus> = {};
        const nextRemarks: Record<string, string> = {};
        const nextLeaveIds: Record<string, string> = {};
        const savedEntries: Array<{
          studentId: string;
          status: AttendanceStatus;
          remark?: string;
          leaveRequestId?: string;
        }> = data.record?.entries || [];
        const savedMap = new Map(savedEntries.map((e) => [e.studentId, e]));
        const approvedMap = (data.approvedLeaveMap || {}) as Record<
          string,
          { leaveRequestId: string; reason: string }
        >;

        for (const s of studentsList) {
          const prev = savedMap.get(s.id);
          const approvedLv = approvedMap[s.id];
          if (prev) {
            nextStatus[s.id] = prev.status;
            nextRemarks[s.id] = prev.remark || '';
            if (prev.leaveRequestId) nextLeaveIds[s.id] = prev.leaveRequestId;
          } else if (approvedLv) {
            nextStatus[s.id] = 'LV';
            nextRemarks[s.id] = `Approved Leave: ${approvedLv.reason.slice(0, 50)}`;
            nextLeaveIds[s.id] = approvedLv.leaveRequestId;
          } else {
            nextStatus[s.id] = 'P';
            nextRemarks[s.id] = '';
          }
        }
        setStatusMap(nextStatus);
        setRemarkMap(nextRemarks);
        setLeaveIdMap(nextLeaveIds);

        if (data.record) {
          setLastSavedMeta({
            takenByName: data.record.takenByName || 'Staff',
            updatedAt: data.record.updatedAt || '',
            smsStatus: data.record.smsStatus,
            isProxySubmission: Boolean(data.record.isProxySubmission),
          });
        } else {
          setLastSavedMeta(null);
        }
        setForceResendSms(false);
      } catch {
        setSheetError('Network error while loading attendance sheet.');
      } finally {
        setSheetLoading(false);
      }
    },
    [selectedClassName, effectiveDate, selectedGroup, selectedSection, selectedShift, selectedPeriodKey]
  );

  const fetchMonthly = useCallback(async () => {
    if (!selectedClassName) return;
    setMonthlyLoading(true);
    setMonthlyError(null);
    try {
      const qs = new URLSearchParams({
        mode: 'monthly',
        month,
        className: selectedClassName,
        group: selectedGroup,
        sectionName: selectedSection,
        shift: selectedShift,
      });
      const res = await fetch(`/api/attendance?${qs.toString()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setMonthlyError(data.error || 'Could not load monthly report.');
        setMonthlyRows([]);
        return;
      }
      setMonthlyRows(Array.isArray(data.rows) ? data.rows : []);
      setMonthlyDates(Array.isArray(data.dates) ? data.dates : []);
      setClassAveragePct(Number(data.classAveragePercentage || 0));
    } catch {
      setMonthlyError('Network error while loading monthly summary.');
    } finally {
      setMonthlyLoading(false);
    }
  }, [selectedClassName, month, selectedGroup, selectedSection, selectedShift]);

  useEffect(() => {
    if (!selectedClassName) return;
    if (subTab === 'take') {
      fetchSheet();
    } else if (subTab === 'monthly') {
      fetchMonthly();
    }
  }, [subTab, selectedClassName, fetchSheet, fetchMonthly]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    let newlyAbsent = 0;
    let alreadyNotifiedAbsent = 0;

    for (const s of sheetStudents) {
      const st = statusMap[s.id] || 'P';
      if (st === 'P') present += 1;
      else if (st === 'A') {
        absent += 1;
        if (alreadyNotifiedIds.has(s.id)) alreadyNotifiedAbsent += 1;
        else newlyAbsent += 1;
      } else if (st === 'L') late += 1;
      else if (st === 'LV') leave += 1;
    }
    const total = sheetStudents.length;
    const pct = total > 0 ? Number((((present + late) / total) * 100).toFixed(1)) : 0;
    return { present, absent, late, leave, total, pct, newlyAbsent, alreadyNotifiedAbsent };
  }, [sheetStudents, statusMap, alreadyNotifiedIds]);

  const visibleStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sheetStudents;
    return sheetStudents.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        (s.banglaName || '').toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q)
    );
  }, [sheetStudents, searchQuery]);

  const canEditRows =
    writeAccess.canWrite && (!holidayInfo.isHoliday || (mode === 'admin' && holidayOverride));

  const handleMarkAll = (status: AttendanceStatus) => {
    if (!canEditRows) return;
    const next: Record<string, AttendanceStatus> = {};
    for (const s of sheetStudents) {
      next[s.id] = approvedLeaveMap[s.id] && status === 'P' ? 'LV' : status;
    }
    setStatusMap(next);
  };

  const handleSave = async () => {
    if (sheetStudents.length === 0 || !canEditRows) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      const entries = sheetStudents.map((s) => ({
        studentId: s.id,
        status: statusMap[s.id] || 'P',
        remark: (remarkMap[s.id] || '').trim(),
        ...(leaveIdMap[s.id] ? { leaveRequestId: leaveIdMap[s.id] } : {}),
      }));

      const res = await fetch('/api/attendance', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'erp-client',
        },
        body: JSON.stringify({
          date: effectiveDate,
          className: selectedClassName,
          group: selectedGroup,
          sectionName: selectedSection,
          shift: selectedShift,
          periodKey: sheetAttendanceMode === 'period' ? activePeriodKey : 'DAY',
          entries,
          sendAbsentSms,
          forceResendSms: isStrictAdmin && forceResendSms,
          holidayOverride: mode === 'admin' && holidayOverride,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveNotice({ type: 'error', text: data.error || 'Could not save attendance.' });
        return;
      }

      setIsSavedSheet(true);
      if (Array.isArray(data.record?.smsNotifiedStudentIds)) {
        setAlreadyNotifiedIds((prev) => {
          const merged = new Set(prev);
          for (const id of data.record.smsNotifiedStudentIds) merged.add(id);
          return merged;
        });
      }
      setLastSavedMeta({
        takenByName: data.record?.takenByName || 'Staff',
        updatedAt: data.record?.updatedAt || new Date().toISOString(),
        smsStatus: data.record?.smsStatus,
        isProxySubmission: Boolean(data.record?.isProxySubmission),
      });

      const smsInfo = data.sms;
      if (smsInfo?.attempted) {
        setSaveNotice({
          type: smsInfo.status === 'Delivered' ? 'success' : 'warning',
          text: `Attendance saved. ${smsInfo.message || `SMS status: ${smsInfo.status}`}`,
        });
      } else if (smsInfo?.skippedDuplicateCount > 0) {
        setSaveNotice({
          type: 'success',
          text: `Attendance saved. ${smsInfo.message}`,
        });
      } else {
        setSaveNotice({
          type: 'success',
          text: `Attendance saved for ${selectedClassName} (${selectedSection}${
            sheetAttendanceMode === 'period' ? ` · ${activePeriodKey}` : ''
          }) — ${counts.present} Present, ${counts.absent} Absent.`,
        });
      }
      setSendAbsentSms(false);
      setForceResendSms(false);
      if (sheetAttendanceMode === 'period') {
        setSheetPeriods((prev) =>
          prev.map((p) => (p.periodKey === activePeriodKey ? { ...p, isSaved: true } : p))
        );
      }
    } catch {
      setSaveNotice({ type: 'error', text: 'Network error while saving attendance.' });
    } finally {
      setSaving(false);
    }
  };

  const handleFlagLateArrival = async (student: SheetStudent) => {
    setFlaggingId(student.id);
    setSaveNotice(null);
    try {
      const res = await fetch('/api/attendance/status', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({
          action: 'flag_late',
          date: effectiveDate,
          className: selectedClassName,
          group: selectedGroup,
          sectionName: selectedSection,
          shift: selectedShift,
          studentId: student.id,
          periodLabel: 'Later Period',
          note: 'Arrived late after morning roll call',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveNotice({ type: 'error', text: data.error || 'Could not flag late arrival.' });
        return;
      }
      setSaveNotice({
        type: 'success',
        text: `Late arrival note sent for ${student.fullName}. Class Teacher / Admin will confirm.`,
      });
      setPendingLateFlags((prev) => [
        {
          id: data.flag?.id || String(Date.now()),
          studentId: student.id,
          studentName: student.fullName,
          rollNumber: student.rollNumber,
          flaggedByTeacherName: teacher?.name || 'Teacher',
          periodLabel: 'Later Period',
        },
        ...prev,
      ]);
    } catch {
      setSaveNotice({ type: 'error', text: 'Network error while flagging late arrival.' });
    } finally {
      setFlaggingId(null);
    }
  };

  const handleResolveLateFlag = async (
    flagId: string,
    studentId: string,
    decision: 'accept' | 'dismiss'
  ) => {
    try {
      const res = await fetch('/api/attendance/status', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({ action: 'resolve_late', flagId, decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveNotice({ type: 'error', text: data.error || 'Could not resolve late note.' });
        return;
      }
      setPendingLateFlags((prev) => prev.filter((f) => f.id !== flagId));
      if (decision === 'accept') {
        setStatusMap((prev) => ({ ...prev, [studentId]: 'L' }));
        setSaveNotice({ type: 'success', text: 'Student marked Late (L).' });
      }
    } catch {
      setSaveNotice({ type: 'error', text: 'Network error.' });
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Roll',
      'Student Name',
      'Present',
      'Absent',
      'Late',
      'Leave',
      'Recorded Days',
      'Attendance %',
      ...monthlyDates,
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const r of monthlyRows) {
      const cells = [
        r.rollNumber,
        r.fullName,
        r.present,
        r.absent,
        r.late,
        r.leave,
        r.totalRecorded,
        `${r.percentage}%`,
        ...monthlyDates.map((d) => r.byDate[d] || '-'),
      ];
      lines.push(cells.map(csvCell).join(','));
    }
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${selectedClassName.replace(/\s+/g, '-')}-${selectedSection}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'teacher' && availableClasses.length === 0) {
    return (
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 p-10 text-center space-y-2 shadow-xs">
        <CalendarCheck className="w-9 h-9 text-on-surface-variant/60 mx-auto" />
        <h2 className="text-base font-bold text-on-surface">No Assigned Classes Found</h2>
        <p className="text-xs text-on-surface-variant max-w-md mx-auto">
          Ask the Admin or Institute Manager to assign you to a class routine, Class Teacher slot,
          or 1-day proxy before taking attendance.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Sub-tabs */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 no-print">
        <div>
          <span className="text-[11px] uppercase tracking-wider font-bold text-primary-container">
            {mode === 'teacher' ? 'Roll Call & Leaves' : 'Attendance Management'}
          </span>
          <h1 className="font-headline-lg text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Attendance
          </h1>
          <p className="text-xs text-on-surface-variant mt-1">
            {mode === 'teacher'
              ? `Today (${todayBD}) roll call with 1st-period / period-owner lock protection.`
              : 'Universal day-wise & period-wise roll call, leave workflow, alerts, and policy control.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-container-low border border-outline-variant/30 overflow-x-auto max-w-full">
          {(
            [
              { id: 'take', label: 'Roll Call', icon: CalendarCheck },
              { id: 'monthly', label: 'Monthly', icon: BarChart3 },
              ...(mode === 'admin' ? [{ id: 'staff', label: 'Teachers & Staff', icon: Users }] : []),
              { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
              { id: 'leaves', label: 'Leaves', icon: ClipboardList },
              ...(mode === 'admin' ? [{ id: 'policy', label: 'Policy', icon: Settings2 }] : []),
            ] as Array<{ id: AttendanceSubTab; label: string; icon: typeof CalendarCheck }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-primary-container text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ALERTS TAB */}
      {subTab === 'alerts' && (
        <AttendanceAlertsView mode={mode} classNameFilter={mode === 'teacher' ? undefined : undefined} />
      )}

      {/* LEAVES TAB */}
      {subTab === 'leaves' && <LeaveRequestsPanel mode={mode} />}

      {/* TEACHERS & STAFF TAB (Admin only) */}
      {subTab === 'staff' && mode === 'admin' && <StaffAttendancePanel />}

      {/* POLICY TAB (Admin only) */}
      {subTab === 'policy' && mode === 'admin' && <AttendancePolicyPanel />}

      {/* TAKE / MONTHLY Filter Bar */}
      {(subTab === 'take' || subTab === 'monthly') && (
        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 no-print space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
            {subTab === 'take' ? (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Date {mode === 'teacher' && '(Today)'}
                </label>
                <input
                  type="date"
                  value={effectiveDate}
                  max={todayBD}
                  disabled={mode === 'teacher'}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold tabular-nums disabled:opacity-70"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Month
                </label>
                <input
                  type="month"
                  value={month}
                  max={todayBD.slice(0, 7)}
                  onChange={(e) => setMonth(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Class
              </label>
              <select
                value={selectedClassName}
                onChange={(e) => {
                  setSelectedClassName(e.target.value);
                  setSelectedPeriodKey('');
                }}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
              >
                {availableClasses.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Group
              </label>
              <select
                value={selectedGroup}
                onChange={(e) => {
                  setSelectedGroup(e.target.value);
                  setSelectedPeriodKey('');
                }}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
              >
                {groupOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Section
              </label>
              <select
                value={selectedSection}
                onChange={(e) => {
                  setSelectedSection(e.target.value);
                  setSelectedPeriodKey('');
                }}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
              >
                {sectionOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Shift
              </label>
              <select
                value={selectedShift}
                onChange={(e) => {
                  setSelectedShift(e.target.value as ShiftType);
                  setSelectedPeriodKey('');
                }}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
              >
                <option value="Morning">Morning</option>
                <option value="Day">Day</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => (subTab === 'take' ? fetchSheet() : fetchMonthly())}
              disabled={sheetLoading || monthlyLoading}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-bold text-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${sheetLoading || monthlyLoading ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>

          {/* Horizontal Period Strip for Period-Wise Classes (ANY wing: KG / English Medium / School / College) */}
          {subTab === 'take' && sheetAttendanceMode === 'period' && sheetPeriods.length > 0 && (
            <div className="pt-2 border-t border-outline-variant/15 flex items-center gap-2 overflow-x-auto">
              <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant shrink-0">
                Period:
              </span>
              {sheetPeriods.map((p) => {
                const isSelected = activePeriodKey === p.periodKey;
                return (
                  <button
                    key={p.periodKey}
                    type="button"
                    onClick={() => {
                      setSelectedPeriodKey(p.periodKey);
                      fetchSheet(p.periodKey);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-left shrink-0 inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-primary-container text-on-primary border-primary-container'
                        : p.isSaved
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-white text-on-surface border-outline-variant/30 hover:bg-surface-container-low'
                    }`}
                  >
                    {!p.canWrite && mode === 'teacher' && <Lock className="w-3 h-3 shrink-0" />}
                    {p.isSaved && p.canWrite && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                    <span className="tabular-nums">{p.periodLabel}</span>
                    {p.subjectName && (
                      <span className="font-normal opacity-80 hidden sm:inline">
                        · {p.subjectName}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAKE ATTENDANCE TAB */}
      {subTab === 'take' && (
        <div className="space-y-4">
          {/* Holiday Auto-Lock Banner */}
          {holidayInfo.isHoliday && (
            <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CalendarOff className="w-4 h-4 shrink-0" />
                <span>
                  Official Holiday: <strong>{holidayInfo.eventTitle}</strong>.{' '}
                  {mode === 'teacher'
                    ? 'Teacher submissions are locked on holidays.'
                    : 'Enable override below only if recording a special extra class.'}
                </span>
              </div>
              {mode === 'admin' && (
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={holidayOverride}
                    onChange={(e) => setHolidayOverride(e.target.checked)}
                    className="w-4 h-4 rounded accent-sky-700"
                  />
                  <span>Special Class Override</span>
                </label>
              )}
            </div>
          )}

          {!holidayInfo.isHoliday && isOffDay && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {weekdayName} is a weekly off-day in Institute Rules (Working days:{' '}
                {workingDays.join(', ')}).
              </span>
            </div>
          )}

          {/* Cross-Period / Ownership Read-Only Lock Banner */}
          {!writeAccess.canWrite && !holidayInfo.isHoliday && (
            <div className="p-3.5 rounded-2xl bg-slate-100 border border-slate-300 text-slate-900 text-xs font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-slate-600" />
              <span>{writeAccess.reason || 'View only — You cannot edit this attendance sheet.'}</span>
            </div>
          )}

          {/* Pending Late Arrival Flags (for Class Teacher / 1st-Period Owner / Admin) */}
          {canEditRows && pendingLateFlags.length > 0 && sheetAttendanceMode === 'day' && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
              <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5" />
                <span>Late Arrival Notes from Later-Period Teachers ({pendingLateFlags.length})</span>
              </p>
              <div className="space-y-1.5">
                {pendingLateFlags.map((fl) => (
                  <div
                    key={fl.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{fl.studentName}</strong> (Roll {fl.rollNumber || '—'}) flagged by{' '}
                      {fl.flaggedByTeacherName}
                      {fl.periodLabel ? ` · ${fl.periodLabel}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleResolveLateFlag(fl.id, fl.studentId, 'accept')}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold cursor-pointer"
                      >
                        Mark Late
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveLateFlag(fl.id, fl.studentId, 'dismiss')}
                        className="px-2.5 py-1 rounded-lg border border-outline-variant/30 bg-white font-semibold cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {saveNotice && (
            <div
              className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                saveNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : saveNotice.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {saveNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{saveNotice.text}</span>
            </div>
          )}

          {sheetError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sheetError}</span>
            </div>
          )}

          {/* Summary Stat Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-3.5">
              <div className="text-[10px] font-bold uppercase text-on-surface-variant flex items-center gap-1">
                <Users className="w-3 h-3" /> Total
              </div>
              <div className="text-xl font-bold text-on-surface mt-1 tabular-nums">
                {counts.total}
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Present (P)</div>
              <div className="text-xl font-bold text-emerald-800 mt-1 tabular-nums">
                {counts.present}
              </div>
            </div>
            <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase text-rose-700">Absent (A)</div>
              <div className="text-xl font-bold text-rose-800 mt-1 tabular-nums">
                {counts.absent}
              </div>
            </div>
            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase text-amber-800">Late (L)</div>
              <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">
                {counts.late}
              </div>
            </div>
            <div className="rounded-2xl bg-sky-50/70 border border-sky-200/70 p-3.5 col-span-2 sm:col-span-1">
              <div className="text-[10px] font-bold uppercase text-sky-700">Leave (LV) / Rate</div>
              <div className="text-xl font-bold text-sky-800 mt-1 tabular-nums">
                {counts.leave}{' '}
                <span className="text-xs font-semibold text-sky-700">({counts.pct}%)</span>
              </div>
            </div>
          </div>

          {/* Roll Call Card */}
          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
            <div className="p-4 border-b border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search roll or student name..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {ownershipInfo.ownerTeacherName && (
                  <span className="text-on-surface-variant font-medium">
                    Owner: <strong className="text-on-surface">{ownershipInfo.proxyTeacherName || ownershipInfo.ownerTeacherName}</strong>
                    {ownershipInfo.proxyTeacherName ? ' (Proxy)' : ''}
                  </span>
                )}
                {isSavedSheet && lastSavedMeta && (
                  <span className="font-semibold text-emerald-700">
                    · Saved by {lastSavedMeta.takenByName}
                  </span>
                )}
                {canEditRows && (
                  <button
                    type="button"
                    onClick={() => handleMarkAll('P')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold cursor-pointer"
                  >
                    Mark All Present
                  </button>
                )}
              </div>
            </div>

            {sheetLoading ? (
              <div className="p-12 flex items-center justify-center gap-2 text-xs font-semibold text-on-surface-variant">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading student roster...</span>
              </div>
            ) : sheetStudents.length === 0 ? (
              <div className="p-12 text-center space-y-1">
                <p className="text-sm font-bold text-on-surface">No active students found</p>
                <p className="text-xs text-on-surface-variant">
                  Check the selected Class, Group, Section, and Shift combination.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Touch-Friendly Roll Call Cards */}
                <div className="md:hidden divide-y divide-outline-variant/15">
                  {visibleStudents.map((s) => {
                    const current = statusMap[s.id] || 'P';
                    const isApprovedLv = Boolean(approvedLeaveMap[s.id]);
                    return (
                      <div
                        key={s.id}
                        className={`p-4 space-y-3 transition-colors ${
                          current === 'A'
                            ? 'bg-rose-50/45'
                            : current === 'L'
                            ? 'bg-amber-50/35'
                            : current === 'LV'
                            ? 'bg-sky-50/35'
                            : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-on-surface leading-snug">
                              {s.fullName}
                            </p>
                            <p className="text-xs text-on-surface-variant tabular-nums mt-0.5">
                              Roll {s.rollNumber || '—'}
                              {s.banglaName ? ` · ${s.banglaName}` : ''}
                              {isApprovedLv ? ' · Approved Leave' : ''}
                              {alreadyNotifiedIds.has(s.id) && current === 'A' ? ' · SMS Sent' : ''}
                            </p>
                          </div>
                          {!canEditRows &&
                          sheetAttendanceMode === 'day' &&
                          current === 'A' &&
                          mode === 'teacher' &&
                          !holidayInfo.isHoliday ? (
                            <button
                              type="button"
                              disabled={flaggingId === s.id}
                              onClick={() => handleFlagLateArrival(s)}
                              className="min-h-[36px] px-2.5 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <Flag className="w-3 h-3" />
                              <span>Flag Late</span>
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-on-surface-variant shrink-0">
                              {STATUS_META[current].label}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          {(['P', 'A', 'L', 'LV'] as AttendanceStatus[]).map((code) => {
                            const active = current === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                disabled={!canEditRows}
                                onClick={() =>
                                  setStatusMap((prev) => ({ ...prev, [s.id]: code }))
                                }
                                className={`min-h-[44px] rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 active:scale-[0.98] ${
                                  active
                                    ? STATUS_META[code].activeCls
                                    : 'bg-surface-container-low/40 text-on-surface border-outline-variant/30'
                                }`}
                              >
                                {code}
                              </button>
                            );
                          })}
                        </div>

                        {(current !== 'P' || Boolean(remarkMap[s.id])) && (
                          <input
                            type="text"
                            disabled={!canEditRows}
                            value={remarkMap[s.id] || ''}
                            onChange={(e) =>
                              setRemarkMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            placeholder="Optional remark (e.g. Fever, Traffic)..."
                            maxLength={140}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-outline-variant/35 text-xs disabled:opacity-70"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[10px] uppercase tracking-wider text-on-surface-variant font-bold">
                        <th className="px-4 py-3 w-16">Roll</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3 w-56">Status</th>
                        <th className="px-4 py-3 min-w-[180px]">Remark / Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {visibleStudents.map((s) => {
                        const current = statusMap[s.id] || 'P';
                        const isApprovedLv = Boolean(approvedLeaveMap[s.id]);
                        return (
                          <tr
                            key={s.id}
                            className={
                              current === 'A'
                                ? 'bg-rose-50/40'
                                : current === 'L'
                                ? 'bg-amber-50/30'
                                : current === 'LV'
                                ? 'bg-sky-50/30'
                                : 'hover:bg-surface-container-low/30'
                            }
                          >
                            <td className="px-4 py-2.5 font-mono font-bold text-on-surface tabular-nums">
                              {s.rollNumber || '—'}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="font-bold text-on-surface">{s.fullName}</div>
                              <div className="text-[11px] text-on-surface-variant">
                                {s.banglaName || ''}
                                {isApprovedLv ? `${s.banglaName ? ' · ' : ''}Approved Leave` : ''}
                                {alreadyNotifiedIds.has(s.id) && current === 'A'
                                  ? `${s.banglaName || isApprovedLv ? ' · ' : ''}SMS Notified Today`
                                  : ''}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="inline-flex items-center gap-1">
                                {(['P', 'A', 'L', 'LV'] as AttendanceStatus[]).map((code) => {
                                  const active = current === code;
                                  return (
                                    <button
                                      key={code}
                                      type="button"
                                      disabled={!canEditRows}
                                      title={STATUS_META[code].label}
                                      onClick={() =>
                                        setStatusMap((prev) => ({ ...prev, [s.id]: code }))
                                      }
                                      className={`w-9 h-8 rounded-lg border text-[11px] font-bold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${
                                        active
                                          ? STATUS_META[code].activeCls
                                          : 'bg-white text-on-surface-variant border-outline-variant/40 hover:bg-surface-container-low'
                                      }`}
                                    >
                                      {code}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  disabled={!canEditRows}
                                  value={remarkMap[s.id] || ''}
                                  onChange={(e) =>
                                    setRemarkMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                                  }
                                  placeholder="e.g. Fever, Traffic..."
                                  maxLength={140}
                                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs disabled:opacity-70"
                                />
                                {!canEditRows &&
                                  sheetAttendanceMode === 'day' &&
                                  current === 'A' &&
                                  mode === 'teacher' &&
                                  !holidayInfo.isHoliday && (
                                    <button
                                      type="button"
                                      disabled={flaggingId === s.id}
                                      onClick={() => handleFlagLateArrival(s)}
                                      className="px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                    >
                                      <Flag className="w-3 h-3" />
                                      <span>Flag Late</span>
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Save Footer with Duplicate SMS Guard */}
            {sheetStudents.length > 0 && canEditRows && (
              <div
                className={`${
                  mode === 'teacher' ? 'sticky bottom-[70px] lg:static' : 'sticky bottom-0 md:static'
                } z-20 p-4 border-t border-outline-variant/20 bg-white/95 md:bg-surface-container-low/40 backdrop-blur-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
              >
                <div className="space-y-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={sendAbsentSms}
                      onChange={(e) => setSendAbsentSms(e.target.checked)}
                      disabled={counts.absent === 0}
                      className="w-4 h-4 rounded accent-primary-container"
                    />
                    <MessageSquare className="w-3.5 h-3.5 text-primary-container shrink-0" />
                    <span className="tabular-nums">
                      Send absent SMS ({counts.newlyAbsent} newly absent
                      {counts.alreadyNotifiedAbsent > 0
                        ? ` · ${counts.alreadyNotifiedAbsent} already notified`
                        : ''}
                      )
                    </span>
                  </label>

                  {isStrictAdmin && sendAbsentSms && counts.alreadyNotifiedAbsent > 0 && (
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 ml-6 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={forceResendSms}
                        onChange={(e) => setForceResendSms(e.target.checked)}
                        className="w-3.5 h-3.5 rounded accent-amber-600"
                      />
                      <span>Resend to all {counts.absent} absent guardians (Admin override)</span>
                    </label>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{isSavedSheet ? 'Update Attendance' : 'Save Attendance'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MONTHLY SUMMARY TAB */}
      {subTab === 'monthly' && (
        <div className="space-y-4">
          {monthlyError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{monthlyError}</span>
            </div>
          )}

          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
            <div className="p-4 border-b border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  {cmsConfig?.schoolName || 'Institute'} — Monthly Attendance Report ({month})
                </h2>
                <p className="text-[11px] text-on-surface-variant tabular-nums">
                  {selectedClassName} · {selectedGroup} · Section {selectedSection} ·{' '}
                  {selectedShift} Shift · <strong>{monthlyDates.length}</strong> working day(s) ·
                  Class Average: <strong>{classAveragePct}%</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 no-print">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-surface-container-low border border-outline-variant/30">
                  <button
                    type="button"
                    onClick={() => setMonthlyViewMode('summary')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      monthlyViewMode === 'summary'
                        ? 'bg-white text-on-surface shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    Summary
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthlyViewMode('hazira')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      monthlyViewMode === 'hazira'
                        ? 'bg-white text-on-surface shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    Hazira Khata (1–{monthCalendarDays.length || 31})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={monthlyRows.length === 0}
                  className="px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={monthlyRows.length === 0}
                  className="px-3.5 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{monthlyViewMode === 'hazira' ? 'Print A4 Register' : 'Print'}</span>
                </button>
              </div>
            </div>

            {monthlyLoading ? (
              <div className="p-12 flex items-center justify-center gap-2 text-xs font-semibold text-on-surface-variant">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Aggregating monthly summary...</span>
              </div>
            ) : monthlyRows.length === 0 ? (
              <div className="p-12 text-center space-y-1">
                <p className="text-sm font-bold text-on-surface">No students in this selection</p>
                <p className="text-xs text-on-surface-variant">
                  Select a class with active students to view monthly attendance statistics.
                </p>
              </div>
            ) : monthlyViewMode === 'hazira' ? (
              <div className="p-3 sm:p-4 space-y-4">
                <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>
                <div className="overflow-x-auto border border-outline-variant/30 rounded-xl print:border-slate-900 print:rounded-none">
                  <table className="w-full border-collapse text-[10px] tabular-nums">
                    <thead>
                      <tr className="bg-surface-container-low/80 border-b border-outline-variant/30 print:bg-slate-100">
                        <th className="px-1.5 py-1.5 text-left border-r border-outline-variant/25 sticky left-0 bg-surface-container-low z-10 min-w-[34px] print:static">
                          Roll
                        </th>
                        <th className="px-2 py-1.5 text-left border-r border-outline-variant/25 sticky left-[34px] bg-surface-container-low z-10 min-w-[130px] max-w-[160px] print:static">
                          Student Name
                        </th>
                        {monthCalendarDays.map((d) => (
                          <th
                            key={d.dateStr}
                            className={`px-0.5 py-1 text-center border-r border-outline-variant/20 min-w-[20px] font-bold ${
                              d.isOff ? 'bg-slate-200/70 text-slate-600' : 'text-on-surface'
                            }`}
                          >
                            <div>{d.dayNum}</div>
                            <div className="text-[8px] font-normal opacity-75">{d.weekdayShort}</div>
                          </th>
                        ))}
                        <th className="px-1 py-1.5 text-center border-r border-outline-variant/20 text-emerald-700 font-bold min-w-[22px]">
                          P
                        </th>
                        <th className="px-1 py-1.5 text-center border-r border-outline-variant/20 text-rose-700 font-bold min-w-[22px]">
                          A
                        </th>
                        <th className="px-1 py-1.5 text-center border-r border-outline-variant/20 text-amber-800 font-bold min-w-[22px]">
                          L
                        </th>
                        <th className="px-1 py-1.5 text-center border-r border-outline-variant/20 text-sky-700 font-bold min-w-[22px]">
                          LV
                        </th>
                        <th className="px-1.5 py-1.5 text-right font-bold min-w-[38px]">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/20">
                      {monthlyRows.map((r) => (
                        <tr key={r.studentId} className="hover:bg-surface-container-low/25">
                          <td className="px-1.5 py-1 font-mono font-bold border-r border-outline-variant/25 sticky left-0 bg-white z-10 print:static">
                            {r.rollNumber || '—'}
                          </td>
                          <td className="px-2 py-1 font-semibold text-on-surface border-r border-outline-variant/25 sticky left-[34px] bg-white z-10 truncate max-w-[160px] print:static">
                            {r.fullName}
                          </td>
                          {monthCalendarDays.map((d) => {
                            const code = r.byDate[d.dateStr];
                            const cellCls = code === 'P'
                              ? 'text-emerald-700 font-bold'
                              : code === 'A'
                              ? 'bg-rose-50 text-rose-700 font-bold print:bg-rose-100'
                              : code === 'L'
                              ? 'bg-amber-50 text-amber-800 font-bold'
                              : code === 'LV'
                              ? 'bg-sky-50 text-sky-700 font-bold'
                              : d.isOff
                              ? 'bg-slate-100 text-slate-400'
                              : 'text-slate-300';
                            return (
                              <td
                                key={d.dateStr}
                                className={`px-0.5 py-1 text-center border-r border-outline-variant/15 ${cellCls}`}
                              >
                                {code === 'LV' ? 'V' : code || (d.isOff ? '·' : '')}
                              </td>
                            );
                          })}
                          <td className="px-1 py-1 text-center font-bold text-emerald-700 border-r border-outline-variant/20">
                            {r.present}
                          </td>
                          <td className="px-1 py-1 text-center font-bold text-rose-700 border-r border-outline-variant/20">
                            {r.absent}
                          </td>
                          <td className="px-1 py-1 text-center font-bold text-amber-800 border-r border-outline-variant/20">
                            {r.late}
                          </td>
                          <td className="px-1 py-1 text-center font-bold text-sky-700 border-r border-outline-variant/20">
                            {r.leave}
                          </td>
                          <td className="px-1.5 py-1 text-right font-mono font-bold">
                            {r.totalRecorded > 0 ? `${r.percentage}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant">
                  <span>
                    Legend: <strong>P</strong> = Present &middot; <strong>A</strong> = Absent &middot;{' '}
                    <strong>L</strong> = Late &middot; <strong>V</strong> = Approved Leave &middot;{' '}
                    <strong>&middot;</strong> = Weekly Off-Day
                  </span>
                  <span>
                    Recorded Working Days: <strong>{monthlyDates.length}</strong> &middot; Class Average:{' '}
                    <strong>{classAveragePct}%</strong>
                  </span>
                </div>

                <div className="hidden print:grid grid-cols-3 gap-12 pt-10 text-center text-[11px] font-semibold text-slate-900">
                  <div className="border-t border-slate-700 pt-1.5">Class Teacher Signature</div>
                  <div className="border-t border-slate-700 pt-1.5">Verified By (Office)</div>
                  <div className="border-t border-slate-700 pt-1.5">Head of Institution</div>
                </div>
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-outline-variant/15">
                  {monthlyRows.map((r) => {
                    const rateTone =
                      r.totalRecorded === 0
                        ? 'text-on-surface-variant'
                        : r.percentage >= 85
                        ? 'text-emerald-700'
                        : r.percentage >= 70
                        ? 'text-amber-700'
                        : 'text-rose-700';
                    return (
                      <div key={r.studentId} className="p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-bold text-on-surface truncate">
                            {r.fullName}
                          </p>
                          <p className="text-xs text-on-surface-variant tabular-nums">
                            Roll {r.rollNumber || '—'} · P {r.present} · A {r.absent} · L {r.late} · LV {r.leave}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={`text-base font-bold tabular-nums ${rateTone}`}>
                            {r.totalRecorded > 0 ? `${r.percentage}%` : '—'}
                          </div>
                          <div className="text-[11px] text-on-surface-variant tabular-nums">
                            {r.totalRecorded}d
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[10px] uppercase tracking-wider text-on-surface-variant font-bold">
                        <th className="px-4 py-3 w-16">Roll</th>
                        <th className="px-4 py-3">Student Name</th>
                        <th className="px-3 py-3 text-center text-emerald-700">Present</th>
                        <th className="px-3 py-3 text-center text-rose-700">Absent</th>
                        <th className="px-3 py-3 text-center text-amber-800">Late</th>
                        <th className="px-3 py-3 text-center text-sky-700">Leave</th>
                        <th className="px-3 py-3 text-center">Days</th>
                        <th className="px-4 py-3 text-right">Attendance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {monthlyRows.map((r) => {
                        const pctCls =
                          r.totalRecorded === 0
                            ? 'text-on-surface-variant'
                            : r.percentage >= 85
                            ? 'text-emerald-700'
                            : r.percentage >= 70
                            ? 'text-amber-800'
                            : 'text-rose-700';
                        return (
                          <tr key={r.studentId} className="hover:bg-surface-container-low/30">
                            <td className="px-4 py-2.5 font-mono font-bold tabular-nums">
                              {r.rollNumber || '—'}
                            </td>
                            <td className="px-4 py-2.5 font-bold text-on-surface">
                              {r.fullName}
                              {r.belowThreshold && (
                                <span className="ml-2 text-[10px] font-bold text-rose-700">
                                  (Low)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center font-semibold text-emerald-700 tabular-nums">
                              {r.present}
                            </td>
                            <td className="px-3 py-2.5 text-center font-semibold text-rose-700 tabular-nums">
                              {r.absent}
                            </td>
                            <td className="px-3 py-2.5 text-center font-semibold text-amber-800 tabular-nums">
                              {r.late}
                            </td>
                            <td className="px-3 py-2.5 text-center font-semibold text-sky-700 tabular-nums">
                              {r.leave}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                              {r.totalRecorded}
                            </td>
                            <td className={`px-4 py-2.5 text-right font-mono font-bold tabular-nums ${pctCls}`}>
                              {r.totalRecorded > 0 ? `${r.percentage}%` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
