'use client';

import { useState, useEffect, useCallback } from 'react';
import { CalendarCheck, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { AttendanceStatus } from '@/lib/types';

interface StudentDayEntry {
  date: string;
  status: AttendanceStatus;
  remark?: string;
  className: string;
  sectionName: string;
}

interface StudentAttendanceResponse {
  month: string;
  today: string;
  summary: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    totalDays: number;
    percentage: number;
  };
  days: StudentDayEntry[];
}

function getCurrentMonthBD(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 7);
  }
}

const STATUS_BADGE: Record<AttendanceStatus, { label: string; cls: string }> = {
  P: { label: 'Present', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  A: { label: 'Absent', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  L: { label: 'Late', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  LV: { label: 'Leave', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
};

export default function StudentAttendanceTab() {
  const currentMonth = getCurrentMonthBD();
  const [month, setMonth] = useState(currentMonth);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StudentAttendanceResponse | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/attendance?mode=student&month=${encodeURIComponent(month)}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load your attendance record.');
        setData(null);
        return;
      }
      setData(json as StudentAttendanceResponse);
    } catch {
      setError('Network error while loading attendance.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const summary = data?.summary || {
    present: 0,
    absent: 0,
    late: 0,
    leave: 0,
    totalDays: 0,
    percentage: 0,
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-surface-container-lowest/90 border border-outline-variant/25 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-primary-container" />
            <span>My Monthly Attendance</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Track your daily roll-call history and attendance percentage.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            max={currentMonth}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold"
          />
          <button
            type="button"
            onClick={loadAttendance}
            disabled={loading}
            className="p-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 cursor-pointer disabled:opacity-50"
            title="Refresh Attendance"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4">
          <div className="text-[10px] font-bold uppercase text-on-surface-variant">Rate</div>
          <div className="text-2xl font-bold text-primary-container mt-1 tabular-nums">
            {summary.totalDays > 0 ? `${summary.percentage}%` : '—'}
          </div>
          <div className="w-full h-1.5 rounded-full bg-surface-container-low mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                summary.percentage >= 85
                  ? 'bg-emerald-500'
                  : summary.percentage >= 70
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, summary.percentage))}%` }}
            />
          </div>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-4">
          <div className="text-[10px] font-bold uppercase text-emerald-700">Present</div>
          <div className="text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
            {summary.present}
          </div>
        </div>
        <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 p-4">
          <div className="text-[10px] font-bold uppercase text-rose-700">Absent</div>
          <div className="text-2xl font-bold text-rose-800 mt-1 tabular-nums">
            {summary.absent}
          </div>
        </div>
        <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-4">
          <div className="text-[10px] font-bold uppercase text-amber-800">Late</div>
          <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">
            {summary.late}
          </div>
        </div>
        <div className="rounded-2xl bg-sky-50/70 border border-sky-200/70 p-4 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-bold uppercase text-sky-700">Leave</div>
          <div className="text-2xl font-bold text-sky-800 mt-1 tabular-nums">
            {summary.leave}
          </div>
        </div>
      </div>

      {/* Day-by-day history */}
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-outline-variant/20 flex items-center justify-between">
          <h3 className="text-sm font-bold text-on-surface">
            Daily Attendance Log ({month})
          </h3>
          <span className="text-[11px] font-semibold text-on-surface-variant">
            {summary.totalDays} day(s) recorded
          </span>
        </div>

        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs font-semibold text-on-surface-variant">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading attendance history...</span>
          </div>
        ) : !data || data.days.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <p className="text-sm font-bold text-on-surface">No attendance recorded yet</p>
            <p className="text-xs text-on-surface-variant">
              Daily roll-call records for {month} will appear here once submitted by your teacher.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[10px] uppercase tracking-wider text-on-surface-variant font-bold">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Class / Section</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15">
                {data.days.map((d) => {
                  const badge = STATUS_BADGE[d.status] || STATUS_BADGE.P;
                  return (
                    <tr key={d.date} className="hover:bg-surface-container-low/30">
                      <td className="px-4 py-3 font-mono font-bold text-on-surface tabular-nums">
                        {d.date}
                      </td>
                      <td className="px-4 py-3 text-on-surface-variant">
                        {d.className} · {d.sectionName}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-on-surface-variant">
                        {d.remark || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
