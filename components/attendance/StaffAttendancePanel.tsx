'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarCheck,
  Clock,
  Cpu,
  Download,
  Edit3,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type {
  AttendanceStatus,
  ShiftType,
  StaffAttendanceDeviceTrailItem,
  StaffAttendanceSource,
} from '@/lib/types';

interface DailyStaffRow {
  id: string;
  name: string;
  employeeId: string;
  designation: string;
  department: string;
  staffCategory: 'Teacher' | 'Staff';
  shift: ShiftType;
  attendanceStartTime: string;
  expectedStartTime: string;
  status: AttendanceStatus | null;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  workedMinutes: number;
  punchCount: number;
  deviceTrail: StaffAttendanceDeviceTrailItem[];
  source: StaffAttendanceSource | null;
  overrideReason: string;
}

interface MonthlyStaffRow {
  id: string;
  name: string;
  employeeId: string;
  designation: string;
  staffCategory: 'Teacher' | 'Staff';
  shift: ShiftType;
  expectedStartTime: string;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  leaveDays: number;
  recordedDays: number;
  totalLateMinutes: number;
  totalWorkedMinutes: number;
  attendanceRate: number;
}

function getTodayBD(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatDuration(mins: number): string {
  if (!mins || mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

const STATUS_BADGE: Record<AttendanceStatus, { label: string; cls: string }> = {
  P: { label: 'Present', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  L: { label: 'Late', cls: 'bg-amber-100 text-amber-900 border-amber-200' },
  A: { label: 'Absent', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  LV: { label: 'Leave', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
};

export default function StaffAttendancePanel({ readOnly = false }: { readOnly?: boolean }) {
  const todayBD = useMemo(() => getTodayBD(), []);
  const [view, setView] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(todayBD);
  const [month, setMonth] = useState(todayBD.slice(0, 7));
  const [category, setCategory] = useState<'all' | 'teacher' | 'staff'>('all');
  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus | 'unrecorded'>('all');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [biometricEnabled, setBiometricEnabled] = useState(false);

  const [dailyRows, setDailyRows] = useState<DailyStaffRow[]>([]);
  const [dailySummary, setDailySummary] = useState({
    present: 0,
    late: 0,
    absent: 0,
    leave: 0,
    unrecorded: 0,
    total: 0,
  });

  const [monthlyRows, setMonthlyRows] = useState<MonthlyStaffRow[]>([]);
  const [trackedDays, setTrackedDays] = useState(0);

  // Confirm bulk mark absent inline
  const [confirmBulkAbsent, setConfirmBulkAbsent] = useState(false);

  // Override / Edit modal state
  const [editingRow, setEditingRow] = useState<DailyStaffRow | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('P');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editExpectedStart, setEditExpectedStart] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const showNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ view, category, shift: shiftFilter });
      if (view === 'daily') qs.set('date', date);
      else qs.set('month', month);

      const res = await fetch(`/api/attendance/staff?${qs.toString()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load staff attendance.');
      setBiometricEnabled(Boolean(data.biometricEnabled));

      if (view === 'daily') {
        setDailyRows(data.rows || []);
        setDailySummary(
          data.summary || { present: 0, late: 0, absent: 0, leave: 0, unrecorded: 0, total: 0 }
        );
      } else {
        setMonthlyRows(data.rows || []);
        setTrackedDays(Number(data.trackedDays || 0));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff attendance.');
    } finally {
      setLoading(false);
    }
  }, [view, date, month, category, shiftFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredDailyRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dailyRows.filter((row) => {
      if (statusFilter !== 'all') {
        if (statusFilter === 'unrecorded' && row.status !== null) return false;
        if (statusFilter !== 'unrecorded' && row.status !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.employeeId.toLowerCase().includes(q) ||
        row.designation.toLowerCase().includes(q)
      );
    });
  }, [dailyRows, statusFilter, search]);

  const filteredMonthlyRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return monthlyRows;
    return monthlyRows.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.employeeId.toLowerCase().includes(q) ||
        row.designation.toLowerCase().includes(q)
    );
  }, [monthlyRows, search]);

  const openEditor = (row: DailyStaffRow) => {
    setEditingRow(row);
    setEditStatus(row.status || 'P');
    setEditCheckIn(row.checkIn ? row.checkIn.slice(0, 5) : '');
    setEditCheckOut(row.checkOut ? row.checkOut.slice(0, 5) : '');
    setEditExpectedStart(row.attendanceStartTime || '');
    setEditReason(row.overrideReason || '');
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setSavingEdit(true);
    setError(null);
    try {
      const res = await fetch('/api/attendance/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'saveManualOverride',
          date,
          teacherId: editingRow.id,
          status: editStatus,
          checkIn: editCheckIn || undefined,
          checkOut: editCheckOut || undefined,
          reason: editReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save override.');

      if (editExpectedStart !== (editingRow.attendanceStartTime || '')) {
        const tRes = await fetch('/api/attendance/staff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            action: 'updateStaffStartTime',
            teacherId: editingRow.id,
            attendanceStartTime: editExpectedStart,
          }),
        });
        const tData = await tRes.json();
        if (!tRes.ok) throw new Error(tData.error || 'Failed to update expected start time.');
      }

      setEditingRow(null);
      showNotice(`Saved manual attendance update for ${editingRow.name}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save override.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleMarkUnpunchedAbsent = async () => {
    setConfirmBulkAbsent(false);
    setError(null);
    try {
      const res = await fetch('/api/attendance/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'markAllAbsentUnpunched', date, category }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bulk absent update failed.');
      showNotice(`Marked ${data.markedCount} unpunched record(s) absent for ${date}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk absent update failed.');
    }
  };

  const handleExportMonthlyCsv = () => {
    const header = [
      'Name',
      'Employee ID',
      'Category',
      'Designation',
      'Shift',
      'Present Days',
      'Late Days',
      'Absent Days',
      'Leave Days',
      'Total Late (min)',
      'Total Hours',
      'Attendance %',
    ];
    const lines = [
      header.map(csvSafeCell).join(','),
      ...filteredMonthlyRows.map((r) =>
        [
          r.name,
          r.employeeId,
          r.staffCategory,
          r.designation,
          r.shift,
          r.presentDays,
          r.lateDays,
          r.absentDays,
          r.leaveDays,
          r.totalLateMinutes,
          (r.totalWorkedMinutes / 60).toFixed(1),
          `${r.attendanceRate}%`,
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `staff-attendance-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & mode toggle */}
      <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-on-surface">
              Teachers &amp; Staff Attendance Register
            </h2>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                biometricEnabled
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-surface-container text-on-surface-variant border border-outline-variant/30'
              }`}
            >
              <Cpu className="w-3 h-3" />
              {biometricEnabled ? 'Biometric Sync Active' : 'Manual Mode (Biometric Off)'}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">
            Cross-device First-In / Last-Out check-in tracking with person shift priority, manual override protection, and monthly hours summary.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant/30">
            <button
              type="button"
              onClick={() => setView('daily')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                view === 'daily'
                  ? 'bg-primary-container text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Daily
            </button>
            <button
              type="button"
              onClick={() => setView('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                view === 'monthly'
                  ? 'bg-primary-container text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Monthly Summary
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 flex flex-wrap items-center gap-2.5 text-xs">
        {view === 'daily' ? (
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono font-bold"
          />
        ) : (
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono font-bold"
          />
        )}

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | 'teacher' | 'staff')}
          className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
        >
          <option value="all">All Personnel</option>
          <option value="teacher">Teachers Only</option>
          <option value="staff">Staff Only</option>
        </select>

        <select
          value={shiftFilter}
          onChange={(e) => setShiftFilter(e.target.value as 'all' | ShiftType)}
          className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
        >
          <option value="all">All Shifts</option>
          <option value="Morning">Morning Shift</option>
          <option value="Day">Day Shift</option>
        </select>

        {view === 'daily' && (
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | AttendanceStatus | 'unrecorded')
            }
            className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="P">Present (P)</option>
            <option value="L">Late (L)</option>
            <option value="A">Absent (A)</option>
            <option value="LV">Leave (LV)</option>
            <option value="unrecorded">No Punch Yet</option>
          </select>
        )}

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search name, ID, designation..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
          />
        </div>

        {view === 'daily' && !readOnly && dailySummary.unrecorded > 0 && (
          <button
            type="button"
            onClick={() => setConfirmBulkAbsent(true)}
            className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserX className="w-3.5 h-3.5" />
            Mark Unpunched Absent ({dailySummary.unrecorded})
          </button>
        )}

        {view === 'monthly' && filteredMonthlyRows.length > 0 && (
          <button
            type="button"
            onClick={handleExportMonthlyCsv}
            className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        )}
      </div>

      {/* Inline confirm banner for bulk absent */}
      {confirmBulkAbsent && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-rose-900">
            Mark {dailySummary.unrecorded} unpunched record(s) as Absent for {date}? Existing biometric, manual, and leave records will not be touched.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmBulkAbsent(false)}
              className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-800 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleMarkUnpunchedAbsent()}
              className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
            >
              Confirm Absent
            </button>
          </div>
        </div>
      )}

      {/* Daily KPI Strip */}
      {view === 'daily' && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Present', val: dailySummary.present, cls: 'text-emerald-700 bg-emerald-50/70 border-emerald-200/70' },
            { label: 'Late', val: dailySummary.late, cls: 'text-amber-800 bg-amber-50/70 border-amber-200/70' },
            { label: 'Absent', val: dailySummary.absent, cls: 'text-rose-700 bg-rose-50/70 border-rose-200/70' },
            { label: 'Leave', val: dailySummary.leave, cls: 'text-sky-700 bg-sky-50/70 border-sky-200/70' },
            { label: 'No Punch', val: dailySummary.unrecorded, cls: 'text-slate-700 bg-slate-50 border-slate-200' },
          ].map((card) => (
            <div key={card.label} className={`rounded-xl border px-3.5 py-2.5 ${card.cls}`}>
              <div className="text-[11px] font-semibold opacity-80">{card.label}</div>
              <div className="text-xl font-bold tabular-nums">{card.val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading staff attendance...
          </div>
        ) : view === 'daily' ? (
          filteredDailyRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-on-surface-variant">
              No matching teacher or staff profiles found for the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/20">
                  <tr>
                    <th className="py-2.5 px-4 font-bold">Person</th>
                    <th className="py-2.5 px-3 font-bold">Shift / Start</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold">Check-In</th>
                    <th className="py-2.5 px-3 font-bold">Check-Out</th>
                    <th className="py-2.5 px-3 font-bold text-center">Late</th>
                    <th className="py-2.5 px-3 font-bold text-center">Hours</th>
                    <th className="py-2.5 px-3 font-bold">Device Trail</th>
                    <th className="py-2.5 px-3 font-bold">Source</th>
                    {!readOnly && <th className="py-2.5 px-4 font-bold text-right">Edit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15">
                  {filteredDailyRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-container-low/40 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-on-surface flex items-center gap-1.5">
                          <span>{row.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              row.staffCategory === 'Teacher'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {row.staffCategory}
                          </span>
                        </div>
                        <div className="text-[11px] text-on-surface-variant">
                          {row.designation || '—'} {row.employeeId ? `· ${row.employeeId}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                        <div>{row.shift}</div>
                        <div className="text-on-surface-variant">
                          {row.expectedStartTime}
                          {row.attendanceStartTime ? ' *' : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {row.status ? (
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${STATUS_BADGE[row.status].cls}`}
                          >
                            {STATUS_BADGE[row.status].label}
                          </span>
                        ) : (
                          <span className="text-on-surface-variant">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-semibold">
                        {row.checkIn ? row.checkIn.slice(0, 5) : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-semibold">
                        {row.checkOut ? row.checkOut.slice(0, 5) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                        {row.lateMinutes > 0 ? (
                          <span className="text-amber-800 font-bold">{row.lateMinutes}m</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums font-semibold">
                        {formatDuration(row.workedMinutes)}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-on-surface-variant max-w-[180px] truncate">
                        {row.deviceTrail.length > 0
                          ? row.deviceTrail.length === 1
                            ? row.deviceTrail[0].deviceName
                            : `${row.deviceTrail[0].deviceName} → ${row.deviceTrail[row.deviceTrail.length - 1].deviceName}`
                          : row.overrideReason || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.source ? (
                          <span className="capitalize text-[11px] font-semibold text-on-surface-variant">
                            {row.source}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      {!readOnly && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openEditor(row)}
                            className="px-2.5 py-1 rounded-lg border border-outline-variant/30 hover:bg-surface-container text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="space-y-0">
            <div className="px-4 py-2.5 bg-surface-container-low/60 border-b border-outline-variant/20 text-[11px] text-on-surface-variant font-medium">
              Monthly rollup for <strong className="text-on-surface">{month}</strong> —{' '}
              <strong className="text-on-surface">{trackedDays}</strong> tracked day(s) recorded across staff &amp; teachers.
            </div>
            {filteredMonthlyRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-on-surface-variant">
                No matching teacher or staff records found for {month}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant/20">
                    <tr>
                      <th className="py-2.5 px-4 font-bold">Person</th>
                      <th className="py-2.5 px-3 font-bold text-center">Present</th>
                      <th className="py-2.5 px-3 font-bold text-center">Late</th>
                      <th className="py-2.5 px-3 font-bold text-center">Absent</th>
                      <th className="py-2.5 px-3 font-bold text-center">Leave</th>
                      <th className="py-2.5 px-3 font-bold text-center">Late Min</th>
                      <th className="py-2.5 px-3 font-bold text-center">Total Hours</th>
                      <th className="py-2.5 px-4 font-bold text-right">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/15">
                    {filteredMonthlyRows.map((row) => (
                      <tr key={row.id} className="hover:bg-surface-container-low/40 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-bold text-on-surface flex items-center gap-1.5">
                            <span>{row.name}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                row.staffCategory === 'Teacher'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {row.staffCategory}
                            </span>
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {row.designation || '—'} {row.employeeId ? `· ${row.employeeId}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-emerald-700 tabular-nums">
                          {row.presentDays}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-amber-800 tabular-nums">
                          {row.lateDays}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-rose-700 tabular-nums">
                          {row.absentDays}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-sky-700 tabular-nums">
                          {row.leaveDays}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                          {row.totalLateMinutes > 0 ? `${row.totalLateMinutes}m` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-semibold">
                          {row.totalWorkedMinutes > 0
                            ? `${(row.totalWorkedMinutes / 60).toFixed(1)}h`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">
                          {row.recordedDays > 0 ? `${row.attendanceRate}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Override Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveOverride}
            className="w-full max-w-md rounded-2xl bg-white border border-outline-variant/30 shadow-xl overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 border-b border-outline-variant/20 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-on-surface">
                <UserCheck className="w-4 h-4 text-primary-container" />
                Manual Override — {editingRow.name}
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="text-[11px] text-on-surface-variant">
                Date: <strong className="font-mono text-on-surface">{date}</strong> · Manual adjustments and leave statuses are locked against automatic biometric overwrites.
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['P', 'L', 'A', 'LV'] as AttendanceStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEditStatus(st)}
                    className={`py-2 rounded-lg border font-bold cursor-pointer transition-colors ${
                      editStatus === st
                        ? STATUS_BADGE[st].cls
                        : 'bg-surface-container-low border-outline-variant/30 text-on-surface-variant'
                    }`}
                  >
                    {STATUS_BADGE[st].label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="font-semibold text-on-surface-variant">Check-In (HH:mm)</span>
                  <input
                    type="time"
                    value={editCheckIn}
                    onChange={(e) => setEditCheckIn(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-on-surface-variant">Check-Out (HH:mm)</span>
                  <input
                    type="time"
                    value={editCheckOut}
                    onChange={(e) => setEditCheckOut(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-on-surface-variant inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Custom Expected Start Time (optional, saved to profile)
                </span>
                <input
                  type="time"
                  value={editExpectedStart}
                  onChange={(e) => setEditExpectedStart(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-on-surface-variant">Reason / Note</span>
                <input
                  type="text"
                  placeholder="e.g. Official meeting, forgot card, medical leave"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-outline-variant/20 flex items-center justify-end gap-2 bg-surface-container-low/50">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="px-3.5 py-2 rounded-lg border border-outline-variant/30 bg-white font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-bold cursor-pointer disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Override'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
