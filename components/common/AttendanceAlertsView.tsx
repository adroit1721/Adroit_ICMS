'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Phone,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

interface AlertItem {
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
}

interface AttendanceAlertsViewProps {
  mode: 'admin' | 'teacher';
  classNameFilter?: string;
}

export default function AttendanceAlertsView({
  mode,
  classNameFilter,
}: AttendanceAlertsViewProps) {
  const [lookbackDays, setLookbackDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [minThreshold, setMinThreshold] = useState(75);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ lookbackDays: String(lookbackDays) });
      if (classNameFilter) qs.set('className', classNameFilter);
      const res = await fetch(`/api/attendance/alerts?${qs.toString()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not load alerts.');
        setAlerts([]);
        return;
      }
      setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setMinThreshold(Number(data.minAttendancePercent || 75));
    } catch {
      setError('Network error while loading alerts.');
    } finally {
      setLoading(false);
    }
  }, [lookbackDays, classNameFilter]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleSendSms = async (item: AlertItem) => {
    setSendingId(item.studentId);
    setNotice(null);
    try {
      const msg =
        item.consecutiveAbsentDays >= 3
          ? `Dear Guardian, ${item.fullName} (${item.className}-${item.sectionName}) has been absent for ${item.consecutiveAbsentDays} consecutive working days. Please contact the office.`
          : `Dear Guardian, ${item.fullName}'s attendance (${item.percentage}%) is below the ${minThreshold}% minimum. Please ensure regular attendance.`;

      const res = await fetch('/api/attendance/alerts', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({ studentId: item.studentId, message: msg }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Could not send alert SMS.' });
        return;
      }
      setNotice({
        type: data.status === 'Delivered' ? 'success' : 'error',
        text: data.message || 'Alert processed.',
      });
    } catch {
      setNotice({ type: 'error', text: 'Network error while sending SMS.' });
    } finally {
      setSendingId(null);
    }
  };

  const count3Day = alerts.filter((a) => a.alertTypes.includes('3_day_absent')).length;
  const countLow = alerts.filter((a) => a.alertTypes.includes('low_attendance')).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <span>Attendance Risk Alerts</span>
          </h2>
          <p className="text-xs text-on-surface-variant">
            Students absent 3+ consecutive working days or below {minThreshold}% over the last{' '}
            {lookbackDays} days (holidays excluded).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={lookbackDays}
            onChange={(e) => setLookbackDays(Number(e.target.value))}
            className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-semibold"
          >
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={60}>Last 60 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button
            type="button"
            onClick={loadAlerts}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-rose-700">3+ Days Absent</div>
          <div className="text-xl font-bold text-rose-800 tabular-nums mt-0.5">{count3Day}</div>
        </div>
        <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-amber-800">
            Below {minThreshold}%
          </div>
          <div className="text-xl font-bold text-amber-900 tabular-nums mt-0.5">{countLow}</div>
        </div>
        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-bold uppercase text-on-surface-variant">
            Total Flagged
          </div>
          <div className="text-xl font-bold text-on-surface tabular-nums mt-0.5">
            {alerts.length}
          </div>
        </div>
      </div>

      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Analyzing attendance streaks...</span>
          </div>
        ) : alerts.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
            <p className="text-sm font-bold text-on-surface">All Clear</p>
            <p className="text-xs text-on-surface-variant">
              No students are currently flagged for 3+ consecutive absences or low attendance.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {alerts.map((item) => (
              <div
                key={item.studentId}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-on-surface">{item.fullName}</span>
                    {item.consecutiveAbsentDays >= 3 && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold tabular-nums">
                        {item.consecutiveAbsentDays}d Absent Streak
                      </span>
                    )}
                    {item.alertTypes.includes('low_attendance') && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold tabular-nums">
                        {item.percentage}% Rate
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-on-surface-variant tabular-nums">
                    {item.className} · Sec {item.sectionName} · Roll {item.rollNumber || '—'} · P{' '}
                    {item.present} / A {item.absent} / L {item.late} / LV {item.leave} (
                    {item.totalRecordedDays}d)
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.guardianPhone && (
                    <a
                      href={`tel:${item.guardianPhone}`}
                      className="min-h-[38px] px-3 rounded-lg border border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{item.guardianPhone}</span>
                    </a>
                  )}
                  {mode === 'admin' && item.guardianPhone && (
                    <button
                      type="button"
                      disabled={sendingId === item.studentId}
                      onClick={() => handleSendSms(item)}
                      className="min-h-[38px] px-3 rounded-lg bg-primary-container text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {sendingId === item.studentId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      <span>SMS Alert</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
