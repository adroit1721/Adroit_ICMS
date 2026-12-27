'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Download,
  Loader2,
  MessageSquare,
  Printer,
  Save,
  Search,
  AlertCircle,
  Users,
  BarChart3,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { AttendanceStatus, ShiftType, Teacher } from '@/lib/types';
import {
  deduplicateClassesByName,
  getClassSelectableGroups,
  getEffectiveSectionsForClassGroup,
} from '@/lib/academic-helpers';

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
  { label: string; short: string; activeCls: string; badgeCls: string }
> = {
  P: {
    label: 'Present',
    short: 'P',
    activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  A: {
    label: 'Absent',
    short: 'A',
    activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  L: {
    label: 'Late',
    short: 'L',
    activeCls: 'bg-amber-500 text-white border-amber-500 shadow-xs',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  LV: {
    label: 'Leave',
    short: 'LV',
    activeCls: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    badgeCls: 'bg-sky-50 text-sky-700 border-sky-200',
  },
};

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

  const [subTab, setSubTab] = useState<'take' | 'monthly'>('take');
  const [date, setDate] = useState<string>(todayBD);
  const [month, setMonth] = useState<string>(todayBD.slice(0, 7));
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [selectedGroup, setSelectedGroup] = useState<string>('General');
  const [selectedSection, setSelectedSection] = useState<string>('Common');
  const [selectedShift, setSelectedShift] = useState<ShiftType>('Morning');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Take Attendance State
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sheetStudents, setSheetStudents] = useState<SheetStudent[]>([]);
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [remarkMap, setRemarkMap] = useState<Record<string, string>>({});
  const [isSavedSheet, setIsSavedSheet] = useState(false);
  const [lastSavedMeta, setLastSavedMeta] = useState<{
    takenByName: string;
    updatedAt: string;
    smsStatus?: string;
  } | null>(null);
  const [sendAbsentSms, setSendAbsentSms] = useState(false);
  const [saving, setSaving] = useState(false);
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

  // Teachers are locked to today
  const effectiveDate = mode === 'teacher' ? todayBD : date;
  const weekdayName = useMemo(() => getWeekdayFromDate(effectiveDate), [effectiveDate]);
  const isOffDay = Boolean(weekdayName && !workingDays.includes(weekdayName));

  const fetchSheet = useCallback(async () => {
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

      const nextStatus: Record<string, AttendanceStatus> = {};
      const nextRemarks: Record<string, string> = {};
      const savedEntries: Array<{ studentId: string; status: AttendanceStatus; remark?: string }> =
        data.record?.entries || [];
      const savedMap = new Map(savedEntries.map((e) => [e.studentId, e]));

      // Default every student to Present ('P') when sheet hasn't been taken yet
      for (const s of studentsList) {
        const prev = savedMap.get(s.id);
        nextStatus[s.id] = prev ? prev.status : 'P';
        nextRemarks[s.id] = prev?.remark || '';
      }
      setStatusMap(nextStatus);
      setRemarkMap(nextRemarks);

      if (data.record) {
        setLastSavedMeta({
          takenByName: data.record.takenByName || 'Staff',
          updatedAt: data.record.updatedAt || '',
          smsStatus: data.record.smsStatus,
        });
      } else {
        setLastSavedMeta(null);
      }
    } catch {
      setSheetError('Network error while loading attendance sheet.');
    } finally {
      setSheetLoading(false);
    }
  }, [selectedClassName, effectiveDate, selectedGroup, selectedSection, selectedShift]);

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
    } else {
      fetchMonthly();
    }
  }, [subTab, selectedClassName, fetchSheet, fetchMonthly]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    for (const s of sheetStudents) {
      const st = statusMap[s.id] || 'P';
      if (st === 'P') present += 1;
      else if (st === 'A') absent += 1;
      else if (st === 'L') late += 1;
      else if (st === 'LV') leave += 1;
    }
    const total = sheetStudents.length;
    const pct = total > 0 ? Number((((present + late) / total) * 100).toFixed(1)) : 0;
    return { present, absent, late, leave, total, pct };
  }, [sheetStudents, statusMap]);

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

  const handleMarkAll = (status: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of sheetStudents) {
      next[s.id] = status;
    }
    setStatusMap(next);
  };

  const handleSave = async () => {
    if (sheetStudents.length === 0) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      const entries = sheetStudents.map((s) => ({
        studentId: s.id,
        status: statusMap[s.id] || 'P',
        remark: (remarkMap[s.id] || '').trim(),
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
          entries,
          sendAbsentSms,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveNotice({ type: 'error', text: data.error || 'Could not save attendance.' });
        return;
      }

      setIsSavedSheet(true);
      setLastSavedMeta({
        takenByName: data.record?.takenByName || 'Staff',
        updatedAt: data.record?.updatedAt || new Date().toISOString(),
        smsStatus: data.record?.smsStatus,
      });

      const smsInfo = data.sms;
      if (smsInfo?.attempted) {
        if (smsInfo.status === 'Delivered') {
          setSaveNotice({
            type: 'success',
            text: `Attendance saved! ${smsInfo.message || 'Absent SMS sent.'}`,
          });
        } else {
          setSaveNotice({
            type: 'warning',
            text: `Attendance saved. ${smsInfo.message || `SMS status: ${smsInfo.status}`}`,
          });
        }
      } else {
        setSaveNotice({
          type: 'success',
          text: `Attendance saved for ${selectedClassName} (${selectedSection}) — ${counts.present} Present, ${counts.absent} Absent.`,
        });
      }
      setSendAbsentSms(false);
    } catch {
      setSaveNotice({ type: 'error', text: 'Network error while saving attendance.' });
    } finally {
      setSaving(false);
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
          Ask the Admin or Institute Manager to assign you to a class routine, subject, or exam
          section before taking daily attendance.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 no-print">
        <div>
          <span className="text-[11px] uppercase tracking-wider font-bold text-primary-container">
            {mode === 'teacher' ? 'Daily Roll Call' : 'Student Attendance'}
          </span>
          <h1 className="font-headline-lg text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Daily Attendance
          </h1>
          <p className="text-xs text-on-surface-variant mt-1">
            {mode === 'teacher'
              ? `Record today's attendance (${todayBD}) for your assigned classes. Only Admin can edit past dates.`
              : 'Day-wise lightweight roll call with instant absent alerts and monthly attendance summary.'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container-low border border-outline-variant/30 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('take')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'take'
                ? 'bg-primary-container text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Take Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('monthly')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'monthly'
                ? 'bg-primary-container text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Monthly Summary</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 shadow-xs no-print">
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
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold disabled:opacity-70"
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
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
              />
            </div>
          )}

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Class
            </label>
            <select
              value={selectedClassName}
              onChange={(e) => setSelectedClassName(e.target.value)}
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
              onChange={(e) => setSelectedGroup(e.target.value)}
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
              onChange={(e) => setSelectedSection(e.target.value)}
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
              onChange={(e) => setSelectedShift(e.target.value as ShiftType)}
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
            className="px-3.5 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-bold text-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${sheetLoading || monthlyLoading ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* TAKE ATTENDANCE TAB */}
      {subTab === 'take' && (
        <div className="space-y-4">
          {isOffDay && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {weekdayName} is listed as a weekly off-day in Institute Rules (Working days:{' '}
                {workingDays.join(', ')}). You can still record special-class attendance if needed.
              </span>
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
          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 shadow-xs overflow-hidden">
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

              <div className="flex flex-wrap items-center gap-2">
                {isSavedSheet && lastSavedMeta && (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    Saved by {lastSavedMeta.takenByName}
                    {lastSavedMeta.smsStatus ? ` · SMS: ${lastSavedMeta.smsStatus}` : ''}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleMarkAll('P')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                >
                  Mark All Present
                </button>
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
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold text-on-surface-variant shrink-0">
                            {STATUS_META[current].label}
                          </span>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          {(['P', 'A', 'L', 'LV'] as AttendanceStatus[]).map((code) => {
                            const active = current === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() =>
                                  setStatusMap((prev) => ({ ...prev, [s.id]: code }))
                                }
                                className={`min-h-[44px] rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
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
                            value={remarkMap[s.id] || ''}
                            onChange={(e) =>
                              setRemarkMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            placeholder="Optional remark (e.g. Fever, Traffic)..."
                            maxLength={140}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-outline-variant/35 text-xs"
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
                        <th className="px-4 py-3 min-w-[180px]">Remark (Optional)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {visibleStudents.map((s) => {
                        const current = statusMap[s.id] || 'P';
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
                            <td className="px-4 py-3 font-mono font-bold text-on-surface tabular-nums">
                              {s.rollNumber || '—'}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-on-surface">{s.fullName}</div>
                              {s.banglaName && (
                                <div className="text-[11px] text-on-surface-variant">
                                  {s.banglaName}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="inline-flex items-center gap-1">
                                {(['P', 'A', 'L', 'LV'] as AttendanceStatus[]).map((code) => {
                                  const active = current === code;
                                  return (
                                    <button
                                      key={code}
                                      type="button"
                                      title={STATUS_META[code].label}
                                      onClick={() =>
                                        setStatusMap((prev) => ({ ...prev, [s.id]: code }))
                                      }
                                      className={`w-9 h-8 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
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
                            <td className="px-4 py-3">
                              <input
                                type="text"
                                value={remarkMap[s.id] || ''}
                                onChange={(e) =>
                                  setRemarkMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                                }
                                placeholder="e.g. Fever, Traffic..."
                                maxLength={140}
                                className="w-full px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30 text-xs"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Save Footer (Sticky above bottom nav on mobile/tablet) */}
            {sheetStudents.length > 0 && (
              <div
                className={`${
                  mode === 'teacher' ? 'sticky bottom-[70px] lg:static' : 'sticky bottom-0 md:static'
                } z-20 p-4 border-t border-outline-variant/20 bg-white/95 md:bg-surface-container-low/40 backdrop-blur-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
              >
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sendAbsentSms}
                    onChange={(e) => setSendAbsentSms(e.target.checked)}
                    disabled={counts.absent === 0}
                    className="w-4 h-4 rounded accent-primary-container"
                  />
                  <MessageSquare className="w-3.5 h-3.5 text-primary-container shrink-0" />
                  <span>
                    Send SMS to absent guardians ({counts.absent} absent)
                  </span>
                </label>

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

          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  {cmsConfig?.schoolName || 'Institute'} — Monthly Attendance Report ({month})
                </h2>
                <p className="text-[11px] text-on-surface-variant">
                  {selectedClassName} · {selectedGroup} · Section {selectedSection} ·{' '}
                  {selectedShift} Shift · <strong>{monthlyDates.length}</strong> day(s) recorded ·
                  Class Average: <strong>{classAveragePct}%</strong>
                </p>
              </div>
              <div className="flex items-center gap-2 no-print">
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
                  <span>Print</span>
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
            ) : (
              <>
                {/* Mobile Monthly Summary Cards */}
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

                {/* Desktop Monthly Table */}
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
                            ? 'text-on-surface-variant bg-surface-container-low'
                            : r.percentage >= 85
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            : r.percentage >= 70
                            ? 'text-amber-900 bg-amber-50 border-amber-200'
                            : 'text-rose-800 bg-rose-50 border-rose-200';
                        return (
                          <tr key={r.studentId} className="hover:bg-surface-container-low/30">
                            <td className="px-4 py-2.5 font-mono font-bold tabular-nums">
                              {r.rollNumber || '—'}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-on-surface">
                              {r.fullName}
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-emerald-700 tabular-nums">
                              {r.present}
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-rose-700 tabular-nums">
                              {r.absent}
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-amber-800 tabular-nums">
                              {r.late}
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-sky-700 tabular-nums">
                              {r.leave}
                            </td>
                            <td className="px-3 py-2.5 text-center text-on-surface-variant tabular-nums">
                              {r.totalRecorded}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-lg border text-[11px] font-bold tabular-nums ${pctCls}`}
                              >
                                {r.totalRecorded > 0 ? `${r.percentage}%` : '—'}
                              </span>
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
