'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RefreshCw,
  UserCheck,
  ArrowRight,
  CalendarOff,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { isTeachingStaff } from '@/lib/teacher-helpers';

interface StatusSlot {
  className: string;
  group: string;
  sectionName: string;
  shift: string;
  attendanceMode: 'day' | 'period';
  periodKey: string;
  periodLabel: string;
  ownerTeacherId: string | null;
  ownerTeacherName: string | null;
  ownerSource: string;
  proxyTeacherName: string | null;
  isSubmitted: boolean;
  present: number;
  absent: number;
  late: number;
  leave: number;
  total: number;
  isHoliday: boolean;
}

interface StatusPayload {
  date: string;
  summaryOnly?: boolean;
  isHolidayToday: boolean;
  holidayTitles: string[];
  summary: {
    totalSlots: number;
    submittedSlots: number;
    pendingCount: number;
    unassignedCount: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    totalStudentsRecorded: number;
    attendanceRate: number;
    pendingLeavesCount: number;
    pendingLateFlagsCount: number;
  };
  pendingSlots: StatusSlot[];
}

interface TodayAttendanceStatusCardProps {
  onOpenAttendance: () => void;
}

export default function TodayAttendanceStatusCard({
  onOpenAttendance,
}: TodayAttendanceStatusCardProps) {
  const { state } = useERPStore();
  const teachingStaff = (state.teachers || []).filter((t) => isTeachingStaff(t));

  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [detailsLoaded, setDetailsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StatusPayload | null>(null);
  const [proxyTarget, setProxyTarget] = useState<StatusSlot | null>(null);
  const [proxyTeacherId, setProxyTeacherId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/attendance/status?summaryOnly=1', {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load today’s attendance summary.');
        return;
      }
      setData(json as StatusPayload);
      setDetailsLoaded(false);
    } catch {
      setError('Network error while checking attendance summary.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFullDetails = useCallback(async () => {
    setLoadingDetails(true);
    setError(null);
    try {
      const res = await fetch('/api/attendance/status', {
        cache: 'no-store',
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load attendance slot details.');
        return;
      }
      setData(json as StatusPayload);
      setDetailsLoaded(true);
    } catch {
      setError('Network error while loading slot details.');
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleToggleDetails = () => {
    if (!detailsExpanded) {
      setDetailsExpanded(true);
      if (!detailsLoaded) {
        void loadFullDetails();
      }
    } else {
      setDetailsExpanded(false);
      setProxyTarget(null);
    }
  };

  const handleRefresh = () => {
    if (detailsExpanded) {
      void loadFullDetails();
    } else {
      void loadSummary();
    }
  };

  const handleAssignProxy = async () => {
    if (!proxyTarget || !proxyTeacherId || !data) return;
    setAssigning(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/attendance/status', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'erp-client' },
        body: JSON.stringify({
          action: 'assign_proxy',
          date: data.date,
          className: proxyTarget.className,
          group: proxyTarget.group,
          sectionName: proxyTarget.sectionName,
          shift: proxyTarget.shift,
          periodKey: proxyTarget.periodKey,
          proxyTeacherId,
          reason: 'Assigned from Dashboard Today’s Status',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(json.error || 'Could not assign proxy.');
        return;
      }
      setProxyTarget(null);
      setProxyTeacherId('');
      setFeedback(`Proxy assigned for ${proxyTarget.className} (${proxyTarget.sectionName}).`);
      void loadFullDetails();
    } catch {
      setFeedback('Network error while assigning proxy.');
    } finally {
      setAssigning(false);
    }
  };

  const s = data?.summary;
  const pctDone =
    s && s.totalSlots > 0 ? Math.round((s.submittedSlots / s.totalSlots) * 100) : 0;

  return (
    <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed/45 text-primary-container flex items-center justify-center shrink-0">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-on-surface tracking-tight">
              Today’s Attendance Status
            </h2>
            <p className="text-xs text-on-surface-variant tabular-nums">
              {data?.date || (loading ? 'Loading summary...' : 'Today')}
              {s ? ` · ${s.submittedSlots}/${s.totalSlots} roll calls submitted (${pctDone}%)` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleDetails}
            className="min-h-[36px] px-3 rounded-lg border border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>{detailsExpanded ? 'Hide Details' : 'View Details'}</span>
            {detailsExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading || loadingDetails}
            className="min-h-[36px] px-2.5 rounded-lg border border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            title="Refresh summary"
            aria-label="Refresh attendance summary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingDetails ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenAttendance}
            className="min-h-[36px] px-3.5 rounded-lg bg-primary-container text-on-primary text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>Open Attendance</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {data?.isHolidayToday && (
        <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold flex items-center gap-2">
          <CalendarOff className="w-4 h-4 shrink-0" />
          <span>
            Official Holiday Today: {data.holidayTitles.join(', ')}. Teacher submissions are
            auto-locked.
          </span>
        </div>
      )}

      {feedback && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {s ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl bg-surface-container-low/50 border border-outline-variant/20 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
              Completion
            </div>
            <div className="text-xl font-bold text-on-surface tabular-nums mt-0.5">
              {s.submittedSlots}/{s.totalSlots}
            </div>
            <div className="w-full h-1.5 rounded-full bg-outline-variant/20 mt-1.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  pctDone >= 90
                    ? 'bg-emerald-600'
                    : pctDone >= 50
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
                style={{ width: `${pctDone}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
              Present
            </div>
            <div className="text-xl font-bold text-emerald-800 tabular-nums mt-0.5">
              {s.present}
            </div>
          </div>
          <div className="rounded-xl bg-rose-50/60 border border-rose-200/70 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
              Absent
            </div>
            <div className="text-xl font-bold text-rose-800 tabular-nums mt-0.5">
              {s.absent}
            </div>
          </div>
          <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-800">
              Late / Leave
            </div>
            <div className="text-xl font-bold text-amber-900 tabular-nums mt-0.5">
              {s.late} <span className="text-xs font-semibold">/ {s.leave}</span>
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low/50 border border-outline-variant/20 p-3 col-span-2 sm:col-span-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
              Queue
            </div>
            <div className="text-xs font-semibold text-on-surface mt-1.5 space-y-0.5 tabular-nums">
              <div>{s.pendingLeavesCount} Leave Request(s)</div>
              <div>{s.pendingLateFlagsCount} Late Note(s)</div>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 animate-pulse">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-[72px] rounded-xl bg-surface-container-low border border-outline-variant/15"
            />
          ))}
        </div>
      ) : null}

      {detailsExpanded && (
        <div className="border-t border-outline-variant/15 pt-4 space-y-3">
          {loadingDetails ? (
            <div className="py-5 flex items-center justify-center gap-2 text-xs text-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading pending section roll calls &amp; assigned teachers...</span>
            </div>
          ) : data?.isHolidayToday ? (
            <p className="text-xs text-on-surface-variant">
              No pending roll calls today because the institution is marked as a holiday.
            </p>
          ) : data && data.pendingSlots.length > 0 ? (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Pending Roll Calls ({s?.pendingCount ?? data.pendingSlots.length})</span>
                </p>
                {s && s.unassignedCount > 0 && (
                  <span className="text-[11px] font-semibold text-rose-700 tabular-nums">
                    {s.unassignedCount} unassigned
                  </span>
                )}
              </div>

              <div className="divide-y divide-outline-variant/15 border border-outline-variant/20 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                {data.pendingSlots.slice(0, 12).map((slot) => (
                  <div
                    key={`${slot.className}-${slot.group}-${slot.sectionName}-${slot.shift}-${slot.periodKey}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-on-surface truncate">
                        {slot.className} · {slot.sectionName}
                        {slot.attendanceMode === 'period' ? ` · ${slot.periodLabel}` : ''}
                      </p>
                      <p className="text-[11px] text-on-surface-variant truncate">
                        {slot.shift} Shift ·{' '}
                        {slot.proxyTeacherName
                          ? `Proxy: ${slot.proxyTeacherName}`
                          : slot.ownerTeacherName
                          ? `Owner: ${slot.ownerTeacherName}`
                          : 'Unassigned (No owner)'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProxyTarget(slot);
                        setProxyTeacherId('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-[11px] font-bold text-on-surface inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <UserCheck className="w-3 h-3" />
                      <span>Proxy</span>
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>All section roll calls have been submitted for today.</span>
            </div>
          )}

          {proxyTarget && (
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs">
              <div className="flex-1 min-w-0">
                <p className="font-bold text-on-surface">
                  Assign 1-Day Proxy — {proxyTarget.className} ({proxyTarget.sectionName}
                  {proxyTarget.attendanceMode === 'period' ? `, ${proxyTarget.periodLabel}` : ''})
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Expires automatically after {data?.date}.
                </p>
              </div>
              <select
                value={proxyTeacherId}
                onChange={(e) => setProxyTeacherId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-white border border-outline-variant/35 text-xs font-semibold"
              >
                <option value="">Select substitute teacher...</option>
                {teachingStaff.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!proxyTeacherId || assigning}
                  onClick={handleAssignProxy}
                  className="px-3 py-2 rounded-lg bg-primary-container text-on-primary font-bold cursor-pointer disabled:opacity-50"
                >
                  {assigning ? 'Saving...' : 'Assign'}
                </button>
                <button
                  type="button"
                  onClick={() => setProxyTarget(null)}
                  className="px-2.5 py-2 rounded-lg border border-outline-variant/30 bg-white font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
