'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  ClipboardPlus,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { AttendanceStatus } from '@/lib/types';

interface PeriodEntry {
  periodKey: string;
  periodLabel: string;
  subjectName: string;
  status: AttendanceStatus;
  remark?: string;
}

interface StudentDayEntry {
  date: string;
  status: AttendanceStatus;
  remark?: string;
  className: string;
  sectionName: string;
  periods?: PeriodEntry[];
}

interface StudentAttendanceResponse {
  month: string;
  today: string;
  attendanceMode?: 'day' | 'period';
  minAttendancePercent?: number;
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

interface LeaveItem {
  id: string;
  startDate: string;
  endDate: string;
  totalWorkingDays: number;
  reason: string;
  attachmentNote?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewedBy?: string;
  reviewRemark?: string;
  createdAt: string;
}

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

const STATUS_BADGE: Record<AttendanceStatus, { label: string; cls: string }> = {
  P: { label: 'Present', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  A: { label: 'Absent', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  L: { label: 'Late', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  LV: { label: 'Leave', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
};

const LEAVE_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-900 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  cancelled: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function StudentAttendanceTab() {
  const todayBD = getTodayBD();
  const currentMonth = todayBD.slice(0, 7);

  const [month, setMonth] = useState(currentMonth);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StudentAttendanceResponse | null>(null);

  // Leave request state
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [startDate, setStartDate] = useState(todayBD);
  const [endDate, setEndDate] = useState(todayBD);
  const [reason, setReason] = useState('');
  const [attachmentNote, setAttachmentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [leaveNotice, setLeaveNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [attRes, lvRes] = await Promise.all([
        fetch(`/api/attendance?mode=student&month=${encodeURIComponent(month)}`, {
          cache: 'no-store',
          credentials: 'include',
        }),
        fetch('/api/leave-requests', {
          cache: 'no-store',
          credentials: 'include',
        }),
      ]);
      const attJson = await attRes.json();
      if (!attRes.ok) {
        setError(attJson.error || 'Could not load your attendance record.');
        setData(null);
      } else {
        setData(attJson as StudentAttendanceResponse);
      }
      if (lvRes.ok) {
        const lvJson = await lvRes.json();
        setLeaves(Array.isArray(lvJson.requests) ? lvJson.requests : []);
      }
    } catch {
      setError('Network error while loading attendance.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLeaveNotice(null);
    try {
      const res = await fetch('/api/leave-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({
          action: 'submit',
          startDate,
          endDate,
          reason,
          attachmentNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLeaveNotice({ type: 'error', text: json.error || 'Could not submit leave request.' });
        return;
      }
      setLeaveNotice({
        type: 'success',
        text: 'Leave request submitted! Your teacher/admin will review it shortly.',
      });
      setReason('');
      setAttachmentNote('');
      setShowLeaveForm(false);
      void loadAttendance();
    } catch {
      setLeaveNotice({ type: 'error', text: 'Network error while submitting leave request.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelLeave = async (id: string) => {
    try {
      const res = await fetch('/api/leave-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({ action: 'cancel', requestId: id }),
      });
      if (res.ok) {
        setLeaves((prev) => prev.map((l) => (l.id === id ? { ...l, status: 'cancelled' } : l)));
      }
    } catch {
      // Non-blocking
    }
  };

  const summary = data?.summary || {
    present: 0,
    absent: 0,
    late: 0,
    leave: 0,
    totalDays: 0,
    percentage: 0,
  };
  const minThreshold = data?.minAttendancePercent || 75;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl bg-surface-container-lowest/90 border border-outline-variant/25 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-primary-container" />
            <span>My Monthly Attendance</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Track your roll-call history{data?.attendanceMode === 'period' ? ' (period-wise)' : ''} and submit leave applications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            max={currentMonth}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold tabular-nums"
          />
          <button
            type="button"
            onClick={() => setShowLeaveForm((prev) => !prev)}
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardPlus className="w-4 h-4" />
            <span>Apply Leave</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAttendance()}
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

      {leaveNotice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            leaveNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {leaveNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{leaveNotice.text}</span>
        </div>
      )}

      {/* Leave Application Form */}
      {showLeaveForm && (
        <form
          onSubmit={handleSubmitLeave}
          className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-outline-variant/15 pb-2.5">
            <h3 className="text-sm font-bold text-on-surface">New Leave Application</h3>
            <button
              type="button"
              onClick={() => setShowLeaveForm(false)}
              className="text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                From Date *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
                To Date *
              </label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
              Reason for Leave *
            </label>
            <textarea
              required
              rows={3}
              maxLength={400}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why you need leave (e.g. Fever, family function)..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
              Optional Note / Medical Reference
            </label>
            <input
              type="text"
              maxLength={200}
              value={attachmentNote}
              onChange={(e) => setAttachmentNote(e.target.value)}
              placeholder="e.g. Prescription submitted to class teacher"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 rounded-xl bg-primary-container text-on-primary font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Leave Request'}
            </button>
          </div>
        </form>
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
                summary.percentage >= minThreshold
                  ? 'bg-emerald-500'
                  : summary.percentage >= minThreshold - 10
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

      {/* Low attendance gentle warning */}
      {summary.totalDays >= 5 && summary.percentage < minThreshold && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            Your attendance ({summary.percentage}%) is currently below the {minThreshold}% minimum
            requirement.
          </span>
        </div>
      )}

      {/* Day-by-day history */}
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="p-4 border-b border-outline-variant/20 flex items-center justify-between">
          <h3 className="text-sm font-bold text-on-surface">
            Attendance Log ({month})
          </h3>
          <span className="text-[11px] font-semibold text-on-surface-variant tabular-nums">
            {summary.totalDays} working day(s)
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
              Records for {month} will appear here once submitted by your teacher.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {data.days.map((d) => {
              const badge = STATUS_BADGE[d.status] || STATUS_BADGE.P;
              return (
                <div key={d.date} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold text-on-surface tabular-nums">
                        {d.date}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {d.className} · {d.sectionName}
                        {d.remark ? ` · ${d.remark}` : ''}
                      </p>
                    </div>
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {d.periods && d.periods.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {d.periods.map((p) => (
                        <span
                          key={p.periodKey}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold tabular-nums ${
                            STATUS_BADGE[p.status]?.cls || STATUS_BADGE.P.cls
                          }`}
                        >
                          {p.periodLabel}
                          {p.subjectName ? ` (${p.subjectName})` : ''}: {p.status}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Leave Request History */}
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        <div className="p-4 border-b border-outline-variant/20 flex items-center justify-between">
          <h3 className="text-sm font-bold text-on-surface">My Leave Requests</h3>
          <span className="text-[11px] font-semibold text-on-surface-variant tabular-nums">
            {leaves.length} total
          </span>
        </div>

        {leaves.length === 0 ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">
            No leave applications submitted yet. Use &ldquo;Apply Leave&rdquo; above if you need to request time off.
          </div>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {leaves.map((lv) => (
              <div key={lv.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-on-surface tabular-nums">
                    {lv.startDate} → {lv.endDate} ({lv.totalWorkingDays}d)
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${
                        LEAVE_STYLE[lv.status] || LEAVE_STYLE.pending
                      }`}
                    >
                      {lv.status}
                    </span>
                    {lv.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleCancelLeave(lv.id)}
                        className="p-1 text-on-surface-variant hover:text-rose-700 cursor-pointer"
                        title="Cancel request"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-on-surface-variant">{lv.reason}</p>
                {lv.reviewRemark && (
                  <p className="text-[11px] text-on-surface font-medium">
                    Remark ({lv.reviewedBy || 'Staff'}): {lv.reviewRemark}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
